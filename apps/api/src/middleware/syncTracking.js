/**
 * Sync Tracking Middleware
 *
 * Wraps mutation endpoints (POST/PUT/DELETE) to automatically record changes
 * in sync_change_log and increment sync_version_counter for the tenant.
 *
 * Usage:
 *   const syncTracking = require('./middleware/syncTracking');
 *   app.use('/api/orders', syncTracking(db, 'orders'));
 *
 * The middleware hooks into res.json() to capture the response and determine
 * which record was created/updated/deleted, then asynchronously records
 * the change in the sync infrastructure.
 */

// Tables that participate in sync (must match SYNC_TABLES in sync-tables.ts)
const SYNC_TABLE_NAMES = new Set([
  'menu_items', 'menu_categories', 'modifiers', 'modifier_groups',
  'menu_item_modifiers', 'menu_item_modifier_groups', 'dietary_tags',
  'menu_item_tags', 'courses', 'combo_meals', 'combo_meal_items',
  'restaurant_areas', 'restaurant_tables', 'roles', 'permissions',
  'role_permissions', 'discounts', 'kitchen_stations', 'delivery_zones',
  'print_stations', 'print_station_categories', 'users',
  'orders', 'order_items', 'order_item_modifiers', 'order_courses',
  'payments', 'order_splits', 'order_split_items', 'stock', 'kitchen_items',
  'customers', 'loyalty_points', 'loyalty_transactions', 'reservations',
  'table_sessions', 'shifts', 'cash_movements', 'held_orders',
  'held_order_items', 'waitlist', 'deliveries', 'gift_cards',
  'gift_card_transactions',
]);

/** Promisify db.run */
function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/** Promisify db.get */
function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

/**
 * Determine the sync operation from the HTTP method.
 */
function methodToOperation(method) {
  switch (method) {
    case 'POST':   return 'INSERT';
    case 'PUT':
    case 'PATCH':  return 'UPDATE';
    case 'DELETE': return 'DELETE';
    default:       return null;
  }
}

/**
 * Increment sync_version_counter for a table+tenant and return the new version.
 */
async function incrementVersion(db, tableName, tenantId) {
  await dbRun(
    db,
    `INSERT OR IGNORE INTO sync_version_counter (table_name, current_version, tenant_id) VALUES (?, 0, ?)`,
    [tableName, tenantId]
  );
  await dbRun(
    db,
    `UPDATE sync_version_counter SET current_version = current_version + 1
     WHERE table_name = ? AND (tenant_id = ? OR (tenant_id IS NULL AND ? IS NULL))`,
    [tableName, tenantId, tenantId]
  );
  const row = await dbGet(
    db,
    `SELECT current_version FROM sync_version_counter
     WHERE table_name = ? AND (tenant_id = ? OR (tenant_id IS NULL AND ? IS NULL))`,
    [tableName, tenantId, tenantId]
  );
  return row ? row.current_version : 1;
}

/**
 * Record a change in the sync_change_log and update the row's _sync_version.
 * This runs asynchronously after the response is sent — errors are logged but
 * do not affect the client response.
 */
