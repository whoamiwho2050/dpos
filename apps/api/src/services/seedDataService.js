/**
 * Comprehensive Seed Data Service
 *
 * Generates realistic restaurant data touching every module.
 * Used by super admin to provision demo/mock data for new venues,
 * available during onboarding or post-onboarding.
 */

const bcrypt = require('bcryptjs');

function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

/**
 * Import comprehensive seed data for a tenant.
 * @param {object} db - SQLite database instance
 * @param {number} tenantId - The tenant to seed
 * @param {object} [opts] - Options
 * @param {boolean} [opts.includeOrders=true] - Include sample orders & transactions
 * @param {boolean} [opts.includeCustomers=true] - Include sample customers
 * @param {boolean} [opts.includeMarketplace=false] - Include marketplace vendor data
 * @returns {Promise<object>} Summary of seeded data
 */
async function importSeedData(db, tenantId, opts = {}) {
  const { includeOrders = true, includeCustomers = true, includeMarketplace = false } = opts;
  const summary = {};
  const T = tenantId;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 1. USERS & ROLES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const managerHash = bcrypt.hashSync('manager123', 10);
  const cashierHash = bcrypt.hashSync('cashier123', 10);
  const kitchenHash = bcrypt.hashSync('kitchen123', 10);
  const chef1Hash   = bcrypt.hashSync('chef123', 10);
  const waiterHash  = bcrypt.hashSync('waiter123', 10);

  const users = [
    ['manager1', 'manager@demo.com', managerHash, 'manager', 'EMP-002', 'Floor Manager'],
    ['cashier1', 'cashier@demo.com', cashierHash, 'cashier', 'EMP-003', 'Head Cashier'],
    ['cashier2', 'cashier2@demo.com', cashierHash, 'cashier', 'EMP-004', 'Cashier'],
    ['headchef', 'chef@demo.com', chef1Hash, 'kitchen', 'EMP-005', 'Head Chef'],
    ['souschef', 'souschef@demo.com', chef1Hash, 'kitchen', 'EMP-006', 'Sous Chef'],
    ['kitchen1', 'kitchen1@demo.com', kitchenHash, 'kitchen', 'EMP-007', 'Line Cook'],
    ['waiter1', 'waiter1@demo.com', waiterHash, 'cashier', 'EMP-008', 'Waiter'],
    ['waiter2', 'waiter2@demo.com', waiterHash, 'cashier', 'EMP-009', 'Waiter'],
  ];
  const userIds = {};
  for (const [username, email, hash, role, empId, position] of users) {
    try {
      const r = await dbRun(db,
        `INSERT OR IGNORE INTO users (username, email, password_hash, role, employee_id, position, is_active, tenant_id) VALUES (?,?,?,?,?,?,1,?)`,
        [username, email, hash, role, empId, position, T]);
      if (r.lastID) userIds[username] = r.lastID;
    } catch (e) { /* skip duplicates */ }
  }
  summary.users = Object.keys(userIds).length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 2. RESTAURANT SETTINGS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const settings = [
    ['restaurant_name', 'The Golden Fork Bistro'],
    ['restaurant_address', '123 Gourmet Lane, Foodville'],
    ['restaurant_phone', '+64 21 555 0100'],
    ['currency', 'NZD'], ['currency_symbol', '$'],
    ['tax_rate', '15'], ['tax_inclusive', 'true'],
    ['service_charge_enabled', 'true'], ['service_charge_rate', '10'],
    ['service_charge_applies_to', 'dine_in'],
    ['timezone', 'Pacific/Auckland'],
    ['receipt_header', 'The Golden Fork Bistro'],
    ['receipt_footer', 'Thank you for dining with us! See you soon.'],
    ['order_type_dine_in_enabled', 'true'],
    ['order_type_takeaway_enabled', 'true'],
    ['order_type_delivery_enabled', 'true'],
    ['upsell_enabled', 'true'], ['upsell_max_items', '4'],
    ['dine_in_pairing_enabled', 'true'],
  ];
  for (const [key, value] of settings) {
    await dbRun(db, `INSERT OR REPLACE INTO restaurant_settings (key, value, tenant_id) VALUES (?,?,?)`, [key, value, T]);
  }
  summary.settings = settings.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 3. RESTAURANT AREAS & TABLES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const areas = [
    ['Main Dining', 1], ['Outdoor Patio', 2], ['Bar Area', 3], ['Private Room', 4]
  ];
  const areaIds = {};
  for (const [name, order] of areas) {
    const r = await dbRun(db, `INSERT INTO restaurant_areas (name, display_order, is_active, tenant_id) VALUES (?,?,1,?)`, [name, order, T]);
    areaIds[name] = r.lastID;
  }

  const tables = [
    // Main Dining: 8 tables
    [areaIds['Main Dining'], 'T1', 2, 'round', 50, 50], [areaIds['Main Dining'], 'T2', 2, 'round', 180, 50],
    [areaIds['Main Dining'], 'T3', 4, 'square', 50, 180], [areaIds['Main Dining'], 'T4', 4, 'square', 180, 180],
    [areaIds['Main Dining'], 'T5', 6, 'rectangular', 50, 310], [areaIds['Main Dining'], 'T6', 6, 'rectangular', 180, 310],
    [areaIds['Main Dining'], 'T7', 4, 'square', 310, 50], [areaIds['Main Dining'], 'T8', 8, 'rectangular', 310, 180],
    // Patio: 4 tables
    [areaIds['Outdoor Patio'], 'P1', 4, 'round', 50, 50], [areaIds['Outdoor Patio'], 'P2', 4, 'round', 180, 50],
    [areaIds['Outdoor Patio'], 'P3', 2, 'round', 50, 180], [areaIds['Outdoor Patio'], 'P4', 6, 'rectangular', 180, 180],
    // Bar: 4 seats
    [areaIds['Bar Area'], 'B1', 2, 'round', 50, 50], [areaIds['Bar Area'], 'B2', 2, 'round', 150, 50],
    [areaIds['Bar Area'], 'B3', 2, 'round', 250, 50], [areaIds['Bar Area'], 'B4', 4, 'square', 350, 50],
    // Private: 1 large table
    [areaIds['Private Room'], 'VIP', 12, 'rectangular', 100, 100],
  ];
  for (const [area_id, num, cap, shape, x, y] of tables) {
    await dbRun(db, `INSERT INTO restaurant_tables (area_id, table_number, capacity, shape, pos_x, pos_y, status, is_active, tenant_id) VALUES (?,?,?,?,?,?,'available',1,?)`,
      [area_id, num, cap, shape, x, y, T]);
  }
  summary.areas = areas.length;
  summary.tables = tables.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 4. COURSES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const courses = [
    ['Amuse-Bouche', 0, 0], ['Starter', 1, 0], ['Main Course', 2, 12], ['Dessert', 3, 0], ['Coffee & Petit Fours', 4, 0]
  ];
  const courseIds = {};
  for (const [name, order, delay] of courses) {
    const r = await dbRun(db, `INSERT INTO courses (name, display_order, default_fire_delay_minutes, is_active, tenant_id) VALUES (?,?,?,1,?)`, [name, order, delay, T]);
    courseIds[name] = r.lastID;
  }
  summary.courses = courses.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 5. PRINT STATIONS & KITCHEN STATIONS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const printStations = [
    ['Main Kitchen KDS', 'kitchen', 'screen', 1],
    ['Bar Printer', 'bar', 'screen', 2],
    ['Dessert Station', 'kitchen', 'screen', 3],
    ['Expeditor Screen', 'kitchen', 'screen', 4],
  ];
  const psIds = {};
  for (const [name, type, printer, order] of printStations) {
    const r = await dbRun(db, `INSERT INTO print_stations (name, station_type, printer_type, is_active, display_order, tenant_id) VALUES (?,?,?,1,?,?)`,
      [name, type, printer, order, T]);
    psIds[name] = r.lastID;
  }

  const kitchenStations = [
    ['Hot Line',    'HOT',  '#ef4444', psIds['Main Kitchen KDS'], 1],
    ['Cold Line',   'COLD', '#3b82f6', psIds['Main Kitchen KDS'], 2],
    ['Grill',       'GRL',  '#f97316', psIds['Main Kitchen KDS'], 3],
    ['Pastry',      'PST',  '#a855f7', psIds['Dessert Station'],  4],
    ['Prep',        'PREP', '#22c55e', null, 5],
    ['Bar',         'BAR',  '#eab308', psIds['Bar Printer'], 6],
  ];
  const ksIds = {};
  for (const [name, code, color, psId, order] of kitchenStations) {
    const r = await dbRun(db, `INSERT INTO kitchen_stations (tenant_id, name, code, color, print_station_id, display_order, is_active) VALUES (?,?,?,?,?,?,1)`,
      [T, name, code, color, psId, order]);
    ksIds[name] = r.lastID;
  }
  summary.printStations = printStations.length;
  summary.kitchenStations = kitchenStations.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 6. SUPPLIERS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [name, contact, email, phone, address, delivery_days, cutoff, lead_time, min_order, order_method, order_email, payment_terms]
  const suppliers = [
    ['Fresh Harvest Produce', 'Tom Green', 'tom@freshproduce.co.nz', '+64 9 555 1001', '15 Market St, Auckland',   [1,3,5], '14:00', 1, 50, 'email', 'orders@freshproduce.co.nz', 'net7'],
    ['Oceanic Seafood',       'Sarah Waters', 'orders@oceanicseafood.co.nz', '+64 9 555 1002', '42 Wharf Rd, Auckland', [1,2,3,4,5], '10:00', 1, 80, 'email', 'orders@oceanicseafood.co.nz', 'cod'],
    ['Premium Meats NZ',      'Mike Butcher', 'mike@premiummeats.co.nz', '+64 9 555 1003', '8 Stockyard Ave, Hamilton', [2,4], '15:00', 2, 100, 'phone', null, 'net14'],
    ['Artisan Bakery Supply',  'Lisa Baker', 'supply@artisanbakery.co.nz', '+64 9 555 1004', '23 Flour Mill Rd, Christchurch', [1,4], '12:00', 3, 40, 'email', 'orders@artisanbakery.co.nz', 'net30'],
    ['NZ Dairy Direct',       'James Milner', 'orders@nzdairy.co.nz', '+64 9 555 1005', '5 Dairy Lane, Waikato', [1,2,3,4,5,6], '06:00', 1, 30, 'email', 'orders@nzdairy.co.nz', 'net7'],
    ['Pacific Spice Traders',  'Anna Spice', 'anna@pacificspice.co.nz', '+64 9 555 1006', '77 Import Rd, Auckland', [3], '16:00', 5, 60, 'email', 'anna@pacificspice.co.nz', 'net30'],
    ['Vineyard Wines & Spirits','Robert Vine', 'rob@vineyardwines.co.nz', '+64 9 555 1007', '101 Grape Ave, Marlborough', [2,5], '14:00', 3, 150, 'portal', null, 'net14'],
    ['Euro Imports Deli',      'Marco Rossi', 'marco@euroimports.co.nz', '+64 9 555 1008', '33 Gourmet St, Wellington', [1,3,5], '11:00', 2, 75, 'email', 'orders@euroimports.co.nz', 'net14'],
    ['Local Greens Organic',   'Jade Leaf', 'jade@localgreens.co.nz', '+64 9 555 1009', '12 Organic Way, Hawkes Bay', [1,3,5], '13:00', 1, 25, 'whatsapp', null, 'cod'],
    ['Kitchen Equipment Co',   'Dave Tool', 'dave@kitchenequip.co.nz', '+64 9 555 1010', '90 Industrial Blvd, Auckland', null, null, 7, 200, 'manual', null, 'net30'],
  ];
  const supIds = {};
  for (const [name, contact, email, phone, address, deliveryDays, cutoff, leadTime, minOrder, orderMethod, orderEmail, payTerms] of suppliers) {
    const r = await dbRun(db,
      `INSERT INTO suppliers (name, contact_person, email, phone, address, delivery_days, cutoff_time, lead_time_days, min_order_amount, preferred_order_method, order_email, payment_terms, is_active, tenant_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?)`,
      [name, contact, email, phone, address, deliveryDays ? JSON.stringify(deliveryDays) : null, cutoff, leadTime, minOrder, orderMethod, orderEmail, payTerms, T]);
    supIds[name] = r.lastID;
  }
  summary.suppliers = suppliers.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 7. STOCK CATEGORIES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const stockCats = ['Produce', 'Proteins', 'Dairy & Eggs', 'Dry Goods', 'Oils & Condiments', 'Beverages', 'Spices & Herbs', 'Bakery', 'Frozen', 'Cleaning'];
  for (const name of stockCats) {
    await dbRun(db, `INSERT OR IGNORE INTO stock_categories (name, tenant_id) VALUES (?,?)`, [name, T]);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 8. STOCK ITEMS (Raw Materials) + KITCHEN ITEMS (Unified)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [name, unit, qty, min_threshold, cost_per_unit, supplier_key, category]
  const stockItems = [
    // Produce
    ['Tomatoes', 'kg', 25, 5, 4.50, 'Fresh Harvest Produce', 'Produce'],
    ['Onions', 'kg', 20, 5, 2.00, 'Fresh Harvest Produce', 'Produce'],
    ['Garlic', 'kg', 5, 1, 12.00, 'Fresh Harvest Produce', 'Produce'],
    ['Fresh Basil', 'bunch', 15, 5, 3.50, 'Local Greens Organic', 'Spices & Herbs'],
    ['Lettuce (Mixed)', 'kg', 10, 3, 8.00, 'Local Greens Organic', 'Produce'],
    ['Potatoes', 'kg', 40, 10, 2.50, 'Fresh Harvest Produce', 'Produce'],
    ['Carrots', 'kg', 15, 5, 3.00, 'Fresh Harvest Produce', 'Produce'],
    ['Mushrooms', 'kg', 8, 2, 14.00, 'Fresh Harvest Produce', 'Produce'],
    ['Lemon', 'each', 30, 10, 0.80, 'Fresh Harvest Produce', 'Produce'],
    ['Avocado', 'each', 20, 5, 2.50, 'Fresh Harvest Produce', 'Produce'],
    ['Capsicum (Mixed)', 'kg', 8, 3, 6.00, 'Fresh Harvest Produce', 'Produce'],
    ['Spinach', 'kg', 5, 2, 10.00, 'Local Greens Organic', 'Produce'],
    // Proteins
    ['Chicken Breast', 'kg', 20, 5, 14.00, 'Premium Meats NZ', 'Proteins'],
    ['Beef Scotch Fillet', 'kg', 15, 3, 42.00, 'Premium Meats NZ', 'Proteins'],
    ['Lamb Rack', 'kg', 10, 2, 55.00, 'Premium Meats NZ', 'Proteins'],
    ['Pork Belly', 'kg', 12, 3, 18.00, 'Premium Meats NZ', 'Proteins'],
    ['Salmon Fillet', 'kg', 8, 2, 38.00, 'Oceanic Seafood', 'Proteins'],
    ['Prawns (Large)', 'kg', 5, 2, 45.00, 'Oceanic Seafood', 'Proteins'],
    ['Mussels', 'kg', 10, 3, 12.00, 'Oceanic Seafood', 'Proteins'],
    ['Bacon', 'kg', 10, 3, 16.00, 'Premium Meats NZ', 'Proteins'],
    ['Beef Mince', 'kg', 15, 5, 16.00, 'Premium Meats NZ', 'Proteins'],
    // Dairy & Eggs
    ['Eggs (Free Range)', 'dozen', 20, 5, 7.50, 'NZ Dairy Direct', 'Dairy & Eggs'],
    ['Butter (Unsalted)', 'kg', 10, 3, 12.00, 'NZ Dairy Direct', 'Dairy & Eggs'],
    ['Heavy Cream', 'L', 15, 5, 8.00, 'NZ Dairy Direct', 'Dairy & Eggs'],
    ['Parmesan', 'kg', 5, 1, 35.00, 'Euro Imports Deli', 'Dairy & Eggs'],
    ['Mozzarella (Fresh)', 'kg', 8, 2, 22.00, 'Euro Imports Deli', 'Dairy & Eggs'],
    ['Blue Cheese', 'kg', 3, 1, 40.00, 'Euro Imports Deli', 'Dairy & Eggs'],
    ['Milk (Full)', 'L', 20, 5, 2.50, 'NZ Dairy Direct', 'Dairy & Eggs'],
    // Dry Goods
    ['Flour (00)', 'kg', 50, 15, 3.50, 'Artisan Bakery Supply', 'Dry Goods'],
    ['Arborio Rice', 'kg', 10, 3, 6.00, 'Euro Imports Deli', 'Dry Goods'],
    ['Spaghetti (Dried)', 'kg', 15, 5, 4.50, 'Euro Imports Deli', 'Dry Goods'],
    ['Penne (Dried)', 'kg', 10, 5, 4.50, 'Euro Imports Deli', 'Dry Goods'],
    ['Breadcrumbs (Panko)', 'kg', 5, 2, 8.00, 'Artisan Bakery Supply', 'Dry Goods'],
    ['Sugar', 'kg', 10, 3, 2.50, 'Artisan Bakery Supply', 'Dry Goods'],
    ['Chocolate (70%)', 'kg', 5, 1, 18.00, 'Euro Imports Deli', 'Dry Goods'],
    // Oils & Condiments
    ['Olive Oil (Extra Virgin)', 'L', 10, 3, 16.00, 'Euro Imports Deli', 'Oils & Condiments'],
    ['Vegetable Oil', 'L', 20, 5, 4.00, 'Fresh Harvest Produce', 'Oils & Condiments'],
    ['Balsamic Vinegar', 'L', 3, 1, 22.00, 'Euro Imports Deli', 'Oils & Condiments'],
    ['Soy Sauce', 'L', 5, 2, 8.00, 'Pacific Spice Traders', 'Oils & Condiments'],
    ['Dijon Mustard', 'kg', 3, 1, 12.00, 'Euro Imports Deli', 'Oils & Condiments'],
    // Spices
    ['Salt (Sea)', 'kg', 10, 3, 3.00, 'Pacific Spice Traders', 'Spices & Herbs'],
    ['Black Pepper (Whole)', 'kg', 3, 1, 25.00, 'Pacific Spice Traders', 'Spices & Herbs'],
    ['Paprika (Smoked)', 'kg', 2, 0.5, 30.00, 'Pacific Spice Traders', 'Spices & Herbs'],
    ['Cumin (Ground)', 'kg', 2, 0.5, 20.00, 'Pacific Spice Traders', 'Spices & Herbs'],
    ['Chilli Flakes', 'kg', 2, 0.5, 22.00, 'Pacific Spice Traders', 'Spices & Herbs'],
    ['Thyme (Fresh)', 'bunch', 10, 3, 4.00, 'Local Greens Organic', 'Spices & Herbs'],
    ['Rosemary (Fresh)', 'bunch', 10, 3, 4.00, 'Local Greens Organic', 'Spices & Herbs'],
    // Beverages
    ['Coffee Beans (Espresso)', 'kg', 10, 3, 35.00, 'Pacific Spice Traders', 'Beverages'],
    ['Coca-Cola (330ml)', 'each', 48, 12, 1.20, 'Fresh Harvest Produce', 'Beverages'],
    ['Sparkling Water (750ml)', 'each', 24, 6, 2.50, 'Fresh Harvest Produce', 'Beverages'],
    ['Orange Juice (Fresh)', 'L', 10, 3, 6.00, 'Fresh Harvest Produce', 'Beverages'],
    ['House White Wine', 'bottle', 24, 6, 12.00, 'Vineyard Wines & Spirits', 'Beverages'],
    ['House Red Wine', 'bottle', 24, 6, 14.00, 'Vineyard Wines & Spirits', 'Beverages'],
    ['Craft Beer (IPA)', 'each', 48, 12, 4.50, 'Vineyard Wines & Spirits', 'Beverages'],
  ];

  const stockIds = {};
  const kiPurchasedIds = {};
  for (const [name, unit, qty, min_t, cost, supKey, category] of stockItems) {
    const supId = supIds[supKey] || null;
    // Insert into legacy stock
    const sr = await dbRun(db,
      `INSERT INTO stock (name, unit, quantity, min_threshold, cost_per_unit, supplier_id, category, tenant_id) VALUES (?,?,?,?,?,?,?,?)`,
      [name, unit, qty, min_t, cost, supId, category, T]);
    stockIds[name] = sr.lastID;

    // Insert into unified kitchen_items
    const kr = await dbRun(db,
      `INSERT INTO kitchen_items (tenant_id, name, category, item_type, unit, quantity_on_hand, min_threshold, cost_per_unit, computed_cost_per_unit, supplier_id, lead_time_days, is_active) VALUES (?,?,?,'purchased',?,?,?,?,?,?,7,1)`,
      [T, name, category, unit, qty, min_t, cost, cost, supId]);
    kiPurchasedIds[name] = kr.lastID;
  }
  summary.stockItems = stockItems.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 9. KITCHEN ITEMS — PRODUCED (Prep Items with BOM)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [name, category, yield_qty, yield_unit, prep_time, station_key, shelf_life_hrs, par_level, difficulty, chef_notes]
  const producedItems = [
    ['Pizza Dough',      'base',    10, 'portion',  45, 'Prep',     24, 20, 'medium', 'Rest 2hrs minimum before use. Keep covered.'],
    ['Pasta Dough',      'base',     8, 'portion',  30, 'Prep',     12, 15, 'medium', 'Do not over-knead. Rest 30 min.'],
    ['Tomato Sauce',     'sauce',    5, 'L',        40, 'Hot Line', 72, 8,  'easy',   'San Marzano style. Season at the end.'],
    ['Basil Pesto',      'sauce',    2, 'L',        15, 'Cold Line',48, 4,  'easy',   'Toast pine nuts first. Do not over-blend.'],
    ['Beurre Blanc',     'sauce',    2, 'L',        20, 'Hot Line',  8, 3,  'hard',   'Keep warm, do not boil or it will split.'],
    ['Beef Jus',         'sauce',    5, 'L',       240, 'Hot Line', 72, 5,  'hard',   'Reduce slowly. Strain through fine sieve.'],
    ['Caesar Dressing',  'sauce',    2, 'L',        10, 'Cold Line',48, 4,  'easy',   'Use pasteurised eggs for food safety.'],
    ['Mashed Potato',    'side',    10, 'portion',  25, 'Hot Line',  8, 15, 'easy',   'Pass through ricer for smooth texture.'],
    ['Fries (Par-Cooked)','side',   20, 'portion',  30, 'Prep',     48, 30, 'easy',   'Blanch at 130C, then chill. Finish at 180C.'],
    ['Risotto Base',     'base',     8, 'portion',  25, 'Hot Line', 24, 10, 'medium', 'Toast rice in butter first. Add stock gradually.'],
    ['Chocolate Mousse',  'pastry', 12, 'portion',  40, 'Pastry',   48, 12, 'medium', 'Fold gently to keep air. Chill minimum 4hrs.'],
    ['Creme Brulee Base', 'pastry',  8, 'portion',  20, 'Pastry',   48,  8, 'medium', 'Strain through chinois. Bake in water bath.'],
    ['Burger Patty',      'protein', 10,'each',     20, 'Prep',     24, 15, 'easy',   '80/20 beef ratio. 180g each. Season generously.'],
    ['Herb Crumb',        'garnish',  1,'kg',       10, 'Prep',     72,  2, 'easy',   'Fine breadcrumbs, parsley, thyme, garlic.'],
    ['Pickled Onions',    'garnish',  2,'L',        15, 'Cold Line',168, 3, 'easy',   'Quick pickle: vinegar, sugar, peppercorns.'],
  ];

  const kiProducedIds = {};
  for (const [name, cat, yieldQ, yieldU, prepT, stationKey, shelfLife, par, diff, notes] of producedItems) {
    const r = await dbRun(db,
      `INSERT INTO kitchen_items (tenant_id, name, category, item_type, unit, quantity_on_hand, par_level, yield_quantity, yield_unit, prep_time_mins, station_id, shelf_life_hours, difficulty, chef_notes, is_active)
       VALUES (?,'${name}',?,'produced',?,0,?,?,?,?,?,?,?,'${notes}',1)`,
      [T, cat, yieldU, par, yieldQ, yieldU, prepT, ksIds[stationKey] || null, shelfLife, diff]);
    kiProducedIds[name] = r.lastID;

    // Also insert into legacy recipes for backward compat
    await dbRun(db,
      `INSERT INTO recipes (tenant_id, name, category, yield_quantity, yield_unit, prep_time_mins, station_id, shelf_life_hours, difficulty, chef_notes, par_level, par_unit, is_active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
      [T, name, cat, yieldQ, yieldU, prepT, ksIds[stationKey] || null, shelfLife, diff, notes, par, yieldU]);
  }
  summary.producedItems = producedItems.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 10. BILL OF MATERIALS (BOM)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const KI = { ...kiPurchasedIds, ...kiProducedIds }; // lookup by name
  // [parent_name, child_name, qty, unit, waste_factor]
  const bomEntries = [
    ['Pizza Dough', 'Flour (00)', 5, 'kg', 0.05],
    ['Pizza Dough', 'Salt (Sea)', 0.1, 'kg', 0],
    ['Pizza Dough', 'Olive Oil (Extra Virgin)', 0.2, 'L', 0],
    ['Pizza Dough', 'Sugar', 0.05, 'kg', 0],
    ['Pasta Dough', 'Flour (00)', 4, 'kg', 0.05],
    ['Pasta Dough', 'Eggs (Free Range)', 2, 'dozen', 0.1],
    ['Pasta Dough', 'Olive Oil (Extra Virgin)', 0.1, 'L', 0],
    ['Pasta Dough', 'Salt (Sea)', 0.05, 'kg', 0],
    ['Tomato Sauce', 'Tomatoes', 5, 'kg', 0.1],
    ['Tomato Sauce', 'Onions', 1, 'kg', 0.1],
    ['Tomato Sauce', 'Garlic', 0.1, 'kg', 0],
    ['Tomato Sauce', 'Olive Oil (Extra Virgin)', 0.2, 'L', 0],
    ['Tomato Sauce', 'Fresh Basil', 2, 'bunch', 0.15],
    ['Tomato Sauce', 'Salt (Sea)', 0.05, 'kg', 0],
    ['Basil Pesto', 'Fresh Basil', 5, 'bunch', 0.1],
    ['Basil Pesto', 'Parmesan', 0.3, 'kg', 0],
    ['Basil Pesto', 'Garlic', 0.05, 'kg', 0],
    ['Basil Pesto', 'Olive Oil (Extra Virgin)', 0.5, 'L', 0],
    ['Basil Pesto', 'Salt (Sea)', 0.02, 'kg', 0],
    ['Beurre Blanc', 'Butter (Unsalted)', 1, 'kg', 0],
    ['Beurre Blanc', 'Heavy Cream', 0.5, 'L', 0],
    ['Beurre Blanc', 'Lemon', 4, 'each', 0],
    ['Beurre Blanc', 'Salt (Sea)', 0.02, 'kg', 0],
    ['Beef Jus', 'Beef Scotch Fillet', 2, 'kg', 0], // using trim/bones equivalent
    ['Beef Jus', 'Onions', 1, 'kg', 0.1],
    ['Beef Jus', 'Carrots', 0.5, 'kg', 0.1],
    ['Beef Jus', 'Thyme (Fresh)', 2, 'bunch', 0],
    ['Caesar Dressing', 'Eggs (Free Range)', 0.5, 'dozen', 0],
    ['Caesar Dressing', 'Parmesan', 0.2, 'kg', 0],
    ['Caesar Dressing', 'Garlic', 0.05, 'kg', 0],
    ['Caesar Dressing', 'Lemon', 4, 'each', 0],
    ['Caesar Dressing', 'Olive Oil (Extra Virgin)', 0.5, 'L', 0],
    ['Caesar Dressing', 'Dijon Mustard', 0.05, 'kg', 0],
    ['Mashed Potato', 'Potatoes', 5, 'kg', 0.15],
    ['Mashed Potato', 'Butter (Unsalted)', 0.5, 'kg', 0],
    ['Mashed Potato', 'Heavy Cream', 0.3, 'L', 0],
    ['Mashed Potato', 'Salt (Sea)', 0.03, 'kg', 0],
    ['Fries (Par-Cooked)', 'Potatoes', 8, 'kg', 0.2],
    ['Fries (Par-Cooked)', 'Vegetable Oil', 2, 'L', 0],
    ['Fries (Par-Cooked)', 'Salt (Sea)', 0.1, 'kg', 0],
    ['Risotto Base', 'Arborio Rice', 2, 'kg', 0],
    ['Risotto Base', 'Onions', 0.5, 'kg', 0.1],
    ['Risotto Base', 'Butter (Unsalted)', 0.3, 'kg', 0],
    ['Risotto Base', 'Parmesan', 0.3, 'kg', 0],
    ['Chocolate Mousse', 'Chocolate (70%)', 1, 'kg', 0.05],
    ['Chocolate Mousse', 'Heavy Cream', 1.5, 'L', 0],
    ['Chocolate Mousse', 'Eggs (Free Range)', 1, 'dozen', 0.1],
    ['Chocolate Mousse', 'Sugar', 0.2, 'kg', 0],
    ['Chocolate Mousse', 'Butter (Unsalted)', 0.2, 'kg', 0],
    ['Creme Brulee Base', 'Heavy Cream', 1.5, 'L', 0],
    ['Creme Brulee Base', 'Eggs (Free Range)', 1.5, 'dozen', 0],
    ['Creme Brulee Base', 'Sugar', 0.3, 'kg', 0],
    ['Burger Patty', 'Beef Mince', 2, 'kg', 0.05],
    ['Burger Patty', 'Onions', 0.3, 'kg', 0.1],
    ['Burger Patty', 'Salt (Sea)', 0.03, 'kg', 0],
    ['Burger Patty', 'Black Pepper (Whole)', 0.02, 'kg', 0],
    ['Herb Crumb', 'Breadcrumbs (Panko)', 0.8, 'kg', 0],
    ['Herb Crumb', 'Fresh Basil', 1, 'bunch', 0.1],
    ['Herb Crumb', 'Thyme (Fresh)', 1, 'bunch', 0.1],
    ['Herb Crumb', 'Garlic', 0.02, 'kg', 0],
    ['Pickled Onions', 'Onions', 2, 'kg', 0.1],
    ['Pickled Onions', 'Sugar', 0.3, 'kg', 0],
    ['Pickled Onions', 'Balsamic Vinegar', 0.5, 'L', 0],
  ];

  let bomCount = 0;
  for (const [parent, child, qty, unit, waste] of bomEntries) {
    if (KI[parent] && KI[child]) {
      await dbRun(db, `INSERT OR IGNORE INTO kitchen_item_bom (parent_id, child_id, quantity, unit, waste_factor, sort_order) VALUES (?,?,?,?,?,?)`,
        [KI[parent], KI[child], qty, unit, waste, bomCount]);
      bomCount++;
    }
  }
  summary.bomEntries = bomCount;

  // Recalculate costs for all produced items
  try {
    const bomService = require('./bomService');
    await bomService.recalculateAllCosts(db, T);
  } catch (e) { /* bomService may not be available in all contexts */ }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 11. MENU CATEGORIES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const menuCats = [
    ['Starters & Shares', null, 1, null, '#f59e0b'],
    ['Salads', null, 2, null, '#22c55e'],
    ['Pasta', null, 3, null, '#ef4444'],
    ['Mains', null, 4, null, '#3b82f6'],
    ['From the Grill', null, 5, null, '#f97316'],
    ['Burgers & Sandwiches', null, 6, null, '#a855f7'],
    ['Sides', null, 7, null, '#06b6d4'],
    ['Desserts', null, 8, null, '#ec4899'],
    ['Kids Menu', null, 9, null, '#84cc16'],
    ['Beverages', null, 10, null, '#64748b'],
    ['Wine & Beer', null, 11, null, '#7c3aed'],
    ['Coffee & Tea', null, 12, null, '#78716c'],
  ];
  const mcIds = {};
  for (const [name, parent, order, icon, color] of menuCats) {
    const r = await dbRun(db, `INSERT INTO menu_categories (name, parent_id, display_order, icon, color, is_active, tenant_id) VALUES (?,?,?,?,?,1,?)`,
      [name, parent, order, icon, color, T]);
    mcIds[name] = r.lastID;
  }
  summary.menuCategories = menuCats.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 12. MODIFIER GROUPS & MODIFIERS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const modGroups = [
    ['Steak Temperature', 1, 1, 1, 1],  // required, single select
    ['Pasta Type', 1, 0, 1, 1],
    ['Size', 0, 0, 1, 1],
    ['Extras', 0, 0, 0, 5],
    ['Sauce Choice', 0, 0, 1, 2],
    ['Side Upgrade', 0, 0, 1, 1],
    ['Salad Dressing', 0, 0, 1, 1],
  ];
  const mgIds = {};
  for (const [name, order, req, min, max] of modGroups) {
    const r = await dbRun(db, `INSERT INTO modifier_groups (name, display_order, is_required, min_selections, max_selections, tenant_id) VALUES (?,?,?,?,?,?)`,
      [name, order, req, min, max, T]);
    mgIds[name] = r.lastID;
  }

  const modifiers = [
    // Steak Temperature
    ['Rare', 'temperature', 0, mgIds['Steak Temperature'], 1],
    ['Medium Rare', 'temperature', 0, mgIds['Steak Temperature'], 2],
    ['Medium', 'temperature', 0, mgIds['Steak Temperature'], 3],
    ['Medium Well', 'temperature', 0, mgIds['Steak Temperature'], 4],
    ['Well Done', 'temperature', 0, mgIds['Steak Temperature'], 5],
    // Pasta Type
    ['Spaghetti', 'pasta', 0, mgIds['Pasta Type'], 1],
    ['Penne', 'pasta', 0, mgIds['Pasta Type'], 2],
    ['Fresh Fettuccine', 'pasta', 3.00, mgIds['Pasta Type'], 3],
    ['Gluten-Free Penne', 'pasta', 3.50, mgIds['Pasta Type'], 4],
    // Size
    ['Regular', 'size', 0, mgIds['Size'], 1],
    ['Large', 'size', 4.00, mgIds['Size'], 2],
    // Extras
    ['Extra Cheese', 'extra', 2.50, mgIds['Extras'], 1],
    ['Add Bacon', 'extra', 3.50, mgIds['Extras'], 2],
    ['Add Avocado', 'extra', 4.00, mgIds['Extras'], 3],
    ['Add Prawns', 'extra', 6.00, mgIds['Extras'], 4],
    ['Truffle Oil Drizzle', 'extra', 5.00, mgIds['Extras'], 5],
    ['Extra Sauce', 'extra', 1.50, mgIds['Extras'], 6],
    // Sauce Choice
    ['Mushroom Sauce', 'sauce', 0, mgIds['Sauce Choice'], 1],
    ['Pepper Sauce', 'sauce', 0, mgIds['Sauce Choice'], 2],
    ['Garlic Butter', 'sauce', 0, mgIds['Sauce Choice'], 3],
    ['Bearnaise (+$3)', 'sauce', 3.00, mgIds['Sauce Choice'], 4],
    // Side Upgrade
    ['Upgrade to Truffle Fries', 'upgrade', 4.00, mgIds['Side Upgrade'], 1],
    ['Upgrade to Side Salad', 'upgrade', 2.00, mgIds['Side Upgrade'], 2],
    ['Upgrade to Sweet Potato Fries', 'upgrade', 3.00, mgIds['Side Upgrade'], 3],
    // Salad Dressing
    ['Caesar', 'dressing', 0, mgIds['Salad Dressing'], 1],
    ['Balsamic Vinaigrette', 'dressing', 0, mgIds['Salad Dressing'], 2],
    ['French', 'dressing', 0, mgIds['Salad Dressing'], 3],
    ['Ranch', 'dressing', 0, mgIds['Salad Dressing'], 4],
  ];
  for (const [name, type, price, groupId, order] of modifiers) {
    await dbRun(db, `INSERT INTO modifiers (name, type, price_adjustment, group_id, display_order, is_available, tenant_id) VALUES (?,?,?,?,?,1,?)`,
      [name, type, price, groupId, order, T]);
  }
  summary.modifierGroups = modGroups.length;
  summary.modifiers = modifiers.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 13. MENU ITEMS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [name, desc, price, catKey, prepTime, calories, courseType, spiceLevel]
  const menuItems = [
    // Starters & Shares
    ['Garlic Bread', 'House-baked with roasted garlic butter and herbs', 12.00, 'Starters & Shares', 8, 320, 'Starter', 0],
    ['Bruschetta', 'Heirloom tomatoes, basil pesto, balsamic glaze on sourdough', 16.00, 'Starters & Shares', 10, 280, 'Starter', 0],
    ['Crispy Calamari', 'Tender squid, lemon aioli, rocket salad', 18.00, 'Starters & Shares', 12, 380, 'Starter', 1],
    ['Beef Carpaccio', 'Thinly sliced scotch fillet, truffle aioli, parmesan, rocket', 22.00, 'Starters & Shares', 10, 260, 'Starter', 0],
    ['Steamed Mussels', 'NZ green-lipped mussels, white wine, garlic, crusty bread', 19.00, 'Starters & Shares', 12, 340, 'Starter', 1],
    // Salads
    ['Caesar Salad', 'Cos lettuce, bacon, croutons, parmesan, house Caesar dressing', 18.00, 'Salads', 8, 420, 'Starter', 0],
    ['Roasted Beetroot Salad', 'Baby beetroot, goats cheese, walnuts, honey vinaigrette', 19.00, 'Salads', 10, 360, 'Starter', 0],
    // Pasta
    ['Spaghetti Carbonara', 'Free-range egg, guanciale, pecorino, black pepper', 24.00, 'Pasta', 12, 580, 'Main Course', 0],
    ['Penne Arrabbiata', 'San Marzano tomato sauce, chilli, garlic, fresh basil', 21.00, 'Pasta', 10, 440, 'Main Course', 2],
    ['Mushroom Risotto', 'Wild mushrooms, arborio rice, truffle oil, parmesan', 26.00, 'Pasta', 18, 520, 'Main Course', 0],
    ['Prawn Linguine', 'Tiger prawns, cherry tomatoes, chilli, white wine, garlic', 28.00, 'Pasta', 14, 480, 'Main Course', 1],
    // Mains
    ['Pan-Seared Salmon', 'Atlantic salmon, beurre blanc, seasonal vegetables, herb crumb', 34.00, 'Mains', 16, 520, 'Main Course', 0],
    ['Roast Chicken Supreme', 'Free-range chicken, mashed potato, jus, seasonal greens', 29.00, 'Mains', 18, 580, 'Main Course', 0],
    ['Lamb Rack', 'Herb-crusted lamb rack, mashed potato, beef jus, mint gremolata', 42.00, 'Mains', 20, 680, 'Main Course', 0],
    ['Slow-Braised Pork Belly', 'Apple puree, crackling, seasonal vegetables, cider jus', 32.00, 'Mains', 15, 720, 'Main Course', 0],
    // From the Grill
    ['Scotch Fillet 300g', 'Grass-fed scotch fillet, choice of sauce, fries', 45.00, 'From the Grill', 18, 780, 'Main Course', 0],
    ['Ribeye 400g', 'Dry-aged 28 days, bone-in, compound butter, fries', 55.00, 'From the Grill', 20, 920, 'Main Course', 0],
    // Burgers
    ['Classic Burger', 'Wagyu beef patty, lettuce, tomato, pickles, house sauce, fries', 24.00, 'Burgers & Sandwiches', 12, 780, 'Main Course', 0],
    ['Chicken Burger', 'Grilled chicken breast, avocado, bacon, aioli, fries', 22.00, 'Burgers & Sandwiches', 12, 650, 'Main Course', 0],
    // Sides
    ['Fries', 'Hand-cut fries, sea salt', 10.00, 'Sides', 6, 380, null, 0],
    ['Truffle Fries', 'Truffle oil, parmesan, herbs', 14.00, 'Sides', 6, 420, null, 0],
    ['Seasonal Vegetables', 'Pan-roasted market vegetables, herb butter', 12.00, 'Sides', 8, 180, null, 0],
    ['Side Salad', 'Mixed leaves, cherry tomatoes, cucumber, house vinaigrette', 10.00, 'Sides', 5, 120, null, 0],
    // Desserts
    ['Chocolate Fondant', 'Warm chocolate fondant, vanilla bean ice cream', 18.00, 'Desserts', 14, 520, 'Dessert', 0],
    ['Creme Brulee', 'Classic vanilla bean creme brulee', 16.00, 'Desserts', 5, 380, 'Dessert', 0],
    ['Tiramisu', 'Classic Italian tiramisu, espresso, mascarpone', 17.00, 'Desserts', 5, 440, 'Dessert', 0],
    ['Cheese Board', 'Selection of NZ & European cheeses, crackers, fruits, honey', 24.00, 'Desserts', 8, 580, 'Dessert', 0],
    // Kids
    ['Kids Pasta', 'Penne with tomato sauce or butter', 12.00, 'Kids Menu', 8, 320, 'Main Course', 0],
    ['Kids Chicken Tenders', 'Crumbed chicken tenders with fries', 14.00, 'Kids Menu', 10, 420, 'Main Course', 0],
    ['Kids Ice Cream', 'Two scoops of vanilla ice cream, chocolate sauce', 8.00, 'Kids Menu', 3, 280, 'Dessert', 0],
    // Beverages
    ['Coca-Cola', 'Coca-Cola 330ml', 5.00, 'Beverages', 1, 140, null, 0],
    ['Sparkling Water', 'San Pellegrino 750ml', 8.00, 'Beverages', 1, 0, null, 0],
    ['Fresh OJ', 'Freshly squeezed orange juice', 8.00, 'Beverages', 3, 110, null, 0],
    // Wine & Beer
    ['House White (Glass)', 'Marlborough Sauvignon Blanc', 14.00, 'Wine & Beer', 1, 120, null, 0],
    ['House Red (Glass)', 'Central Otago Pinot Noir', 16.00, 'Wine & Beer', 1, 130, null, 0],
    ['House White (Bottle)', 'Marlborough Sauvignon Blanc', 48.00, 'Wine & Beer', 1, 600, null, 0],
    ['House Red (Bottle)', 'Central Otago Pinot Noir', 55.00, 'Wine & Beer', 1, 650, null, 0],
    ['Craft IPA', 'Local craft IPA', 12.00, 'Wine & Beer', 1, 180, null, 0],
    // Coffee & Tea
    ['Flat White', 'Double shot, full milk', 5.50, 'Coffee & Tea', 3, 120, null, 0],
    ['Cappuccino', 'Double shot, foamed milk, cocoa dusting', 5.50, 'Coffee & Tea', 3, 130, null, 0],
    ['Long Black', 'Double shot espresso', 5.00, 'Coffee & Tea', 2, 5, null, 0],
    ['English Breakfast Tea', 'Harney & Sons loose leaf', 5.00, 'Coffee & Tea', 3, 2, null, 0],
  ];

  const miIds = {};
  for (const [name, desc, price, catKey, prepTime, cals, courseType, spice] of menuItems) {
    const courseId = courseType ? (courseIds[courseType] || null) : null;
    const r = await dbRun(db,
      `INSERT INTO menu_items (name, description, price, category, category_id, preparation_time, calories, spice_level, default_course_id, is_available, tenant_id) VALUES (?,?,?,?,?,?,?,?,?,1,?)`,
      [name, desc, price, catKey, mcIds[catKey] || null, prepTime, cals, spice, courseId, T]);
    miIds[name] = r.lastID;
  }
  summary.menuItems = menuItems.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 14. MENU ITEM COMPONENTS (link menu items → kitchen items)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const menuComponents = [
    ['Spaghetti Carbonara', 'Pasta Dough', 1], ['Spaghetti Carbonara', 'Bacon', 0.15],
    ['Spaghetti Carbonara', 'Parmesan', 0.05], ['Spaghetti Carbonara', 'Eggs (Free Range)', 0.25],
    ['Penne Arrabbiata', 'Tomato Sauce', 0.3], ['Penne Arrabbiata', 'Penne (Dried)', 0.15],
    ['Penne Arrabbiata', 'Chilli Flakes', 0.005], ['Penne Arrabbiata', 'Fresh Basil', 0.5],
    ['Mushroom Risotto', 'Risotto Base', 1], ['Mushroom Risotto', 'Mushrooms', 0.15],
    ['Pan-Seared Salmon', 'Salmon Fillet', 0.2], ['Pan-Seared Salmon', 'Beurre Blanc', 0.15],
    ['Pan-Seared Salmon', 'Herb Crumb', 0.03],
    ['Roast Chicken Supreme', 'Chicken Breast', 0.25], ['Roast Chicken Supreme', 'Mashed Potato', 1],
    ['Roast Chicken Supreme', 'Beef Jus', 0.1],
    ['Lamb Rack', 'Lamb Rack', 0.35], ['Lamb Rack', 'Mashed Potato', 1], ['Lamb Rack', 'Beef Jus', 0.1],
    ['Lamb Rack', 'Herb Crumb', 0.02],
    ['Scotch Fillet 300g', 'Beef Scotch Fillet', 0.3], ['Scotch Fillet 300g', 'Fries (Par-Cooked)', 1],
    ['Scotch Fillet 300g', 'Salt (Sea)', 0.005],
    ['Classic Burger', 'Burger Patty', 1], ['Classic Burger', 'Fries (Par-Cooked)', 1],
    ['Classic Burger', 'Lettuce (Mixed)', 0.05], ['Classic Burger', 'Tomatoes', 0.05],
    ['Classic Burger', 'Pickled Onions', 0.03],
    ['Fries', 'Fries (Par-Cooked)', 1], ['Fries', 'Salt (Sea)', 0.003],
    ['Truffle Fries', 'Fries (Par-Cooked)', 1], ['Truffle Fries', 'Olive Oil (Extra Virgin)', 0.02],
    ['Truffle Fries', 'Parmesan', 0.02],
    ['Chocolate Fondant', 'Chocolate Mousse', 1],
    ['Creme Brulee', 'Creme Brulee Base', 1], ['Creme Brulee', 'Sugar', 0.02],
    ['Caesar Salad', 'Caesar Dressing', 0.15], ['Caesar Salad', 'Lettuce (Mixed)', 0.1],
    ['Caesar Salad', 'Bacon', 0.05], ['Caesar Salad', 'Parmesan', 0.03],
    ['Garlic Bread', 'Pizza Dough', 0.5], ['Garlic Bread', 'Butter (Unsalted)', 0.04], ['Garlic Bread', 'Garlic', 0.02],
    ['Flat White', 'Coffee Beans (Espresso)', 0.02], ['Flat White', 'Milk (Full)', 0.15],
    ['Cappuccino', 'Coffee Beans (Espresso)', 0.02], ['Cappuccino', 'Milk (Full)', 0.15],
    ['Long Black', 'Coffee Beans (Espresso)', 0.02],
    ['Coca-Cola', 'Coca-Cola (330ml)', 1],
    ['Sparkling Water', 'Sparkling Water (750ml)', 1],
    ['Fresh OJ', 'Orange Juice (Fresh)', 0.3],
    ['House White (Glass)', 'House White Wine', 0.16],
    ['House Red (Glass)', 'House Red Wine', 0.16],
    ['House White (Bottle)', 'House White Wine', 1],
    ['House Red (Bottle)', 'House Red Wine', 1],
    ['Craft IPA', 'Craft Beer (IPA)', 1],
    ['Bruschetta', 'Tomatoes', 0.1], ['Bruschetta', 'Basil Pesto', 0.05],
    ['Bruschetta', 'Olive Oil (Extra Virgin)', 0.02],
    ['Steamed Mussels', 'Mussels', 0.3], ['Steamed Mussels', 'Garlic', 0.02],
    ['Steamed Mussels', 'House White Wine', 0.1],
    ['Kids Pasta', 'Penne (Dried)', 0.1], ['Kids Pasta', 'Tomato Sauce', 0.15],
    ['Kids Chicken Tenders', 'Chicken Breast', 0.15], ['Kids Chicken Tenders', 'Breadcrumbs (Panko)', 0.05],
    ['Kids Chicken Tenders', 'Fries (Par-Cooked)', 0.5],
    ['Prawn Linguine', 'Pasta Dough', 1], ['Prawn Linguine', 'Prawns (Large)', 0.15],
    ['Prawn Linguine', 'Tomatoes', 0.1], ['Prawn Linguine', 'Chilli Flakes', 0.003],
    ['Slow-Braised Pork Belly', 'Pork Belly', 0.25], ['Slow-Braised Pork Belly', 'Mashed Potato', 1],
    ['Chicken Burger', 'Chicken Breast', 0.2], ['Chicken Burger', 'Avocado', 0.5],
    ['Chicken Burger', 'Bacon', 0.05], ['Chicken Burger', 'Fries (Par-Cooked)', 1],
    ['Ribeye 400g', 'Beef Scotch Fillet', 0.4], ['Ribeye 400g', 'Fries (Par-Cooked)', 1],
    ['Ribeye 400g', 'Butter (Unsalted)', 0.03],
  ];

  let compCount = 0;
  for (const [menuName, kiName, qty] of menuComponents) {
    if (miIds[menuName] && KI[kiName]) {
      await dbRun(db, `INSERT OR IGNORE INTO menu_item_components (menu_item_id, kitchen_item_id, quantity) VALUES (?,?,?)`,
        [miIds[menuName], KI[kiName], qty]);
      compCount++;
    }
  }
  summary.menuItemComponents = compCount;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 15. DISCOUNTS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const discounts = [
    ['Happy Hour 15%', 'HAPPY15', 'percentage', 15, 'order', 25, null, 1],
    ['Lunch Special', 'LUNCH10', 'percentage', 10, 'order', 20, 15, 1],
    ['$5 Off First Order', 'WELCOME5', 'fixed', 5, 'order', 15, null, 1],
    ['Staff 50%', 'STAFF50', 'percentage', 50, 'order', 0, null, 1],
    ['Kids Eat Free (Mon)', 'KIDSFREE', 'percentage', 100, 'item', 0, null, 1],
    ['Senior 10%', 'SENIOR10', 'percentage', 10, 'order', 0, null, 1],
  ];
  for (const [name, code, type, value, applies, minAmt, maxAmt, active] of discounts) {
    await dbRun(db, `INSERT INTO discounts (name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, tenant_id) VALUES (?,?,?,?,?,?,?,?,?)`,
      [name, code, type, value, applies, minAmt, maxAmt, active, T]);
  }
  summary.discounts = discounts.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 16. DELIVERY ZONES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const zones = [
    ['CBD (0-3km)', '1010,1011,1020', 3.00, 0, 15],
    ['Inner Suburbs (3-7km)', '1021,1022,1023,1024,1025', 5.00, 0.50, 20],
    ['Outer Suburbs (7-12km)', '1030,1040,1041,1050', 8.00, 0.75, 30],
    ['Extended (12-20km)', '1060,1070,1080,1090', 12.00, 1.00, 40],
  ];
  for (const [name, postcodes, baseFee, perKm, minOrder] of zones) {
    await dbRun(db, `INSERT INTO delivery_zones (name, postcodes, base_fee, per_km_fee, min_order_amount, is_active, tenant_id) VALUES (?,?,?,?,?,1,?)`,
      [name, postcodes, baseFee, perKm, minOrder, T]);
  }
  summary.deliveryZones = zones.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 17. CUSTOMERS & LOYALTY
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (includeCustomers) {
    const customers = [
      ['Sarah Johnson', '+64 21 555 2001', 'sarah.j@email.co.nz', '45 Queen St, Auckland', 28, 1420.00, 'Gold'],
      ['James Wilson', '+64 21 555 2002', 'james.w@email.co.nz', '12 King Ave, Auckland', 15, 780.50, 'Silver'],
      ['Emma Thompson', '+64 21 555 2003', 'emma.t@email.co.nz', '8 Beach Rd, Auckland', 42, 2150.00, 'Gold'],
      ['Michael Chen', '+64 21 555 2004', 'm.chen@email.co.nz', '77 Albert St, Auckland', 8, 320.00, 'Bronze'],
      ['Olivia Brown', '+64 21 555 2005', 'olivia.b@email.co.nz', '23 Ponsonby Rd, Auckland', 52, 3200.00, 'Platinum'],
      ['Liam Taylor', '+64 21 555 2006', 'liam.t@email.co.nz', '15 Parnell Rise, Auckland', 18, 920.00, 'Silver'],
      ['Sophia Martin', '+64 21 555 2007', 'sophia.m@email.co.nz', null, 5, 180.00, 'Bronze'],
      ['Noah Davis', '+64 21 555 2008', null, null, 3, 95.00, 'Bronze'],
      ['Ava White', '+64 21 555 2009', 'ava.w@email.co.nz', '90 Dominion Rd, Auckland', 35, 1800.00, 'Gold'],
      ['Lucas Harris', '+64 21 555 2010', null, null, 1, 42.00, 'Bronze'],
    ];
    for (const [name, phone, email, addr, orders, spent, tier] of customers) {
      const r = await dbRun(db, `INSERT OR IGNORE INTO customers (name, phone, email, address, total_orders, total_spent, tenant_id) VALUES (?,?,?,?,?,?,?)`,
        [name, phone, email, addr, orders, spent, T]);
      if (r.lastID) {
        const pts = Math.floor(spent);
        await dbRun(db, `INSERT INTO loyalty_points (customer_id, points_balance, tier, total_points_earned, tenant_id) VALUES (?,?,?,?,?)`,
          [r.lastID, Math.floor(pts * 0.3), tier, pts, T]);
      }
    }
    summary.customers = customers.length;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 18. CHECKLIST TEMPLATES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const checklists = [
    {
      name: 'Opening Checklist', type: 'opening', frequency: 'daily',
      items: [
        ['Turn on all equipment (ovens, grills, fryers)', 'Equipment', 1],
        ['Check cold storage temperatures (below 4C)', 'Food Safety', 1],
        ['Check freezer temperatures (below -18C)', 'Food Safety', 1],
        ['Verify all mise en place is prepped', 'Kitchen', 0],
        ['Check fresh produce delivery arrived', 'Inventory', 0],
        ['Set up POS terminals and printers', 'Front of House', 0],
        ['Check reservation list for the day', 'Front of House', 0],
        ['Brief staff on daily specials', 'Management', 0],
        ['Ensure hand sanitiser stations stocked', 'Health & Safety', 1],
        ['Check bathroom supplies', 'Cleaning', 0],
      ]
    },
    {
      name: 'Closing Checklist', type: 'closing', frequency: 'daily',
      items: [
        ['Clean all cooking surfaces and equipment', 'Kitchen', 1],
        ['Wrap and label all prep items with date', 'Food Safety', 1],
        ['Record cold storage temperatures', 'Food Safety', 1],
        ['Turn off all gas and electrical equipment', 'Equipment', 1],
        ['Empty and clean grease traps', 'Cleaning', 0],
        ['Sweep and mop all floors', 'Cleaning', 0],
        ['Take out rubbish and recycling', 'Cleaning', 0],
        ['Cash up registers and record float', 'Finance', 1],
        ['Lock all doors and set alarm', 'Security', 1],
        ['Update stock counts for key items', 'Inventory', 0],
      ]
    },
    {
      name: 'Food Safety Inspection', type: 'custom', frequency: 'weekly',
      items: [
        ['Verify all FIFO labels are current', 'Storage', 1],
        ['Check for expired products and remove', 'Storage', 1],
        ['Calibrate probe thermometers', 'Equipment', 1],
        ['Inspect handwash stations', 'Hygiene', 1],
        ['Check pest control stations', 'Hygiene', 0],
        ['Review allergen information sheets', 'Compliance', 1],
        ['Verify cleaning schedule is followed', 'Cleaning', 0],
        ['Check staff food safety certificates', 'Compliance', 0],
      ]
    },
  ];
  for (const cl of checklists) {
    const r = await dbRun(db,
      `INSERT INTO checklist_templates (tenant_id, name, type, frequency, is_active) VALUES (?,?,?,?,1)`,
      [T, cl.name, cl.type, cl.frequency]);
    for (let i = 0; i < cl.items.length; i++) {
      const [label, cat, critical] = cl.items[i];
      await dbRun(db,
        `INSERT INTO checklist_template_items (template_id, label, category, is_critical, sort_order) VALUES (?,?,?,?,?)`,
        [r.lastID, label, cat, critical, i]);
    }
  }
  summary.checklistTemplates = checklists.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 19. SCHEDULES & AVAILABILITY
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Set availability for all seeded users
  const allUserIds = Object.values(userIds);
  for (const uid of allUserIds) {
    // Typical schedule: Mon-Fri available, weekends vary
    for (let day = 1; day <= 5; day++) {
      await dbRun(db, `INSERT INTO availability (user_id, day_of_week, available_from, available_to, is_available, tenant_id) VALUES (?,?,?,?,1,?)`,
        [uid, day, '08:00', '22:00', T]);
    }
    // Weekend: 50% chance of available
    for (const day of [0, 6]) {
      const avail = Math.random() > 0.5 ? 1 : 0;
      await dbRun(db, `INSERT INTO availability (user_id, day_of_week, available_from, available_to, is_available, tenant_id) VALUES (?,?,?,?,?,?)`,
        [uid, day, '09:00', '23:00', avail, T]);
    }
  }

  // Create schedules for next 7 days
  const today = new Date();
  for (let d = 0; d < 7; d++) {
    const date = new Date(today); date.setDate(today.getDate() + d);
    const dateStr = date.toISOString().slice(0, 10);
    const dow = date.getDay();
    if (dow === 0) continue; // closed Sunday

    // Schedule some staff each day
    const dayUsers = allUserIds.slice(0, Math.min(5 + (dow === 5 || dow === 6 ? 3 : 0), allUserIds.length));
    for (const uid of dayUsers) {
      const isKitchen = Math.random() > 0.5;
      await dbRun(db, `INSERT INTO schedules (user_id, shift_date, start_time, end_time, break_minutes, role, status, tenant_id) VALUES (?,?,?,?,?,?,?,?)`,
        [uid, dateStr, isKitchen ? '07:00' : '10:00', isKitchen ? '15:00' : '22:00', 30, isKitchen ? 'kitchen' : 'cashier', 'scheduled', T]);
    }
  }
  summary.schedules = '7 days';

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 20. GIFT CARDS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const giftCards = [
    ['GC-2024-0001', 50, 50, 'Demo Customer A'],
    ['GC-2024-0002', 100, 75.50, 'Demo Customer B'],
    ['GC-2024-0003', 25, 25, 'Demo Customer C'],
    ['GC-2024-0004', 200, 0, 'Demo Customer D'],
    ['GC-2024-0005', 50, 12.30, 'Demo Customer E'],
  ];
  for (const [num, initial, balance, issuedTo] of giftCards) {
    await dbRun(db, `INSERT OR IGNORE INTO gift_cards (card_number, initial_amount, balance, issued_to, is_active, tenant_id) VALUES (?,?,?,?,1,?)`,
      [num, initial, balance, issuedTo, T]);
  }
  summary.giftCards = giftCards.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 21. DAILY SPECIALS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const specials = [
    [miIds['Spaghetti Carbonara'], 19.00, '11:00', '15:00', null],    // Lunch special every day
    [miIds['Scotch Fillet 300g'], 38.00, '17:00', '19:00', 2],       // Tuesday steak night
    [miIds['House White (Glass)'], 10.00, '17:00', '19:00', null],   // Happy hour
    [miIds['House Red (Glass)'], 12.00, '17:00', '19:00', null],     // Happy hour
    [miIds['Craft IPA'], 8.00, '17:00', '19:00', 4],                 // Thursday beer night
  ];
  for (const [miId, price, start, end, dow] of specials) {
    if (miId) {
      await dbRun(db, `INSERT INTO daily_specials (menu_item_id, special_price, start_time, end_time, day_of_week, is_active, tenant_id) VALUES (?,?,?,?,?,1,?)`,
        [miId, price, start, end, dow, T]);
    }
  }
  summary.dailySpecials = specials.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 22. MENU ITEM RECOMMENDATIONS (upsells/pairings)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const recommendations = [
    ['Scotch Fillet 300g', 'Truffle Fries', 'frequently_ordered', 1],
    ['Scotch Fillet 300g', 'House Red (Glass)', 'pairing', 2],
    ['Lamb Rack', 'House Red (Glass)', 'pairing', 1],
    ['Pan-Seared Salmon', 'House White (Glass)', 'pairing', 1],
    ['Pan-Seared Salmon', 'Side Salad', 'frequently_ordered', 2],
    ['Classic Burger', 'Craft IPA', 'pairing', 1],
    ['Classic Burger', 'Truffle Fries', 'frequently_ordered', 2],
    ['Spaghetti Carbonara', 'Garlic Bread', 'frequently_ordered', 1],
    ['Chocolate Fondant', 'Flat White', 'pairing', 1],
    ['Caesar Salad', 'Garlic Bread', 'frequently_ordered', 1],
  ];
  for (const [item, rec, type, priority] of recommendations) {
    if (miIds[item] && miIds[rec]) {
      await dbRun(db, `INSERT INTO menu_item_recommendations (menu_item_id, recommended_item_id, recommendation_type, priority, tenant_id) VALUES (?,?,?,?,?)`,
        [miIds[item], miIds[rec], type, priority, T]);
    }
  }
  summary.recommendations = recommendations.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 23. TERMINALS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const terminals = [
    ['TERM-001', 'Main Counter', 'browser', 'Front Counter'],
    ['TERM-002', 'Bar POS', 'browser', 'Bar Area'],
    ['TERM-003', 'Patio iPad', 'ipad', 'Outdoor Patio'],
    ['TERM-004', 'Kitchen KDS', 'browser', 'Kitchen'],
  ];
  for (const [code, name, type, location] of terminals) {
    await dbRun(db, `INSERT OR IGNORE INTO terminals (tenant_id, terminal_code, terminal_name, device_type, location, is_active) VALUES (?,?,?,?,?,1)`,
      [T, code, name, type, location]);
  }
  summary.terminals = terminals.length;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 24. SAMPLE ORDERS (if opted in)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (includeOrders) {
    const sampleOrders = [
      { items: [['Scotch Fillet 300g', 1], ['Truffle Fries', 1], ['House Red (Glass)', 2]], type: 'dine_in', status: 'completed' },
      { items: [['Classic Burger', 2], ['Fries', 2], ['Coca-Cola', 2]], type: 'takeaway', status: 'completed' },
      { items: [['Caesar Salad', 1], ['Pan-Seared Salmon', 1], ['House White (Glass)', 1], ['Creme Brulee', 1]], type: 'dine_in', status: 'completed' },
      { items: [['Mushroom Risotto', 1], ['Garlic Bread', 1]], type: 'delivery', status: 'completed' },
      { items: [['Kids Pasta', 1], ['Kids Chicken Tenders', 1], ['Kids Ice Cream', 2], ['Flat White', 2]], type: 'dine_in', status: 'completed' },
      { items: [['Lamb Rack', 2], ['Seasonal Vegetables', 2], ['House Red (Bottle)', 1], ['Chocolate Fondant', 2]], type: 'dine_in', status: 'completed' },
      { items: [['Bruschetta', 1], ['Prawn Linguine', 1]], type: 'dine_in', status: 'pending' },
      { items: [['Chicken Burger', 1], ['Side Salad', 1], ['Sparkling Water', 1]], type: 'takeaway', status: 'pending' },
    ];

    let orderNum = 1001;
    for (const order of sampleOrders) {
      let total = 0;
      const orderItems = [];
      for (const [name, qty] of order.items) {
        const mi = menuItems.find(m => m[0] === name);
        if (mi) {
          total += mi[2] * qty;
          orderItems.push({ menu_item_id: miIds[name], qty, price: mi[2] });
        }
      }
      const tax = total * 0.15;
      const r = await dbRun(db,
        `INSERT INTO orders (order_number, total_amount, subtotal, tax_amount, status, order_type, tax_inclusive, tenant_id) VALUES (?,?,?,?,?,?,1,?)`,
        [`ORD-${orderNum++}`, total, total - tax, tax, order.status, order.type, T]);
      for (const oi of orderItems) {
        await dbRun(db, `INSERT INTO order_items (order_id, menu_item_id, quantity, price, tenant_id) VALUES (?,?,?,?,?)`,
          [r.lastID, oi.menu_item_id, oi.qty, oi.price, T]);
      }
      if (order.status === 'completed') {
        await dbRun(db, `INSERT INTO payments (order_id, payment_method, amount, status, tenant_id) VALUES (?,?,?,'completed',?)`,
          [r.lastID, Math.random() > 0.5 ? 'card' : 'cash', total, T]);
      }
    }
    summary.orders = sampleOrders.length;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 25. UPDATE ONBOARDING STATUS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  await dbRun(db,
    `UPDATE tenants SET onboarding_checklist = ? WHERE id = ?`,
    [JSON.stringify({ seed_data_imported: true, imported_at: new Date().toISOString() }), T]);

  return summary;
}

module.exports = { importSeedData };
