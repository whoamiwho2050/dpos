/**
 * Migration 001: Add indexes to all critical tables
 * Indexes on foreign keys, frequently filtered columns, and sort columns
 */

module.exports = async function(db) {
  const run = (sql) => new Promise((resolve, reject) => {
    db.run(sql, (err) => (err ? reject(err) : resolve()));
  });

  const indexes = [
    // Orders
    'CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)',
    'CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id)',
    'CREATE INDEX IF NOT EXISTS idx_orders_table_id ON orders(table_id)',
    'CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_orders_order_type ON orders(order_type)',
    'CREATE INDEX IF NOT EXISTS idx_orders_tenant_id ON orders(tenant_id)',

    // Order Items
    'CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id)',
    'CREATE INDEX IF NOT EXISTS idx_order_items_menu_item_id ON order_items(menu_item_id)',

    // Menu Items
    'CREATE INDEX IF NOT EXISTS idx_menu_items_category_id ON menu_items(category_id)',
    'CREATE INDEX IF NOT EXISTS idx_menu_items_is_available ON menu_items(is_available)',
    'CREATE INDEX IF NOT EXISTS idx_menu_items_tenant_id ON menu_items(tenant_id)',

    // Stock
    'CREATE INDEX IF NOT EXISTS idx_stock_name ON stock(name)',
    'CREATE INDEX IF NOT EXISTS idx_stock_category_id ON stock(category_id)',
    'CREATE INDEX IF NOT EXISTS idx_stock_tenant_id ON stock(tenant_id)',

    // Stock Transactions
    'CREATE INDEX IF NOT EXISTS idx_stock_transactions_stock_id ON stock_transactions(stock_id)',
    'CREATE INDEX IF NOT EXISTS idx_stock_transactions_created_at ON stock_transactions(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_stock_transactions_type ON stock_transactions(transaction_type)',

    // Menu Item Ingredients
    'CREATE INDEX IF NOT EXISTS idx_menu_item_ingredients_menu_item_id ON menu_item_ingredients(menu_item_id)',
    'CREATE INDEX IF NOT EXISTS idx_menu_item_ingredients_stock_id ON menu_item_ingredients(stock_id)',

    // Payments
    'CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id)',
    'CREATE INDEX IF NOT EXISTS idx_payments_created_at ON payments(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status)',

    // Customers
    'CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email)',
    'CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone)',
    'CREATE INDEX IF NOT EXISTS idx_customers_tenant_id ON customers(tenant_id)',

    // Users
    'CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)',
    'CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)',
    'CREATE INDEX IF NOT EXISTS idx_users_tenant_id ON users(tenant_id)',

    // Tables
    'CREATE INDEX IF NOT EXISTS idx_tables_area_id ON restaurant_tables(area_id)',
    'CREATE INDEX IF NOT EXISTS idx_tables_status ON restaurant_tables(status)',

    // Reservations
    'CREATE INDEX IF NOT EXISTS idx_reservations_table_id ON reservations(table_id)',
    'CREATE INDEX IF NOT EXISTS idx_reservations_date ON reservations(reservation_date)',
    'CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status)',

    // Shifts
    'CREATE INDEX IF NOT EXISTS idx_shifts_user_id ON shifts(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_shifts_opened_at ON shifts(opened_at)',

    // Loyalty
    'CREATE INDEX IF NOT EXISTS idx_loyalty_customer_id ON loyalty_points(customer_id)',
    'CREATE INDEX IF NOT EXISTS idx_loyalty_tx_customer_id ON loyalty_transactions(customer_id)',

    // Tenants
    'CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants(slug)',
    'CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants(subscription_status)',
    'CREATE INDEX IF NOT EXISTS idx_tenant_users_user_id ON tenant_users(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_tenant_users_tenant_id ON tenant_users(tenant_id)',

    // Terminals
    'CREATE INDEX IF NOT EXISTS idx_terminals_tenant_id ON terminals(tenant_id)',
    'CREATE INDEX IF NOT EXISTS idx_terminal_sessions_terminal_id ON terminal_sessions(terminal_id)',

    // Print Jobs
    'CREATE INDEX IF NOT EXISTS idx_print_jobs_order_id ON print_jobs(order_id)',
    'CREATE INDEX IF NOT EXISTS idx_print_jobs_station_id ON print_jobs(station_id)',
    'CREATE INDEX IF NOT EXISTS idx_print_jobs_status ON print_jobs(status)',

    // Deliveries
    'CREATE INDEX IF NOT EXISTS idx_deliveries_order_id ON deliveries(order_id)',
    'CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(status)',

    // User Activity
    'CREATE INDEX IF NOT EXISTS idx_user_activity_user_id ON user_activity(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_user_activity_created_at ON user_activity(created_at)',

    // Invoices
    'CREATE INDEX IF NOT EXISTS idx_invoices_supplier_id ON invoices(supplier_id)',
    'CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status)',
  ];

  for (const sql of indexes) {
    try {
      await run(sql);
    } catch (err) {
      if (!err.message.includes('no such table')) {
        console.warn(`Index warning: ${err.message}`);
      }
    }
  }
};