async function recordChange(db, { tableName, rowId, operation, deviceId, userId, tenantId }) {
  if (!rowId || !tableName || !SYNC_TABLE_NAMES.has(tableName)) return;

  try {
    const newVersion = await incrementVersion(db, tableName, tenantId);

    // Update _sync_version on the actual record (best effort — column may not exist on legacy tables)
    try {
      await dbRun(
        db,
        `UPDATE ${tableName} SET
           _sync_version = ?,
           _last_modified_by = ?,
           _last_modified_device = ?,
           _last_modified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
        [newVersion, userId, deviceId, rowId]
      );
    } catch (_) {
      // Column might not exist yet if migration hasn't run — silently skip
    }

    await dbRun(
      db,
      `INSERT INTO sync_change_log
        (table_name, row_id, operation, sync_version, device_id, user_id, tenant_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [tableName, rowId, operation, newVersion, deviceId, userId, tenantId]
    );
  } catch (err) {
    console.error(`[syncTracking] Failed to record change for ${tableName}:${rowId}:`, err.message);
  }
}

/**
 * Extract a record ID from the response body. Tries common patterns:
 *   { id: 123 }, { data: { id: 123 } }, { order: { id: 123 } }, etc.
 */
function extractRecordId(body, operation) {
  if (!body || typeof body !== 'object') return null;

  // Direct id
  if (body.id) return body.id;

  // Nested in a data/result object
  for (const key of ['data', 'result', 'order', 'item', 'record', 'customer', 'payment']) {
    if (body[key] && typeof body[key] === 'object' && body[key].id) {
      return body[key].id;
    }
  }

  // lastID pattern from SQLite
  if (body.lastID) return body.lastID;

  return null;
}

/**
 * Create sync tracking middleware for a specific table.
 *
 * @param {object} db - SQLite database handle
 * @param {string} tableName - The sync table name (e.g., 'orders', 'menu_items')
 * @param {object} [options] - Optional configuration
 * @param {Function} [options.getRecordId] - Custom function (req, resBody) => number to extract record ID
 * @returns {Function} Express middleware
 */
function syncTracking(db, tableName, options = {}) {
  if (!SYNC_TABLE_NAMES.has(tableName)) {
    console.warn(`[syncTracking] Table '${tableName}' is not a sync table — middleware will be a no-op`);
    return (req, res, next) => next();
  }

  return (req, res, next) => {
    const method = req.method;
    const operation = methodToOperation(method);

    // Only track mutations
    if (!operation) return next();

    const deviceId = req.headers['x-device-id'] || null;
    const userId = req.user?.id || null;
    const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;

    // Skip if no tenant context
    if (!tenantId) return next();

    // For DELETE with :id param, we can grab the ID from the URL
    let urlRecordId = null;
    if (req.params.id) {
      urlRecordId = parseInt(req.params.id, 10);
      if (isNaN(urlRecordId)) urlRecordId = null;
    }

    // Hook into res.json to capture the response body
    const originalJson = res.json.bind(res);
    res.json = function (body) {
      // Restore original to avoid double-hooking
      res.json = originalJson;

      // Call the original first so the client gets the response
      const result = originalJson(body);

      // Only record if the response was successful (2xx)
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const recordId = options.getRecordId
          ? options.getRecordId(req, body)
          : (urlRecordId || extractRecordId(body, operation));

        if (recordId) {
          // Fire and forget — don't block the response
          recordChange(db, {
            tableName,
            rowId: recordId,
            operation,
            deviceId,
            userId,
            tenantId,
          }).catch(err => {
            console.error(`[syncTracking] Async record failed for ${tableName}:${recordId}:`, err.message);
          });
        }
      }

      return result;
    };

    next();
  };
}

/**
 * Create a batch sync tracking middleware that watches all sync tables.
 * Determines the table from the URL path pattern (e.g., /api/orders -> orders).
 *
 * @param {object} db - SQLite database handle
 * @returns {Function} Express middleware
 */
syncTracking.auto = function autoSyncTracking(db) {
  // Map URL prefixes to table names
  const URL_TABLE_MAP = {
    '/api/orders': 'orders',
    '/api/menu-items': 'menu_items',
    '/api/menu-categories': 'menu_categories',
    '/api/modifiers': 'modifiers',
    '/api/modifier-groups': 'modifier_groups',
    '/api/stock': 'stock',
    '/api/customers': 'customers',
    '/api/payments': 'payments',
    '/api/tables': 'restaurant_tables',
    '/api/areas': 'restaurant_areas',
    '/api/reservations': 'reservations',
    '/api/shifts': 'shifts',
    '/api/kitchen-items': 'kitchen_items',
    '/api/kitchen-stations': 'kitchen_stations',
    '/api/discounts': 'discounts',
    '/api/deliveries': 'deliveries',
    '/api/gift-cards': 'gift_cards',
    '/api/invoices': 'invoices',
    '/api/waitlist': 'waitlist',
    '/api/held-orders': 'held_orders',
  };

  return (req, res, next) => {
    const operation = methodToOperation(req.method);
    if (!operation) return next();

    // Find which table this URL maps to
    let tableName = null;
    for (const [prefix, table] of Object.entries(URL_TABLE_MAP)) {
      if (req.path.startsWith(prefix)) {
        tableName = table;
        break;
      }
    }

    if (!tableName || !SYNC_TABLE_NAMES.has(tableName)) return next();

    const deviceId = req.headers['x-device-id'] || null;
    const userId = req.user?.id || null;
    const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
    if (!tenantId) return next();

    let urlRecordId = null;
    if (req.params.id) {
      urlRecordId = parseInt(req.params.id, 10);
      if (isNaN(urlRecordId)) urlRecordId = null;
    }

    const originalJson = res.json.bind(res);
    res.json = function (body) {
      res.json = originalJson;
      const result = originalJson(body);

      if (res.statusCode >= 200 && res.statusCode < 300) {
        const recordId = urlRecordId || extractRecordId(body, operation);
        if (recordId) {
          recordChange(db, {
            tableName,
            rowId: recordId,
            operation,
            deviceId,
            userId,
            tenantId,
          }).catch(err => {
            console.error(`[syncTracking.auto] Failed for ${tableName}:${recordId}:`, err.message);
          });
        }
      }

      return result;
    };

    next();
  };
};

module.exports = syncTracking;
