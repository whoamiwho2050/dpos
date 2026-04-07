/**
 * Sync Routes — Server-side pull/push protocol for mobile sync-engine.
 *
 * Implements the transport endpoints that the mobile HttpTransport connects to:
 *   GET  /api/sync/check  — health check (public)
 *   GET  /api/sync/pull   — pull changes since version
 *   POST /api/sync/push   — push local changes to server
 *   POST /api/sync/orders — bulk upload offline orders
 *   GET  /api/sync/menu   — full menu data for offline cache
 *   GET  /api/sync/tables — full table/area data
 *   GET  /api/sync/status — device sync status
 */

const express = require('express');
const router = express.Router();

// Allowed sync tables and their conflict strategies (mirrors packages/database/src/sync-tables.ts)
const SYNC_TABLES_MAP = {
  menu_items:               { syncMode: 'full', conflictStrategy: 'server_wins' },
  menu_categories:          { syncMode: 'full', conflictStrategy: 'server_wins' },
  modifiers:                { syncMode: 'full', conflictStrategy: 'server_wins' },
  modifier_groups:          { syncMode: 'full', conflictStrategy: 'server_wins' },
  menu_item_modifiers:      { syncMode: 'full', conflictStrategy: 'server_wins' },
  menu_item_modifier_groups:{ syncMode: 'full', conflictStrategy: 'server_wins' },
  dietary_tags:             { syncMode: 'full', conflictStrategy: 'server_wins' },
  menu_item_tags:           { syncMode: 'full', conflictStrategy: 'server_wins' },
  courses:                  { syncMode: 'full', conflictStrategy: 'server_wins' },
  combo_meals:              { syncMode: 'full', conflictStrategy: 'server_wins' },
  combo_meal_items:         { syncMode: 'full', conflictStrategy: 'server_wins' },
  restaurant_areas:         { syncMode: 'full', conflictStrategy: 'server_wins' },
  restaurant_tables:        { syncMode: 'full', conflictStrategy: 'server_wins' },
  roles:                    { syncMode: 'full', conflictStrategy: 'server_wins' },
  permissions:              { syncMode: 'full', conflictStrategy: 'server_wins' },
  role_permissions:         { syncMode: 'full', conflictStrategy: 'server_wins' },
  discounts:                { syncMode: 'full', conflictStrategy: 'server_wins' },
  kitchen_stations:         { syncMode: 'full', conflictStrategy: 'server_wins' },
  delivery_zones:           { syncMode: 'full', conflictStrategy: 'server_wins' },
  print_stations:           { syncMode: 'full', conflictStrategy: 'server_wins' },
  print_station_categories: { syncMode: 'full', conflictStrategy: 'server_wins' },
  users:                    { syncMode: 'full', conflictStrategy: 'server_wins', columns: ['id', 'username', 'full_name', 'role', 'pin_hash', 'is_active'] },
  orders:                   { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  order_items:              { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  order_item_modifiers:     { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  order_courses:            { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  payments:                 { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  order_splits:             { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  order_split_items:        { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  stock:                    { syncMode: 'incremental', conflictStrategy: 'merge' },
  kitchen_items:            { syncMode: 'incremental', conflictStrategy: 'merge' },
  customers:                { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  loyalty_points:           { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  loyalty_transactions:     { syncMode: 'incremental', conflictStrategy: 'append_only' },
  reservations:             { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  table_sessions:           { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  shifts:                   { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  cash_movements:           { syncMode: 'incremental', conflictStrategy: 'append_only' },
  held_orders:              { syncMode: 'incremental', conflictStrategy: 'client_wins' },
  held_order_items:         { syncMode: 'incremental', conflictStrategy: 'client_wins' },
  waitlist:                 { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  deliveries:               { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  gift_cards:               { syncMode: 'incremental', conflictStrategy: 'server_wins' },
  gift_card_transactions:   { syncMode: 'incremental', conflictStrategy: 'append_only' },
};

const SYNC_TABLE_NAMES = Object.keys(SYNC_TABLES_MAP);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Promisify db.all */
function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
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

/** Promisify db.run — resolves with { lastID, changes } */
function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/** Begin / commit / rollback helpers */
function dbExec(db, sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

/** Increment sync_version_counter for a table+tenant pair and return the new version. */
async function incrementSyncVersion(db, tableName, tenantId) {
  // Ensure row exists
  await dbRun(
    db,
    `INSERT OR IGNORE INTO sync_version_counter (table_name, current_version, tenant_id)
     VALUES (?, 0, ?)`,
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

/** Get the maximum current_version across all tables for a tenant. */
async function getGlobalVersion(db, tenantId) {
  const row = await dbGet(
    db,
    `SELECT COALESCE(MAX(current_version), 0) as version FROM sync_version_counter
     WHERE tenant_id = ? OR (tenant_id IS NULL AND ? IS NULL)`,
    [tenantId, tenantId]
  );
  return row ? row.version : 0;
}

/** Record a change in the sync_change_log. */
async function recordChangeLog(db, { tableName, rowId, operation, changedColumns, oldValues, newValues, syncVersion, deviceId, userId, tenantId }) {
  await dbRun(
    db,
    `INSERT INTO sync_change_log
      (table_name, row_id, operation, changed_columns, old_values, new_values, sync_version, device_id, user_id, tenant_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      tableName,
      rowId,
      operation,
      changedColumns ? JSON.stringify(changedColumns) : null,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
      syncVersion,
      deviceId || null,
      userId || null,
      tenantId,
    ]
  );
}

/** Update device sync state after a pull. */
async function updateDeviceSyncState(db, deviceId, tenantId, version) {
  if (!deviceId) return;
  // Use a global entry (table_name = '*') for the device
  await dbRun(
    db,
    `INSERT INTO device_sync_state (device_id, table_name, last_sync_version, last_sync_at, tenant_id)
     VALUES (?, '*', ?, datetime('now'), ?)
     ON CONFLICT(device_id, table_name, tenant_id) DO UPDATE SET
       last_sync_version = excluded.last_sync_version,
       last_sync_at = excluded.last_sync_at`,
    [deviceId, version, tenantId]
  );
}

// ---------------------------------------------------------------------------
// Route factory
// ---------------------------------------------------------------------------

module.exports = function (db, deps) {
  const { authenticateToken, emitUpdate } = deps;
  const getEmitUpdate = () => emitUpdate || deps.emitUpdate;

  // ─── GET /api/sync/check ────────────────────────────────────────────────
  // Public health check — no auth required.
  router.get('/api/sync/check', (req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // ─── GET /api/sync/pull ─────────────────────────────────────────────────
  // Pull changes since a given version.
  // Query params: since_version (required), tables (optional comma-separated)
  // Headers: Authorization, X-Tenant-ID, X-Device-ID
  router.get('/api/sync/pull', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'Tenant context required' });
      }

      const sinceVersion = parseInt(req.query.since_version, 10);
      if (isNaN(sinceVersion) || sinceVersion < 0) {
        return res.status(400).json({ error: 'since_version query parameter is required and must be >= 0' });
      }

      const deviceId = req.headers['x-device-id'] || null;

      // Optional table filter
      let requestedTables = null;
      if (req.query.tables) {
        requestedTables = req.query.tables.split(',').map(t => t.trim()).filter(Boolean);
        // Validate all requested tables are in the sync list
        const invalid = requestedTables.filter(t => !SYNC_TABLES_MAP[t]);
        if (invalid.length > 0) {
          return res.status(400).json({ error: `Invalid sync tables: ${invalid.join(', ')}` });
        }
      }

      const tablesToSync = requestedTables || SYNC_TABLE_NAMES;

      // Fetch change log entries since the given version for this tenant
      const changes = await dbAll(
        db,
        `SELECT table_name, row_id, operation, changed_columns, new_values
         FROM sync_change_log
         WHERE (tenant_id = ? OR tenant_id IS NULL)
           AND sync_version > ?
           AND table_name IN (${tablesToSync.map(() => '?').join(',')})
         ORDER BY sync_version ASC`,
        [tenantId, sinceVersion, ...tablesToSync]
      );

      // Group by table -> { created: Set, updated: Set, deleted: Set }
      const grouped = {};
      for (const table of tablesToSync) {
        grouped[table] = { createdIds: new Set(), updatedIds: new Set(), deletedIds: new Set() };
      }

      for (const change of changes) {
        const t = change.table_name;
        if (!grouped[t]) continue;
        const rowId = change.row_id;

        if (change.operation === 'INSERT') {
          grouped[t].createdIds.add(rowId);
        } else if (change.operation === 'UPDATE') {
          // If the same row was INSERT'd in this batch, keep it as created
          if (!grouped[t].createdIds.has(rowId)) {
            grouped[t].updatedIds.add(rowId);
          }
        } else if (change.operation === 'DELETE') {
          // If the row was created in this batch, just remove it entirely
          if (grouped[t].createdIds.has(rowId)) {
            grouped[t].createdIds.delete(rowId);
          } else {
            grouped[t].updatedIds.delete(rowId);
          }
          grouped[t].deletedIds.add(rowId);
        }
      }

      // For the SyncPullResponse expected by the mobile client, build per-table upserts/deletes
      const syncChanges = [];

      for (const table of tablesToSync) {
        const g = grouped[table];
        const upsertIds = [...g.createdIds, ...g.updatedIds];
        const deleteIds = [...g.deletedIds];

        if (upsertIds.length === 0 && deleteIds.length === 0) continue;

        let upserts = [];
        if (upsertIds.length > 0) {
          const config = SYNC_TABLES_MAP[table];
          // Determine columns to select
          let selectCols = '*';
          if (table === 'users' && config.columns) {
            selectCols = config.columns.join(', ');
          }

          // Batch fetch in groups of 500 to avoid SQLite variable limits
          const BATCH = 500;
          for (let i = 0; i < upsertIds.length; i += BATCH) {
            const batch = upsertIds.slice(i, i + BATCH);
            const placeholders = batch.map(() => '?').join(',');
            const rows = await dbAll(
              db,
              `SELECT ${selectCols} FROM ${table}
               WHERE id IN (${placeholders})
                 AND (tenant_id = ? OR tenant_id IS NULL)
                 AND (_sync_deleted IS NULL OR _sync_deleted = 0)`,
              [...batch, tenantId]
            );
            upserts = upserts.concat(rows);
          }
        }

        syncChanges.push({ table, upserts, deletes: deleteIds });
      }

      const currentVersion = await getGlobalVersion(db, tenantId);

      // Update device sync state
      await updateDeviceSyncState(db, deviceId, tenantId, currentVersion);

      res.json({
        version: currentVersion,
        changes: syncChanges,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Sync pull error:', err);
      res.status(500).json({ error: 'Sync pull failed', message: err.message });
    }
  });

  // ─── POST /api/sync/push ────────────────────────────────────────────────
  // Push local changes to the server.
  // Body: { changes: [{ table, operation, data, recordId?, base_version?, timestamp, deviceId }] }
  router.post('/api/sync/push', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'Tenant context required' });
      }

      const deviceId = req.headers['x-device-id'] || null;
      const userId = req.user?.id || null;
      const { changes } = req.body;

      if (!Array.isArray(changes) || changes.length === 0) {
        return res.status(400).json({ error: 'changes array is required' });
      }

      // Validate all tables
      for (const change of changes) {
        if (!SYNC_TABLES_MAP[change.table]) {
          return res.status(400).json({ error: `Table '${change.table}' is not a sync table` });
        }
        if (!['INSERT', 'UPDATE', 'DELETE'].includes(change.operation)) {
          return res.status(400).json({ error: `Invalid operation: ${change.operation}` });
        }
      }

      await dbExec(db, 'BEGIN TRANSACTION');

      const results = [];
      const conflicts = [];

      try {
        for (const change of changes) {
          const { table, operation, data, recordId, base_version, timestamp } = change;
          const localId = change.id || change.local_id;
          const config = SYNC_TABLES_MAP[table];

          if (operation === 'INSERT') {
            // Strip client-only fields; add tenant_id
            const record = { ...data };
            delete record.id; // Server assigns the ID
            delete record._sync_version;
            delete record._sync_deleted;
            record.tenant_id = tenantId;
            record._last_modified_by = userId;
            record._last_modified_device = deviceId;
            record._last_modified_at = timestamp || new Date().toISOString();

            const columns = Object.keys(record);
            const placeholders = columns.map(() => '?').join(', ');
            const values = columns.map(c => record[c]);

            const newVersion = await incrementSyncVersion(db, table, tenantId);
            record._sync_version = newVersion;

            const result = await dbRun(
              db,
              `INSERT INTO ${table} (${columns.join(', ')}, _sync_version) VALUES (${placeholders}, ?)`,
              [...values, newVersion]
            );

            await recordChangeLog(db, {
              tableName: table,
              rowId: result.lastID,
              operation: 'INSERT',
              newValues: record,
              syncVersion: newVersion,
              deviceId,
              userId,
              tenantId,
            });

            results.push({
              local_id: localId,
              record_id: recordId,
              status: 'applied',
              server_id: result.lastID,
            });

          } else if (operation === 'UPDATE') {
            if (!recordId) {
              results.push({ local_id: localId, record_id: recordId, status: 'error', error: 'recordId required for UPDATE' });
              continue;
            }

            // Fetch current server record for conflict check
            const current = await dbGet(
              db,
              `SELECT * FROM ${table} WHERE id = ? AND tenant_id = ?`,
              [recordId, tenantId]
            );

            if (!current) {
              results.push({ local_id: localId, record_id: recordId, status: 'error', error: 'Record not found' });
              continue;
            }

            // Conflict detection: if client's base_version is behind the server's version
            const serverVersion = current._sync_version || 0;
            const clientBase = base_version != null ? base_version : 0;
            const hasConflict = clientBase < serverVersion;

            if (hasConflict) {
              const strategy = config.conflictStrategy;

              if (strategy === 'server_wins') {
                // Reject client change, return server version
                conflicts.push({
                  table,
                  recordId,
                  serverVersion: current,
                });
                results.push({
                  local_id: localId,
                  record_id: recordId,
                  status: 'conflict',
                  conflict: 'server_wins',
                  server_version: current,
                });
                continue;
              } else if (strategy === 'client_wins') {
                // Fall through — apply the client's update
              } else if (strategy === 'merge') {
                // For merge: apply only fields that differ from the base, keep server's other changes
                // Simplified: apply client data on top of server (last-write-wins per field)
                // Fall through to normal update
              } else if (strategy === 'append_only') {
                // Append-only tables should not receive UPDATE operations
                results.push({ local_id: localId, record_id: recordId, status: 'error', error: 'Cannot update append-only table' });
                continue;
              }
            }

            // Build SET clause from data — exclude protected columns
            const record = { ...data };
            delete record.id;
            delete record.tenant_id;
            delete record._sync_version;
            delete record._sync_deleted;
            record._last_modified_by = userId;
            record._last_modified_device = deviceId;
            record._last_modified_at = timestamp || new Date().toISOString();

            const setCols = Object.keys(record);
            if (setCols.length === 0) {
              results.push({ local_id: localId, record_id: recordId, status: 'skipped', error: 'No columns to update' });
              continue;
            }

            const newVersion = await incrementSyncVersion(db, table, tenantId);

            const setClause = setCols.map(c => `${c} = ?`).join(', ');
            const setValues = setCols.map(c => record[c]);

            await dbRun(
              db,
              `UPDATE ${table} SET ${setClause}, _sync_version = ? WHERE id = ? AND tenant_id = ?`,
              [...setValues, newVersion, recordId, tenantId]
            );

            await recordChangeLog(db, {
              tableName: table,
              rowId: recordId,
              operation: 'UPDATE',
              changedColumns: setCols,
              oldValues: current,
              newValues: record,
              syncVersion: newVersion,
              deviceId,
              userId,
              tenantId,
            });

            results.push({
              local_id: localId,
              record_id: recordId,
              status: hasConflict ? 'conflict_resolved' : 'applied',
              server_id: recordId,
            });

          } else if (operation === 'DELETE') {
            if (!recordId) {
              results.push({ local_id: localId, record_id: recordId, status: 'error', error: 'recordId required for DELETE' });
              continue;
            }

            if (config.conflictStrategy === 'append_only') {
              results.push({ local_id: localId, record_id: recordId, status: 'error', error: 'Cannot delete append-only records' });
              continue;
            }

            const newVersion = await incrementSyncVersion(db, table, tenantId);

            // Soft delete
            await dbRun(
              db,
              `UPDATE ${table} SET _sync_deleted = 1, _sync_version = ?,
                      _last_modified_by = ?, _last_modified_device = ?,
                      _last_modified_at = ?
               WHERE id = ? AND tenant_id = ?`,
              [newVersion, userId, deviceId, timestamp || new Date().toISOString(), recordId, tenantId]
            );

            await recordChangeLog(db, {
              tableName: table,
              rowId: recordId,
              operation: 'DELETE',
              syncVersion: newVersion,
              deviceId,
              userId,
              tenantId,
            });

            results.push({
              local_id: localId,
              record_id: recordId,
              status: 'applied',
            });
          }
        }

        await dbExec(db, 'COMMIT');
      } catch (txErr) {
        try { await dbExec(db, 'ROLLBACK'); } catch (_) { /* ignore rollback errors */ }
        throw txErr;
      }

      const newVersion = await getGlobalVersion(db, tenantId);

      res.json({
        ok: true,
        version: newVersion,
        results,
        conflicts: conflicts.length > 0 ? conflicts : undefined,
      });
    } catch (err) {
      console.error('Sync push error:', err);
      res.status(500).json({ error: 'Sync push failed', message: err.message });
    }
  });

  // ─── POST /api/sync/orders ──────────────────────────────────────────────
  // Bulk upload offline orders. Idempotent via offline_id dedup.
  router.post('/api/sync/orders', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'Tenant context required' });
      }

      const { orders } = req.body;
      if (!Array.isArray(orders) || orders.length === 0) {
        return res.status(400).json({ error: 'orders array is required' });
      }

      const userId = req.user?.id || null;
      const deviceId = req.headers['x-device-id'] || null;
      const results = [];

      for (const orderData of orders) {
        const offlineId = orderData.offlineId || orderData.offline_id;

        if (!offlineId) {
          results.push({ offline_id: null, status: 'error', error: 'Missing offline_id' });
          continue;
        }

        try {
          // Check if this offline order was already processed (idempotent)
          const existing = await dbGet(
            db,
            `SELECT id, server_order_id FROM offline_sync_queue WHERE offline_id = ? AND tenant_id = ?`,
            [offlineId, tenantId]
          );

          if (existing) {
            results.push({
              offline_id: offlineId,
              server_order_id: existing.server_order_id,
              status: 'duplicate',
            });
            continue;
          }

          // Determine order number using terminal prefix if available
          let orderNumber;
          if (orderData.terminalCode) {
            const termSeq = Date.now().toString(36).toUpperCase();
            orderNumber = `${orderData.terminalCode}-${termSeq}`;
          } else {
            orderNumber = `OFF-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
          }

          await dbExec(db, 'SAVEPOINT order_sp');

          try {
            // Insert order
            const orderResult = await dbRun(
              db,
              `INSERT INTO orders
                (order_number, tenant_id, table_id, status, total_amount, subtotal,
                 order_type, customer_id, customer_name, customer_phone,
                 covers, waiter_id, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                orderNumber,
                tenantId,
                orderData.orderData?.table_id || orderData.table_id || null,
                orderData.orderData?.status || orderData.status || 'pending',
                orderData.orderData?.total_amount || orderData.total_amount || 0,
                orderData.orderData?.subtotal || orderData.subtotal || 0,
                orderData.orderData?.order_type || orderData.order_type || 'takeaway',
                orderData.orderData?.customer_id || orderData.customer_id || null,
                orderData.orderData?.customer_name || orderData.customer_name || null,
                orderData.orderData?.customer_phone || orderData.customer_phone || null,
                orderData.orderData?.covers || orderData.covers || null,
                userId,
                orderData.createdAt || new Date().toISOString(),
              ]
            );
            const serverOrderId = orderResult.lastID;

            // Insert order items
            const items = orderData.orderData?.items || orderData.items || [];
            let total = 0;
            for (const item of items) {
              const price = item.unit_price || item.price || 0;
              const qty = item.quantity || 1;
              total += price * qty;

              await dbRun(
                db,
                `INSERT INTO order_items
                  (order_id, menu_item_id, quantity, price, special_instructions, tenant_id)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [serverOrderId, item.menu_item_id, qty, price, item.notes || item.special_instructions || null, tenantId]
              );

              // Insert item modifiers if present
              const modifiers = item.modifiers || [];
              for (const mod of modifiers) {
                await dbRun(
                  db,
                  `INSERT INTO order_item_modifiers
                    (order_item_id, modifier_id, modifier_name, price_adjustment, tenant_id)
                   VALUES (?, ?, ?, ?, ?)`,
                  [serverOrderId, mod.modifier_id || mod.id, mod.name || null, mod.price_adjustment || mod.price || 0, tenantId]
                );
              }
            }

            // Update total if we computed it
            if (total > 0) {
              await dbRun(
                db,
                `UPDATE orders SET total_amount = ?, subtotal = ? WHERE id = ? AND tenant_id = ?`,
                [total, total, serverOrderId, tenantId]
              );
            }

            // Record in offline_sync_queue for dedup tracking
            await dbRun(
              db,
              `INSERT INTO offline_sync_queue
                (tenant_id, terminal_id, offline_id, order_data, status, server_order_id, synced_at)
               VALUES (?, ?, ?, ?, 'synced', ?, datetime('now'))`,
              [tenantId, orderData.terminal_id || 0, offlineId, JSON.stringify(orderData), serverOrderId]
            );

            // Update sync tracking on orders table
            const newVersion = await incrementSyncVersion(db, 'orders', tenantId);
            await dbRun(
              db,
              `UPDATE orders SET _sync_version = ?, _last_modified_device = ? WHERE id = ?`,
              [newVersion, deviceId, serverOrderId]
            );
            await recordChangeLog(db, {
              tableName: 'orders',
              rowId: serverOrderId,
              operation: 'INSERT',
              syncVersion: newVersion,
              deviceId,
              userId,
              tenantId,
            });

            await dbExec(db, 'RELEASE SAVEPOINT order_sp');

            results.push({
              offline_id: offlineId,
              server_order_id: serverOrderId,
              status: 'created',
            });
          } catch (orderErr) {
            try { await dbExec(db, 'ROLLBACK TO SAVEPOINT order_sp'); } catch (_) { /* ignore */ }

            // Record the failure in the sync queue
            try {
              await dbRun(
                db,
                `INSERT INTO offline_sync_queue
                  (tenant_id, terminal_id, offline_id, order_data, status, error_message)
                 VALUES (?, ?, ?, ?, 'error', ?)`,
                [tenantId, orderData.terminal_id || 0, offlineId, JSON.stringify(orderData), orderErr.message]
              );
            } catch (_) { /* ignore queue insert failure */ }

            results.push({
              offline_id: offlineId,
              status: 'error',
              error: orderErr.message,
            });
          }
        } catch (checkErr) {
          results.push({
            offline_id: offlineId,
            status: 'error',
            error: checkErr.message,
          });
        }
      }

      // Emit socket event for new orders
      const emit = getEmitUpdate();
      if (emit) {
        emit('orders:updated', null, { tenantId });
      }

      res.json({ results });
    } catch (err) {
      console.error('Sync orders error:', err);
      res.status(500).json({ error: 'Sync orders failed', message: err.message });
    }
  });

  // ─── GET /api/sync/menu ─────────────────────────────────────────────────
  // Full menu data for offline POS operation.
  router.get('/api/sync/menu', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'Tenant context required' });
      }

      const [
        menu_items,
        menu_categories,
        modifiers,
        modifier_groups,
        menu_item_modifiers,
        menu_item_modifier_groups,
        dietary_tags,
        menu_item_tags,
        combo_meals,
        combo_meal_items,
        discounts,
        courses,
      ] = await Promise.all([
        dbAll(db, `SELECT * FROM menu_items WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM menu_categories WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0) ORDER BY display_order`, [tenantId]),
        dbAll(db, `SELECT * FROM modifiers WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM modifier_groups WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM menu_item_modifiers WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM menu_item_modifier_groups WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM dietary_tags WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM menu_item_tags WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM combo_meals WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM combo_meal_items WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM discounts WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM courses WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
      ]);

      res.json({
        menu_items,
        menu_categories,
        modifiers,
        modifier_groups,
        menu_item_modifiers,
        menu_item_modifier_groups,
        dietary_tags,
        menu_item_tags,
        combo_meals,
        combo_meal_items,
        discounts,
        courses,
        last_updated: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Sync menu error:', err);
      res.status(500).json({ error: 'Sync menu failed', message: err.message });
    }
  });

  // ─── GET /api/sync/tables ───────────────────────────────────────────────
  // Full table layout data for offline operation.
  router.get('/api/sync/tables', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'Tenant context required' });
      }

      const [restaurant_areas, restaurant_tables, table_sessions] = await Promise.all([
        dbAll(db, `SELECT * FROM restaurant_areas WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM restaurant_tables WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0)`, [tenantId]),
        dbAll(db, `SELECT * FROM table_sessions WHERE tenant_id = ? AND (_sync_deleted IS NULL OR _sync_deleted = 0) AND status = 'active'`, [tenantId]),
      ]);

      res.json({
        restaurant_areas,
        restaurant_tables,
        table_sessions,
        last_updated: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Sync tables error:', err);
      res.status(500).json({ error: 'Sync tables failed', message: err.message });
    }
  });

  // ─── GET /api/sync/status ───────────────────────────────────────────────
  // Device sync status: last sync, pending changes, version info.
  router.get('/api/sync/status', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id ?? req.user?.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'Tenant context required' });
      }

      const deviceId = req.headers['x-device-id'] || null;

      // Current global version
      const currentVersion = await getGlobalVersion(db, tenantId);

      // Device's last sync state
      let deviceState = null;
      if (deviceId) {
        deviceState = await dbGet(
          db,
          `SELECT last_sync_version, last_sync_at FROM device_sync_state
           WHERE device_id = ? AND table_name = '*' AND (tenant_id = ? OR tenant_id IS NULL)`,
          [deviceId, tenantId]
        );
      }

      // Count pending changes since device's last sync
      const lastDeviceVersion = deviceState?.last_sync_version || 0;
      const pendingRow = await dbGet(
        db,
        `SELECT COUNT(*) as count FROM sync_change_log
         WHERE (tenant_id = ? OR tenant_id IS NULL) AND sync_version > ?`,
        [tenantId, lastDeviceVersion]
      );

      // Per-table version info
      const tableVersions = await dbAll(
        db,
        `SELECT table_name, current_version FROM sync_version_counter
         WHERE tenant_id = ? OR (tenant_id IS NULL AND ? IS NULL)
         ORDER BY table_name`,
        [tenantId, tenantId]
      );

      // Unresolved conflicts for this device
      let unresolvedConflicts = 0;
      if (deviceId) {
        const conflictRow = await dbGet(
          db,
          `SELECT COUNT(*) as count FROM sync_conflicts
           WHERE device_id = ? AND (tenant_id = ? OR tenant_id IS NULL) AND resolved_at IS NULL`,
          [deviceId, tenantId]
        );
        unresolvedConflicts = conflictRow?.count || 0;
      }

      res.json({
        current_version: currentVersion,
        device: deviceState ? {
          last_sync_version: deviceState.last_sync_version,
          last_sync_at: deviceState.last_sync_at,
        } : null,
        pending_changes: pendingRow?.count || 0,
        table_versions: tableVersions,
        unresolved_conflicts: unresolvedConflicts,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Sync status error:', err);
      res.status(500).json({ error: 'Sync status failed', message: err.message });
    }
  });

  return router;
};
