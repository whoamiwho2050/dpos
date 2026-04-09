// apps/api/src/services/marketplaceSyncScheduler.js
const marketplaceSync = require('./marketplaceSync');

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

async function fullMenuReconciliation(db, tenantId) {
  try {
    // Fetch all menu categories
    const categories = await dbAll(db,
      'SELECT id as pos_id, name, sort_order FROM menu_categories WHERE tenant_id = ?',
      [tenantId]
    );

    // Fetch all active menu items
    const items = await dbAll(db,
      `SELECT id as pos_id, category_id as pos_category_id, name, description,
              CAST(price * 100 AS INTEGER) as price_cents, is_available
       FROM menu_items WHERE tenant_id = ? AND (active IS NULL OR active = 1)`,
      [tenantId]
    );

    if (categories.length > 0 || items.length > 0) {
      await marketplaceSync.syncMenuIncremental(tenantId, { categories, items });
      console.log(`[SyncScheduler] Full menu reconciliation for tenant ${tenantId}: ${categories.length} categories, ${items.length} items`);
    }
  } catch (err) {
    console.error(`[SyncScheduler] Reconciliation failed for tenant ${tenantId}:`, err.message);
  }
}

function startScheduler(db) {
  // Run every 6 hours
  const INTERVAL = 6 * 60 * 60 * 1000;

  async function reconcileAll() {
    try {
      // Try to find tenants that have marketplace integration via venues table
      let tenants = [];
      try {
        tenants = await dbAll(db,
          `SELECT DISTINCT t.id FROM tenants t
           JOIN venues v ON v.tkawa_tenant_id = t.id
           WHERE v.tkawa_tenant_id IS NOT NULL`
        );
      } catch {
        // venues table may not exist in POS DB — fall through
      }

      // Fallback: reconcile all active tenants
      if (tenants.length === 0) {
        tenants = await dbAll(db, `SELECT id FROM tenants WHERE subscription_status = 'active'`);
      }

      // Second fallback: all tenants regardless of status
      if (tenants.length === 0) {
        tenants = await dbAll(db, `SELECT id FROM tenants`);
      }

      for (const tenant of tenants) {
        await fullMenuReconciliation(db, tenant.id);
      }
    } catch (err) {
      console.error('[SyncScheduler] Batch reconciliation error:', err.message);
    }
  }

  // Initial run after 30 seconds (let server fully start first)
  setTimeout(reconcileAll, 30000);

  // Then every 6 hours
  setInterval(reconcileAll, INTERVAL);

  console.log('[SyncScheduler] Marketplace batch reconciliation scheduled every 6 hours');
}

module.exports = { startScheduler, fullMenuReconciliation };
