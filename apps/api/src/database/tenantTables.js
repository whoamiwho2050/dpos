/**
 * Authoritative list of SQLite tables that should have a nullable tenant_id column
 * for row-level multi-tenancy (legacy rows may have NULL before backfill).
 *
 * Keep in sync with routes that filter by tenant_id.
 */
const TABLES_NEEDING_TENANT_ID = [
  'menu_items',
  'modifiers',
  'menu_item_modifiers',
  'menu_bundles',
  'menu_bundle_items',
  'menu_item_recommendations',
  'daily_specials',
  'group_orders',
  'group_order_items',
  'stock_categories',
  'stock_batches',
  'stock',
  'menu_item_ingredients',
  'orders',
  'order_items',
  'order_item_modifiers',
  'stock_transactions',
  'payments',
  'users',
  'user_activity',
  'customers',
  'loyalty_points',
  'loyalty_transactions',
  'suppliers',
  'menu_categories',
  'dietary_tags',
  'menu_item_tags',
  'modifier_groups',
  'menu_item_modifier_groups',
  'combo_meals',
  'combo_meal_items',
  'courses',
  'order_courses',
  'print_stations',
  'print_station_categories',
  'print_jobs',
  'restaurant_areas',
  'restaurant_tables',
  'reservations',
  'table_sessions',
  'customer_saved_addresses',
  'customer_favorites',
  'delivery_zones',
  'discounts',
  'refunds',
  'refund_items',
  'roles',
  'shifts',
  'cash_movements',
  'order_splits',
  'order_split_items',
  'table_transfers',
  'deliveries',
  'gift_cards',
  'gift_card_transactions',
  'waitlist',
  'held_orders',
  'schedules',
  'availability',
  'clock_events',
  'locations',
  'customer_segments',
  'campaigns',
  'customer_preferences',
  'api_keys',
  'webhooks',
  'restaurant_settings',
  'invoices',
  'invoice_items',
  'customer_invoices',
  'customer_invoice_items',
  'invoice_approvals',
];

/**
 * Apply tenant_id column to all listed tables (idempotent).
 * Also runs legacy backfills and optional column adds that used to live in index.js.
 */
function applyTenantIdColumns(db) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      TABLES_NEEDING_TENANT_ID.forEach((tableName) => {
        db.run(`ALTER TABLE ${tableName} ADD COLUMN tenant_id INTEGER`, (err) => {
          const dup =
            err &&
            (err.code === '42701' ||
              err.message.includes('duplicate column') ||
              err.message.includes('already exists'));
          const missing = err && (err.code === '42P01' || err.message.includes('no such table'));
          if (err && !dup && !missing) {
            console.error(`Error adding tenant_id to ${tableName}:`, err.message);
          }
        });
      });

      db.run(
        `UPDATE restaurant_settings SET tenant_id = (SELECT id FROM tenants ORDER BY id LIMIT 1) WHERE tenant_id IS NULL AND EXISTS (SELECT 1 FROM tenants LIMIT 1)`,
        () => {}
      );

      db.run(`ALTER TABLE users ADD COLUMN hourly_rate REAL DEFAULT 0`, () => {});
      db.run(`ALTER TABLE stock ADD COLUMN barcode TEXT`, () => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN barcode TEXT`, () => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN featured_badge TEXT`, () => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN happy_hour_price REAL`, () => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN happy_hour_start TIME`, () => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN happy_hour_end TIME`, () => {});

      db.run('SELECT 1', [], (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

module.exports = {
  TABLES_NEEDING_TENANT_ID,
  applyTenantIdColumns,
};
