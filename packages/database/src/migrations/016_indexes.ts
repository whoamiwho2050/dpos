/**
 * Migration 016 — Comprehensive indexing strategy for PostgreSQL production.
 *
 * Creates:
 * - Composite indexes for multi-tenant queries
 * - Partial indexes for common WHERE clauses
 * - GIN indexes for full-text search
 * - Sync-related indexes
 * - Foreign key indexes (PostgreSQL doesn't auto-create these)
 */

import type { Migration } from './index';

function exec(db: any, sql: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof db.query === 'function') {
      db.query(sql).then(() => resolve(), reject);
    } else {
      reject(new Error('Migration 016 requires a PostgreSQL connection'));
    }
  });
}

/** Helper to create index only if it doesn't exist */
async function createIndex(db: any, sql: string): Promise<void> {
  try {
    await exec(db, sql);
  } catch (err: any) {
    // Ignore "already exists" errors
    if (err?.message?.includes('already exists')) return;
    throw err;
  }
}

export const migration016: Migration = {
  version: 16,
  name: 'indexes',

  async up(db: any): Promise<void> {
    // =====================================================================
    // ORDERS — most queried table
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_orders_tenant_created ON orders(tenant_id, created_at DESC)`);
    await createIndex(db, `CREATE INDEX idx_orders_tenant_status ON orders(tenant_id, status)`);
    await createIndex(db, `CREATE INDEX idx_orders_tenant_type ON orders(tenant_id, order_type)`);
    await createIndex(db, `CREATE INDEX idx_orders_tenant_date ON orders(tenant_id, created_at::DATE)`);
    await createIndex(db, `CREATE INDEX idx_orders_customer ON orders(customer_id) WHERE customer_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_orders_table ON orders(table_id) WHERE table_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_orders_waiter ON orders(waiter_id) WHERE waiter_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_orders_pending ON orders(tenant_id) WHERE status IN ('pending', 'preparing', 'ready')`);

    // =====================================================================
    // ORDER ITEMS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_order_items_order ON order_items(order_id)`);
    await createIndex(db, `CREATE INDEX idx_order_items_menu_item ON order_items(menu_item_id)`);
    await createIndex(db, `CREATE INDEX idx_order_item_modifiers_item ON order_item_modifiers(order_item_id)`);

    // =====================================================================
    // MENU ITEMS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_menu_items_tenant ON menu_items(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_menu_items_category ON menu_items(tenant_id, category_id)`);
    await createIndex(db, `CREATE INDEX idx_menu_items_available ON menu_items(tenant_id) WHERE is_available = true`);
    await createIndex(db, `CREATE INDEX idx_menu_items_featured ON menu_items(tenant_id) WHERE is_featured = true`);
    await createIndex(db, `CREATE INDEX idx_menu_items_86d ON menu_items(tenant_id) WHERE is_86d = true`);

    // Full-text search on menu items
    await createIndex(db, `
      CREATE INDEX idx_menu_items_search ON menu_items
      USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')))
    `);

    // =====================================================================
    // PAYMENTS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_payments_order ON payments(order_id)`);
    await createIndex(db, `CREATE INDEX idx_payments_tenant_created ON payments(tenant_id, created_at DESC)`);
    await createIndex(db, `CREATE INDEX idx_payments_method ON payments(tenant_id, payment_method)`);

    // =====================================================================
    // STOCK
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_stock_tenant ON stock(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_stock_low ON stock(tenant_id) WHERE quantity <= min_threshold`);
    await createIndex(db, `CREATE INDEX idx_stock_expiring ON stock(tenant_id, expiry_date) WHERE track_expiry = true AND expiry_date IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_stock_supplier ON stock(supplier_id) WHERE supplier_id IS NOT NULL`);

    // =====================================================================
    // STOCK TRANSACTIONS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_stock_txn_tenant_created ON stock_transactions(tenant_id, created_at DESC)`);
    await createIndex(db, `CREATE INDEX idx_stock_txn_stock ON stock_transactions(stock_id)`);
    await createIndex(db, `CREATE INDEX idx_stock_txn_type ON stock_transactions(tenant_id, transaction_type)`);

    // =====================================================================
    // KITCHEN ITEMS (unified BOM model)
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_kitchen_items_tenant ON kitchen_items(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_kitchen_items_type ON kitchen_items(tenant_id, item_type)`);
    await createIndex(db, `CREATE INDEX idx_kitchen_items_station ON kitchen_items(station_id) WHERE station_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_kitchen_items_supplier ON kitchen_items(supplier_id) WHERE supplier_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_kitchen_items_low_stock ON kitchen_items(tenant_id) WHERE track_inventory = true AND quantity_on_hand <= min_threshold`);
    await createIndex(db, `CREATE INDEX idx_kitchen_items_active ON kitchen_items(tenant_id) WHERE is_active = true`);
    await createIndex(db, `CREATE INDEX idx_bom_parent ON kitchen_item_bom(parent_id)`);
    await createIndex(db, `CREATE INDEX idx_bom_child ON kitchen_item_bom(child_id)`);
    await createIndex(db, `CREATE INDEX idx_menu_item_components_menu ON menu_item_components(menu_item_id)`);
    await createIndex(db, `CREATE INDEX idx_menu_item_components_kitchen ON menu_item_components(kitchen_item_id)`);

    // =====================================================================
    // INVENTORY TRANSACTIONS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_inv_txn_item ON inventory_transactions(kitchen_item_id)`);
    await createIndex(db, `CREATE INDEX idx_inv_txn_type ON inventory_transactions(transaction_type)`);
    await createIndex(db, `CREATE INDEX idx_inv_txn_tenant_created ON inventory_transactions(tenant_id, created_at DESC)`);

    // =====================================================================
    // CUSTOMERS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_customers_tenant ON customers(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_customers_phone ON customers(tenant_id, phone) WHERE phone IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_customers_email ON customers(tenant_id, email) WHERE email IS NOT NULL`);

    // Full-text search on customers
    await createIndex(db, `
      CREATE INDEX idx_customers_search ON customers
      USING gin(to_tsvector('english', name || ' ' || COALESCE(email, '') || ' ' || COALESCE(phone, '')))
    `);

    // =====================================================================
    // LOYALTY
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_loyalty_points_customer ON loyalty_points(customer_id)`);
    await createIndex(db, `CREATE INDEX idx_loyalty_txn_customer ON loyalty_transactions(customer_id)`);
    await createIndex(db, `CREATE INDEX idx_loyalty_txn_tenant ON loyalty_transactions(tenant_id, created_at DESC)`);

    // =====================================================================
    // TABLES & RESERVATIONS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_tables_tenant ON restaurant_tables(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_tables_area ON restaurant_tables(area_id)`);
    await createIndex(db, `CREATE INDEX idx_tables_available ON restaurant_tables(tenant_id) WHERE status = 'available'`);
    await createIndex(db, `CREATE INDEX idx_reservations_tenant_date ON reservations(tenant_id, reservation_date)`);
    await createIndex(db, `CREATE INDEX idx_reservations_table ON reservations(table_id) WHERE table_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_table_sessions_table ON table_sessions(table_id)`);
    await createIndex(db, `CREATE INDEX idx_table_sessions_open ON table_sessions(tenant_id) WHERE closed_at IS NULL`);

    // =====================================================================
    // SHIFTS & STAFF
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_shifts_tenant ON shifts(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_shifts_user ON shifts(user_id)`);
    await createIndex(db, `CREATE INDEX idx_shifts_open ON shifts(tenant_id) WHERE status = 'open'`);
    await createIndex(db, `CREATE INDEX idx_cash_movements_shift ON cash_movements(shift_id)`);
    await createIndex(db, `CREATE INDEX idx_schedules_tenant_date ON schedules(tenant_id, shift_date)`);
    await createIndex(db, `CREATE INDEX idx_schedules_user ON schedules(user_id)`);
    await createIndex(db, `CREATE INDEX idx_clock_events_user ON clock_events(user_id, timestamp DESC)`);

    // =====================================================================
    // USERS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_users_tenant ON users(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_users_active ON users(tenant_id) WHERE is_active = true`);
    await createIndex(db, `CREATE INDEX idx_users_email ON users(email) WHERE email IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_user_activity_tenant ON user_activity(tenant_id, created_at DESC)`);
    await createIndex(db, `CREATE INDEX idx_user_activity_user ON user_activity(user_id)`);

    // =====================================================================
    // DELIVERY
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_deliveries_tenant ON deliveries(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_deliveries_order ON deliveries(order_id)`);
    await createIndex(db, `CREATE INDEX idx_deliveries_active ON deliveries(tenant_id) WHERE status IN ('pending', 'assigned', 'picked_up')`);
    await createIndex(db, `CREATE INDEX idx_deliveries_driver ON deliveries(driver_id) WHERE driver_id IS NOT NULL`);

    // =====================================================================
    // GIFT CARDS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_gift_cards_tenant ON gift_cards(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_gift_cards_number ON gift_cards(card_number)`);
    await createIndex(db, `CREATE INDEX idx_gift_cards_active ON gift_cards(tenant_id) WHERE is_active = true AND balance > 0`);

    // =====================================================================
    // PRINT JOBS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_print_jobs_pending ON print_jobs(station_id) WHERE status = 'pending'`);
    await createIndex(db, `CREATE INDEX idx_print_jobs_order ON print_jobs(order_id)`);

    // =====================================================================
    // INVOICES
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_invoices_tenant ON invoices(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_invoices_supplier ON invoices(supplier_id) WHERE supplier_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_invoices_status ON invoices(tenant_id, status)`);

    // =====================================================================
    // PURCHASE ORDERS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_po_tenant ON purchase_orders(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_po_supplier ON purchase_orders(supplier_id)`);
    await createIndex(db, `CREATE INDEX idx_po_status ON purchase_orders(tenant_id, status)`);
    await createIndex(db, `CREATE INDEX idx_po_items_po ON purchase_order_items(po_id)`);

    // =====================================================================
    // PREP LISTS & WASTE
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_prep_lists_tenant_date ON prep_lists(tenant_id, prep_date)`);
    await createIndex(db, `CREATE INDEX idx_prep_list_items_list ON prep_list_items(prep_list_id)`);
    await createIndex(db, `CREATE INDEX idx_waste_log_tenant ON waste_log(tenant_id, logged_at DESC)`);
    await createIndex(db, `CREATE INDEX idx_waste_log_station ON waste_log(station_id) WHERE station_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_prep_counts_tenant ON prep_counts(tenant_id, count_date)`);

    // =====================================================================
    // PAR LEVELS & SALES PATTERNS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_par_schedules_item ON par_level_schedules(kitchen_item_id)`);
    await createIndex(db, `CREATE INDEX idx_occasions_tenant ON special_occasions(tenant_id) WHERE is_active = true`);
    await createIndex(db, `CREATE INDEX idx_occasions_dates ON special_occasions(start_date, end_date)`);
    await createIndex(db, `CREATE INDEX idx_sales_patterns_item ON sales_day_patterns(kitchen_item_id, day_of_week)`);

    // =====================================================================
    // CHECKLISTS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_checklist_templates_tenant ON checklist_templates(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_checklist_instances_tenant_date ON checklist_instances(tenant_id, instance_date)`);
    await createIndex(db, `CREATE INDEX idx_checklist_instance_items_instance ON checklist_instance_items(instance_id)`);

    // =====================================================================
    // TERMINALS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_terminals_tenant ON terminals(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_terminal_sessions_terminal ON terminal_sessions(terminal_id)`);
    await createIndex(db, `CREATE INDEX idx_terminal_activity_terminal ON terminal_activity(terminal_id, created_at DESC)`);

    // =====================================================================
    // SYNC INFRASTRUCTURE
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_sync_cl_tenant_version ON sync_change_log(tenant_id, sync_version)`);
    await createIndex(db, `CREATE INDEX idx_sync_cl_table_version ON sync_change_log(table_name, sync_version)`);
    await createIndex(db, `CREATE INDEX idx_sync_cl_tenant_table ON sync_change_log(tenant_id, table_name, sync_version)`);
    await createIndex(db, `CREATE INDEX idx_sync_conflicts_unresolved ON sync_conflicts(table_name) WHERE resolved_at IS NULL`);
    await createIndex(db, `CREATE INDEX idx_device_sync_device ON device_sync_state(device_id, table_name)`);
    await createIndex(db, `CREATE INDEX idx_offline_queue_pending ON offline_sync_queue(terminal_id) WHERE status = 'pending'`);

    // =====================================================================
    // MULTI-TENANT ADMIN
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_tenant_users_tenant ON tenant_users(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_tenant_users_user ON tenant_users(user_id)`);
    await createIndex(db, `CREATE INDEX idx_subscriptions_tenant ON subscriptions(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_subscriptions_stripe ON subscriptions(stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_support_tickets_tenant ON support_tickets(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_support_tickets_open ON support_tickets(tenant_id) WHERE status = 'open'`);
    await createIndex(db, `CREATE INDEX idx_audit_logs_admin ON super_admin_audit_logs(admin_user_id, created_at DESC)`);

    // =====================================================================
    // MARKETPLACE
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_vendors_status ON marketplace_vendors(status)`);
    await createIndex(db, `CREATE INDEX idx_vendors_tenant ON marketplace_vendors(tenant_id) WHERE tenant_id IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_vendor_listings_vendor ON vendor_listings(vendor_id)`);
    await createIndex(db, `CREATE INDEX idx_vendor_listings_available ON vendor_listings(vendor_id) WHERE is_available = true`);
    await createIndex(db, `CREATE INDEX idx_vendor_offers_active ON vendor_offers(vendor_id) WHERE status = 'active'`);
    await createIndex(db, `CREATE INDEX idx_consumer_wallet_consumer ON consumer_wallet_txns(consumer_id)`);
    await createIndex(db, `CREATE INDEX idx_offer_redemptions_consumer ON offer_redemptions(consumer_id)`);
    await createIndex(db, `CREATE INDEX idx_offer_redemptions_offer ON offer_redemptions(offer_id)`);

    // =====================================================================
    // SUPPLIERS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_suppliers_tenant ON suppliers(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_suppliers_active ON suppliers(tenant_id) WHERE is_active = true`);

    // =====================================================================
    // DISCOUNTS
    // =====================================================================
    await createIndex(db, `CREATE INDEX idx_discounts_tenant ON discounts(tenant_id)`);
    await createIndex(db, `CREATE INDEX idx_discounts_code ON discounts(code) WHERE code IS NOT NULL`);
    await createIndex(db, `CREATE INDEX idx_discounts_active ON discounts(tenant_id) WHERE is_active = true`);
  },

  async down(db: any): Promise<void> {
    // Drop all indexes created in this migration
    // PostgreSQL CASCADE will handle dependencies
    const indexes = [
      // Orders
      'idx_orders_tenant_created', 'idx_orders_tenant_status', 'idx_orders_tenant_type',
      'idx_orders_tenant_date', 'idx_orders_customer', 'idx_orders_table',
      'idx_orders_waiter', 'idx_orders_pending',
      // Order items
      'idx_order_items_order', 'idx_order_items_menu_item', 'idx_order_item_modifiers_item',
      // Menu
      'idx_menu_items_tenant', 'idx_menu_items_category', 'idx_menu_items_available',
      'idx_menu_items_featured', 'idx_menu_items_86d', 'idx_menu_items_search',
      // Payments
      'idx_payments_order', 'idx_payments_tenant_created', 'idx_payments_method',
      // Stock
      'idx_stock_tenant', 'idx_stock_low', 'idx_stock_expiring', 'idx_stock_supplier',
      'idx_stock_txn_tenant_created', 'idx_stock_txn_stock', 'idx_stock_txn_type',
      // Kitchen
      'idx_kitchen_items_tenant', 'idx_kitchen_items_type', 'idx_kitchen_items_station',
      'idx_kitchen_items_supplier', 'idx_kitchen_items_low_stock', 'idx_kitchen_items_active',
      'idx_bom_parent', 'idx_bom_child', 'idx_menu_item_components_menu',
      'idx_menu_item_components_kitchen',
      // Inventory txn
      'idx_inv_txn_item', 'idx_inv_txn_type', 'idx_inv_txn_tenant_created',
      // Customers
      'idx_customers_tenant', 'idx_customers_phone', 'idx_customers_email', 'idx_customers_search',
      // Loyalty
      'idx_loyalty_points_customer', 'idx_loyalty_txn_customer', 'idx_loyalty_txn_tenant',
      // Tables
      'idx_tables_tenant', 'idx_tables_area', 'idx_tables_available',
      'idx_reservations_tenant_date', 'idx_reservations_table',
      'idx_table_sessions_table', 'idx_table_sessions_open',
      // Shifts
      'idx_shifts_tenant', 'idx_shifts_user', 'idx_shifts_open',
      'idx_cash_movements_shift', 'idx_schedules_tenant_date', 'idx_schedules_user',
      'idx_clock_events_user',
      // Users
      'idx_users_tenant', 'idx_users_active', 'idx_users_email',
      'idx_user_activity_tenant', 'idx_user_activity_user',
      // Delivery
      'idx_deliveries_tenant', 'idx_deliveries_order', 'idx_deliveries_active', 'idx_deliveries_driver',
      // Gift cards
      'idx_gift_cards_tenant', 'idx_gift_cards_number', 'idx_gift_cards_active',
      // Print
      'idx_print_jobs_pending', 'idx_print_jobs_order',
      // Invoices
      'idx_invoices_tenant', 'idx_invoices_supplier', 'idx_invoices_status',
      // PO
      'idx_po_tenant', 'idx_po_supplier', 'idx_po_status', 'idx_po_items_po',
      // Prep
      'idx_prep_lists_tenant_date', 'idx_prep_list_items_list',
      'idx_waste_log_tenant', 'idx_waste_log_station', 'idx_prep_counts_tenant',
      // Par
      'idx_par_schedules_item', 'idx_occasions_tenant', 'idx_occasions_dates',
      'idx_sales_patterns_item',
      // Checklists
      'idx_checklist_templates_tenant', 'idx_checklist_instances_tenant_date',
      'idx_checklist_instance_items_instance',
      // Terminals
      'idx_terminals_tenant', 'idx_terminal_sessions_terminal', 'idx_terminal_activity_terminal',
      // Sync
      'idx_sync_cl_tenant_version', 'idx_sync_cl_table_version', 'idx_sync_cl_tenant_table',
      'idx_sync_conflicts_unresolved', 'idx_device_sync_device', 'idx_offline_queue_pending',
      // Admin
      'idx_tenant_users_tenant', 'idx_tenant_users_user', 'idx_subscriptions_tenant',
      'idx_subscriptions_stripe', 'idx_support_tickets_tenant', 'idx_support_tickets_open',
      'idx_audit_logs_admin',
      // Marketplace
      'idx_vendors_status', 'idx_vendors_tenant', 'idx_vendor_listings_vendor',
      'idx_vendor_listings_available', 'idx_vendor_offers_active',
      'idx_consumer_wallet_consumer', 'idx_offer_redemptions_consumer',
      'idx_offer_redemptions_offer',
      // Suppliers
      'idx_suppliers_tenant', 'idx_suppliers_active',
      // Discounts
      'idx_discounts_tenant', 'idx_discounts_code', 'idx_discounts_active',
    ];

    for (const idx of indexes) {
      await exec(db, `DROP INDEX IF EXISTS ${idx}`);
    }
  },
};
