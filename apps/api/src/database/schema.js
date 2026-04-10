/**
 * Complete database schema for TKawa POS system.
 * Extracted from the monolithic index.js — creates all tables,
 * runs ALTER TABLE migrations, and seeds default data.
 */

const bcrypt = require('bcryptjs');

module.exports = function initializeSchema(db) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // ==================== CORE TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS menu_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        price REAL NOT NULL,
        category TEXT,
        image_url TEXT,
        is_available BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS modifiers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        price_adjustment REAL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_item_modifiers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        modifier_id INTEGER NOT NULL,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (modifier_id) REFERENCES modifiers(id) ON DELETE CASCADE,
        UNIQUE(menu_item_id, modifier_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_bundles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        price REAL NOT NULL,
        image_url TEXT,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_bundle_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bundle_id INTEGER NOT NULL,
        menu_item_id INTEGER NOT NULL,
        quantity INTEGER DEFAULT 1,
        FOREIGN KEY (bundle_id) REFERENCES menu_bundles(id) ON DELETE CASCADE,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_item_recommendations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        recommended_item_id INTEGER NOT NULL,
        recommendation_type TEXT DEFAULT 'frequently_ordered',
        priority INTEGER DEFAULT 0,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (recommended_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS daily_specials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        special_price REAL,
        start_time TIME,
        end_time TIME,
        day_of_week INTEGER,
        is_active BOOLEAN DEFAULT 1,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS group_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_code TEXT NOT NULL UNIQUE,
        session_code TEXT UNIQUE,
        table_id INTEGER,
        host_name TEXT,
        status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        closed_at DATETIME,
        FOREIGN KEY (table_id) REFERENCES restaurant_tables(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS stock_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS stock_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stock_id INTEGER NOT NULL,
        batch_number TEXT,
        quantity REAL NOT NULL,
        expiry_date DATE,
        cost_per_unit REAL,
        received_date DATE DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (stock_id) REFERENCES stock(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS stock (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        unit TEXT DEFAULT 'pieces',
        quantity REAL NOT NULL DEFAULT 0,
        min_threshold REAL DEFAULT 10,
        cost_per_unit REAL DEFAULT 0,
        supplier TEXT,
        category TEXT,
        expiry_date DATE,
        track_expiry BOOLEAN DEFAULT 0,
        expiry_alert_days INTEGER DEFAULT 7,
        last_restocked DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Stock column migrations
      db.run(`ALTER TABLE stock ADD COLUMN expiry_date DATE`, (err) => {});
      db.run(`ALTER TABLE stock ADD COLUMN track_expiry BOOLEAN DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE stock ADD COLUMN expiry_alert_days INTEGER DEFAULT 7`, (err) => {});
      db.run(`ALTER TABLE stock ADD COLUMN category TEXT`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS menu_item_ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        stock_id INTEGER NOT NULL,
        quantity_required REAL NOT NULL DEFAULT 1,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (stock_id) REFERENCES stock(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT UNIQUE NOT NULL,
        total_amount REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        customer_name TEXT,
        customer_phone TEXT,
        customer_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id)
      )`);

      db.run(`ALTER TABLE orders ADD COLUMN customer_id INTEGER`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        menu_item_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        price REAL NOT NULL,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS order_item_modifiers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_item_id INTEGER NOT NULL,
        modifier_id INTEGER NOT NULL,
        FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
        FOREIGN KEY (modifier_id) REFERENCES modifiers(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS stock_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stock_id INTEGER NOT NULL,
        quantity_change REAL NOT NULL,
        quantity_before REAL,
        quantity_after REAL,
        transaction_type TEXT NOT NULL,
        reason_code TEXT,
        reference_id INTEGER,
        user_id INTEGER,
        cost_at_transaction REAL,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (stock_id) REFERENCES stock(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      // Stock transactions column migrations
      db.run(`ALTER TABLE stock_transactions ADD COLUMN quantity_before REAL`, (err) => {});
      db.run(`ALTER TABLE stock_transactions ADD COLUMN quantity_after REAL`, (err) => {});
      db.run(`ALTER TABLE stock_transactions ADD COLUMN user_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE stock_transactions ADD COLUMN cost_at_transaction REAL`, (err) => {});
      db.run(`ALTER TABLE stock_transactions ADD COLUMN reason_code TEXT`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        amount REAL NOT NULL,
        status TEXT DEFAULT 'completed',
        transaction_id TEXT,
        change_amount REAL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'cashier',
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login DATETIME
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS user_activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        action TEXT,
        details TEXT,
        ip_address TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT UNIQUE,
        email TEXT,
        address TEXT,
        total_orders INTEGER DEFAULT 0,
        total_spent REAL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS loyalty_points (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER UNIQUE NOT NULL,
        points_balance INTEGER DEFAULT 0,
        tier TEXT DEFAULT 'Bronze',
        total_points_earned INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS loyalty_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        points_change INTEGER NOT NULL,
        transaction_type TEXT NOT NULL,
        order_id INTEGER,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS suppliers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        contact_person TEXT,
        email TEXT,
        phone TEXT,
        address TEXT,
        notes TEXT,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`ALTER TABLE stock ADD COLUMN supplier_id INTEGER`, (err) => {});

      // ── Supplier ordering profile (delivery schedules, cutoff times, email templates) ──
      const supplierAlters = [
        `ALTER TABLE suppliers ADD COLUMN delivery_days TEXT`,
        `ALTER TABLE suppliers ADD COLUMN cutoff_time TEXT`,
        `ALTER TABLE suppliers ADD COLUMN lead_time_days INTEGER DEFAULT 1`,
        `ALTER TABLE suppliers ADD COLUMN min_order_amount REAL DEFAULT 0`,
        `ALTER TABLE suppliers ADD COLUMN preferred_order_method TEXT DEFAULT 'email'`,
        `ALTER TABLE suppliers ADD COLUMN order_email TEXT`,
        `ALTER TABLE suppliers ADD COLUMN payment_terms TEXT DEFAULT 'account'`,
        `ALTER TABLE suppliers ADD COLUMN account_number TEXT`,
        `ALTER TABLE suppliers ADD COLUMN email_template TEXT`,
        `ALTER TABLE suppliers ADD COLUMN auto_send INTEGER DEFAULT 0`,
        `ALTER TABLE suppliers ADD COLUMN holiday_calendar TEXT DEFAULT 'use_occasions'`,
        `ALTER TABLE suppliers ADD COLUMN notes_for_orders TEXT`,
      ];
      supplierAlters.forEach(sql => db.run(sql, () => {}));

      // (PO enhancement ALTERs moved after PO tables are created — see below purchase_order_items)

      // ==================== MENU MANAGEMENT ENHANCEMENT TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS menu_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        parent_id INTEGER,
        display_order INTEGER DEFAULT 0,
        icon TEXT,
        color TEXT,
        is_active BOOLEAN DEFAULT 1,
        available_from TEXT,
        available_until TEXT,
        available_days TEXT,
        print_station_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (parent_id) REFERENCES menu_categories(id) ON DELETE SET NULL
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS dietary_tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL DEFAULT 'dietary',
        icon TEXT,
        color TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_item_tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        tag_id INTEGER NOT NULL,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES dietary_tags(id) ON DELETE CASCADE,
        UNIQUE(menu_item_id, tag_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS modifier_groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        display_order INTEGER DEFAULT 0,
        is_required BOOLEAN DEFAULT 0,
        min_selections INTEGER DEFAULT 0,
        max_selections INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_item_modifier_groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        modifier_group_id INTEGER NOT NULL,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (modifier_group_id) REFERENCES modifier_groups(id) ON DELETE CASCADE,
        UNIQUE(menu_item_id, modifier_group_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS combo_meals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        price REAL NOT NULL,
        discount_type TEXT DEFAULT 'fixed',
        discount_value REAL DEFAULT 0,
        is_active BOOLEAN DEFAULT 1,
        category_id INTEGER,
        image_url TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (category_id) REFERENCES menu_categories(id) ON DELETE SET NULL
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS combo_meal_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        combo_id INTEGER NOT NULL,
        menu_item_id INTEGER NOT NULL,
        is_required BOOLEAN DEFAULT 1,
        group_name TEXT,
        FOREIGN KEY (combo_id) REFERENCES combo_meals(id) ON DELETE CASCADE,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        display_order INTEGER DEFAULT 0,
        default_fire_delay_minutes INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS order_courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        course_id INTEGER NOT NULL,
        status TEXT DEFAULT 'waiting',
        fired_at DATETIME,
        ready_at DATETIME,
        served_at DATETIME,
        auto_fire_delay_minutes INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (course_id) REFERENCES courses(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS print_stations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        station_type TEXT DEFAULT 'kitchen',
        printer_type TEXT DEFAULT 'screen',
        printer_ip TEXT,
        printer_port INTEGER DEFAULT 9100,
        is_active BOOLEAN DEFAULT 1,
        print_header TEXT,
        display_order INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS print_station_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        station_id INTEGER NOT NULL,
        category_id INTEGER NOT NULL,
        FOREIGN KEY (station_id) REFERENCES print_stations(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES menu_categories(id) ON DELETE CASCADE,
        UNIQUE(station_id, category_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS print_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        station_id INTEGER NOT NULL,
        course_id INTEGER,
        status TEXT DEFAULT 'pending',
        docket_content TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        printed_at DATETIME,
        retry_count INTEGER DEFAULT 0,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (station_id) REFERENCES print_stations(id),
        FOREIGN KEY (course_id) REFERENCES courses(id)
      )`);

      // ==================== TABLE MANAGEMENT TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS restaurant_areas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        display_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS restaurant_tables (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        area_id INTEGER,
        table_number TEXT NOT NULL,
        capacity INTEGER DEFAULT 4,
        shape TEXT DEFAULT 'square',
        pos_x REAL DEFAULT 0,
        pos_y REAL DEFAULT 0,
        width REAL DEFAULT 80,
        height REAL DEFAULT 80,
        status TEXT DEFAULT 'available',
        current_order_id INTEGER,
        current_covers INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (area_id) REFERENCES restaurant_areas(id) ON DELETE SET NULL,
        FOREIGN KEY (current_order_id) REFERENCES orders(id) ON DELETE SET NULL
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS reservations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_id INTEGER,
        customer_id INTEGER,
        customer_name TEXT NOT NULL,
        customer_phone TEXT,
        party_size INTEGER DEFAULT 2,
        reservation_date TEXT NOT NULL,
        reservation_time TEXT NOT NULL,
        duration_minutes INTEGER DEFAULT 90,
        status TEXT DEFAULT 'confirmed',
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (table_id) REFERENCES restaurant_tables(id) ON DELETE SET NULL,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS table_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_id INTEGER NOT NULL,
        order_id INTEGER,
        covers INTEGER DEFAULT 0,
        opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        closed_at DATETIME,
        FOREIGN KEY (table_id) REFERENCES restaurant_tables(id),
        FOREIGN KEY (order_id) REFERENCES orders(id)
      )`);

      // Orders table management migrations
      db.run(`ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'takeaway'`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN table_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN covers INTEGER`, (err) => {});

      // ==================== MENU ITEMS COLUMN MIGRATIONS ====================

      db.run(`ALTER TABLE menu_items ADD COLUMN category_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN preparation_time INTEGER`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN calories INTEGER`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN tax_rate REAL DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN display_order INTEGER DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN is_featured BOOLEAN DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN is_seasonal BOOLEAN DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN course_type TEXT`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN default_course_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN spice_level INTEGER DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN serving_size TEXT`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN print_station_id INTEGER`, (err) => {});

      // Modifiers column migrations
      db.run(`ALTER TABLE modifiers ADD COLUMN group_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE modifiers ADD COLUMN display_order INTEGER DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE modifiers ADD COLUMN is_available BOOLEAN DEFAULT 1`, (err) => {});
      db.run(`ALTER TABLE modifiers ADD COLUMN max_quantity INTEGER DEFAULT 1`, (err) => {});

      // Order items course fields
      db.run(`ALTER TABLE order_items ADD COLUMN course_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN order_course_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN special_instructions TEXT`, (err) => {});

      // ==================== DINE-IN WORKFLOW MIGRATIONS ====================

      db.run(`ALTER TABLE order_items ADD COLUMN voided_at DATETIME`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN voided_by INTEGER`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN void_reason TEXT`, (err) => {});

      db.run(`ALTER TABLE orders ADD COLUMN cancelled_at DATETIME`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN cancelled_by INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN cancel_reason TEXT`, (err) => {});

      db.run(`ALTER TABLE table_sessions ADD COLUMN seated_at DATETIME`, (err) => {});

      db.run(`ALTER TABLE order_courses ADD COLUMN call_type TEXT`, (err) => {});

      // ==================== CUSTOMER AUTHENTICATION MIGRATIONS ====================

      db.run(`ALTER TABLE orders ADD COLUMN customer_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE deliveries ADD COLUMN zone_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN scheduled_time DATETIME`, (err) => {});
      db.run(`ALTER TABLE customers ADD COLUMN password_hash TEXT`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS customer_saved_addresses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        label TEXT NOT NULL,
        address TEXT NOT NULL,
        city TEXT,
        postcode TEXT,
        is_default BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
      )`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS customer_favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        menu_item_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        UNIQUE(customer_id, menu_item_id)
      )`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS delivery_zones (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        postcodes TEXT NOT NULL,
        base_fee REAL DEFAULT 0,
        per_km_fee REAL DEFAULT 0,
        min_order_amount REAL DEFAULT 0,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => {});

      // ==================== TAX & FINANCIAL COLUMNS ====================

      db.run(`ALTER TABLE orders ADD COLUMN subtotal REAL`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN tax_amount REAL`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN discount_amount REAL`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN service_charge REAL`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN tip_amount REAL`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN tax_inclusive BOOLEAN DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN discount_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN discount_reason TEXT`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN waiter_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN server_name TEXT`, (err) => {});

      db.run(`ALTER TABLE users ADD COLUMN employee_id TEXT`, (err) => {});
      db.run(`ALTER TABLE users ADD COLUMN hire_date DATETIME`, (err) => {});
      db.run(`ALTER TABLE users ADD COLUMN position TEXT`, (err) => {});

      db.run(`ALTER TABLE menu_items ADD COLUMN is_86d BOOLEAN DEFAULT 0`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN "86d_at" DATETIME`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN "86d_by" INTEGER`, (err) => {});

      db.run(`ALTER TABLE order_items ADD COLUMN tax_rate REAL`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN tax_amount REAL`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN discount_amount REAL`, (err) => {});
      db.run(`ALTER TABLE order_items ADD COLUMN discount_reason TEXT`, (err) => {});

      // ==================== DISCOUNTS TABLE ====================

      db.run(`CREATE TABLE IF NOT EXISTS discounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        code TEXT UNIQUE,
        type TEXT NOT NULL,
        value REAL NOT NULL,
        applies_to TEXT DEFAULT 'order',
        min_order_amount REAL DEFAULT 0,
        max_discount_amount REAL,
        is_active BOOLEAN DEFAULT 1,
        start_date DATETIME,
        end_date DATETIME,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id)
      )`);

      // ==================== REFUNDS TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS refunds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        refund_type TEXT NOT NULL,
        amount REAL NOT NULL,
        reason TEXT NOT NULL,
        payment_method TEXT,
        processed_by INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (processed_by) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS refund_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        refund_id INTEGER NOT NULL,
        order_item_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        amount REAL NOT NULL,
        FOREIGN KEY (refund_id) REFERENCES refunds(id),
        FOREIGN KEY (order_item_id) REFERENCES order_items(id)
      )`);

      // ==================== SHIFTS TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS shifts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        closed_at DATETIME,
        opening_float REAL NOT NULL DEFAULT 0,
        closing_cash REAL,
        expected_cash REAL,
        cash_difference REAL,
        status TEXT DEFAULT 'open',
        notes TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS cash_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shift_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        reason TEXT,
        user_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (shift_id) REFERENCES shifts(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      // ==================== ORDER SPLITS TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS order_splits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        split_number INTEGER NOT NULL,
        seat_number INTEGER,
        subtotal REAL NOT NULL,
        tax_amount REAL,
        discount_amount REAL,
        service_charge REAL,
        tip_amount REAL,
        total_amount REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        FOREIGN KEY (order_id) REFERENCES orders(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS order_split_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        split_id INTEGER NOT NULL,
        order_item_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        FOREIGN KEY (split_id) REFERENCES order_splits(id),
        FOREIGN KEY (order_item_id) REFERENCES order_items(id)
      )`);

      // ==================== TABLE TRANSFERS TABLE ====================

      db.run(`ALTER TABLE orders ADD COLUMN transferred_from_table_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN merged_with_order_id INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN feedback_rating INTEGER`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN feedback_comment TEXT`, (err) => {});
      db.run(`ALTER TABLE orders ADD COLUMN estimated_time TEXT`, (err) => {});
      db.run(`ALTER TABLE menu_items ADD COLUMN allergens TEXT`, (err) => {});

      db.run(`CREATE TABLE IF NOT EXISTS group_order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_order_id INTEGER NOT NULL,
        participant_name TEXT NOT NULL,
        menu_item_id INTEGER NOT NULL,
        quantity INTEGER DEFAULT 1,
        price REAL NOT NULL,
        modifiers TEXT,
        special_instructions TEXT,
        tenant_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (group_order_id) REFERENCES group_orders(id) ON DELETE CASCADE,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS table_transfers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        from_table_id INTEGER,
        to_table_id INTEGER NOT NULL,
        transferred_by INTEGER NOT NULL,
        reason TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (from_table_id) REFERENCES restaurant_tables(id),
        FOREIGN KEY (to_table_id) REFERENCES restaurant_tables(id),
        FOREIGN KEY (transferred_by) REFERENCES users(id)
      )`);

      // ==================== DELIVERY TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL UNIQUE,
        delivery_address TEXT NOT NULL,
        delivery_fee REAL DEFAULT 0,
        estimated_time INTEGER,
        driver_id INTEGER,
        driver_name TEXT,
        status TEXT DEFAULT 'pending',
        assigned_at DATETIME,
        picked_up_at DATETIME,
        delivered_at DATETIME,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (driver_id) REFERENCES users(id)
      )`);

      db.run(`ALTER TABLE deliveries ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP`, () => {});

      // ==================== GIFT CARDS TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS gift_cards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        card_number TEXT UNIQUE NOT NULL,
        initial_amount REAL NOT NULL,
        balance REAL NOT NULL,
        issued_to TEXT,
        issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME,
        is_active BOOLEAN DEFAULT 1
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS gift_card_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        gift_card_id INTEGER NOT NULL,
        transaction_type TEXT NOT NULL,
        amount REAL NOT NULL,
        order_id INTEGER,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (gift_card_id) REFERENCES gift_cards(id),
        FOREIGN KEY (order_id) REFERENCES orders(id)
      )`);

      // ==================== WAITLIST TABLE ====================

      db.run(`CREATE TABLE IF NOT EXISTS waitlist (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_name TEXT NOT NULL,
        customer_phone TEXT,
        party_size INTEGER NOT NULL,
        estimated_wait INTEGER,
        status TEXT DEFAULT 'waiting',
        added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        seated_at DATETIME,
        notes TEXT
      )`);

      // ==================== HELD ORDERS TABLE ====================

      db.run(`CREATE TABLE IF NOT EXISTS held_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        items TEXT NOT NULL,
        customer_info TEXT,
        order_type TEXT,
        table_id INTEGER,
        covers INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (table_id) REFERENCES restaurant_tables(id)
      )`);

      // ==================== INVOICES (OCR / supplier invoice storage) ====================
      db.run(`CREATE TABLE IF NOT EXISTS invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER,
        filename TEXT NOT NULL,
        original_name TEXT,
        file_path TEXT,
        ocr_text TEXT,
        ocr_confidence REAL,
        processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        status TEXT DEFAULT 'pending',
        supplier_id INTEGER,
        total_amount REAL,
        invoice_date TEXT,
        is_duplicate BOOLEAN DEFAULT 0,
        duplicate_of INTEGER,
        validation_status TEXT DEFAULT 'pending',
        validation_errors TEXT,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
        FOREIGN KEY (duplicate_of) REFERENCES invoices(id)
      )`);

      // ==================== ACCESS CONTROL TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        module TEXT NOT NULL,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        is_system BOOLEAN DEFAULT 0,
        tenant_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS role_permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role_id INTEGER NOT NULL,
        permission_id INTEGER NOT NULL,
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
        FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE,
        UNIQUE(role_id, permission_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS user_permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        permission_id INTEGER NOT NULL,
        grant_type TEXT NOT NULL DEFAULT 'grant',
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE,
        UNIQUE(user_id, permission_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS restaurant_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL UNIQUE,
        value TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // ==================== SAAS MULTI-TENANCY TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS tenants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        plan TEXT DEFAULT 'basic',
        subscription_status TEXT DEFAULT 'trial',
        trial_ends_at DATETIME,
        subscription_ends_at DATETIME,
        custom_domain TEXT,
        branding_json TEXT,
        settings_json TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        plan TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        current_period_start DATETIME,
        current_period_end DATETIME,
        stripe_subscription_id TEXT,
        stripe_customer_id TEXT,
        amount REAL,
        currency TEXT DEFAULT 'USD',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS tenant_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        role TEXT,
        is_owner BOOLEAN DEFAULT 0,
        invited_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
        UNIQUE(tenant_id, user_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS tenant_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        metric TEXT NOT NULL,
        period TEXT NOT NULL,
        value INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
        UNIQUE(tenant_id, metric, period)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS tenant_databases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL UNIQUE,
        database_path TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
      )`);

      // ==================== TERMINAL MANAGEMENT TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS terminals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        terminal_code TEXT UNIQUE NOT NULL,
        terminal_name TEXT NOT NULL,
        device_id TEXT UNIQUE,
        device_type TEXT DEFAULT 'browser',
        location TEXT,
        is_active BOOLEAN DEFAULT 1,
        last_seen_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS terminal_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        terminal_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        shift_id INTEGER,
        logged_in_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        logged_out_at DATETIME,
        ip_address TEXT,
        user_agent TEXT,
        FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS order_locks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        terminal_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        locked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE(order_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS terminal_activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        terminal_id INTEGER NOT NULL,
        user_id INTEGER,
        action TEXT NOT NULL,
        resource_type TEXT,
        resource_id INTEGER,
        details_json TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )`);

      // ==================== SUPER ADMIN TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS support_tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        user_id INTEGER,
        title TEXT NOT NULL,
        description TEXT,
        category TEXT,
        priority TEXT DEFAULT 'medium',
        status TEXT DEFAULT 'open',
        assigned_to INTEGER,
        resolution_notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS system_health_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER,
        metric_type TEXT NOT NULL,
        metric_value REAL NOT NULL,
        threshold_warning REAL,
        threshold_critical REAL,
        status TEXT,
        recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS tenant_feature_overrides (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        feature_key TEXT NOT NULL,
        enabled BOOLEAN DEFAULT 1,
        reason TEXT,
        expires_at DATETIME,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
        UNIQUE(tenant_id, feature_key)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS system_alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER,
        alert_type TEXT NOT NULL,
        severity TEXT DEFAULT 'warning',
        title TEXT NOT NULL,
        message TEXT,
        resolved BOOLEAN DEFAULT 0,
        resolved_at DATETIME,
        resolved_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
        FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS super_admin_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_user_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT,
        resource_id INTEGER,
        details_json TEXT,
        ip_address TEXT,
        user_agent TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (admin_user_id) REFERENCES super_admins(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS super_admins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT,
        is_active BOOLEAN DEFAULT 1,
        last_login_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // ==================== SUPER ADMIN ENHANCEMENTS (merged from migration 002) ====================
      const tenantEnhancementAlters = [
        `ALTER TABLE tenants ADD COLUMN onboarding_status TEXT DEFAULT 'pending_setup'`,
        `ALTER TABLE tenants ADD COLUMN onboarding_checklist TEXT DEFAULT '{}'`,
        `ALTER TABLE tenants ADD COLUMN deleted_at DATETIME`,
        `ALTER TABLE tenants ADD COLUMN cancelled_at DATETIME`,
        `ALTER TABLE tenants ADD COLUMN cancel_reason TEXT`,
        `ALTER TABLE tenants ADD COLUMN business_type TEXT DEFAULT 'restaurant'`,
        `ALTER TABLE tenants ADD COLUMN phone TEXT`,
        `ALTER TABLE tenants ADD COLUMN address TEXT`,
        `ALTER TABLE tenants ADD COLUMN contact_email TEXT`,
      ];
      tenantEnhancementAlters.forEach((sql) => {
        db.run(sql, (err) => {
          if (err && !err.message.includes('duplicate column')) {
            console.warn('Tenant schema alter:', err.message);
          }
        });
      });

      db.run(`CREATE TABLE IF NOT EXISTS tenant_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        admin_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        is_pinned INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        target_type TEXT DEFAULT 'all',
        target_filter TEXT,
        scheduled_at DATETIME,
        published_at DATETIME,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Legacy UI stored plan_*; tenant API matches tenants.plan (basic/pro/enterprise)
      db.run(`UPDATE announcements SET target_type = 'basic' WHERE target_type = 'plan_basic'`, () => {});
      db.run(`UPDATE announcements SET target_type = 'pro' WHERE target_type = 'plan_pro'`, () => {});
      db.run(`UPDATE announcements SET target_type = 'enterprise' WHERE target_type = 'plan_enterprise'`, () => {});

      db.run(`CREATE TABLE IF NOT EXISTS announcement_reads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        announcement_id INTEGER NOT NULL,
        tenant_id INTEGER NOT NULL,
        read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (announcement_id) REFERENCES announcements(id),
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        UNIQUE(announcement_id, tenant_id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_by INTEGER,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      const platformDefaults = [
        ['default_trial_days', '14'],
        ['max_tenants', '1000'],
        ['maintenance_mode', 'false'],
        ['basic_plan_price', '29'],
        ['pro_plan_price', '79'],
        ['enterprise_plan_price', '299'],
      ];
      const platformStmt = db.prepare('INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)');
      platformDefaults.forEach(([k, v]) => platformStmt.run([k, v]));
      platformStmt.finalize();

      db.run(`ALTER TABLE super_admins ADD COLUMN role TEXT DEFAULT 'super_admin'`, (err) => {
        if (err && !err.message.includes('duplicate column')) {
          console.warn('super_admins.role column:', err.message);
        }
      });
      db.run(`ALTER TABLE super_admins ADD COLUMN totp_secret TEXT`, (err) => {
        if (err && !err.message.includes('duplicate column')) {
          console.warn('super_admins.totp_secret:', err.message);
        }
      });
      db.run(`ALTER TABLE super_admins ADD COLUMN totp_enabled INTEGER DEFAULT 0`, (err) => {
        if (err && !err.message.includes('duplicate column')) {
          console.warn('super_admins.totp_enabled:', err.message);
        }
      });

      db.run(`ALTER TABLE users ADD COLUMN role_id INTEGER`, (err) => {});

      // ==================== SEED DEFAULT DATA ====================

      // ----- ADMIN / USERS -----
      const adminHash = bcrypt.hashSync('admin123', 10);
      const managerHash = bcrypt.hashSync('manager123', 10);
      const cashierHash = bcrypt.hashSync('cashier123', 10);
      const kitchenHash = bcrypt.hashSync('kitchen123', 10);
      db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('admin', 'admin@restaurant.com', ?, 'admin')`, [adminHash]);
      db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('manager', 'manager@restaurant.com', ?, 'manager')`, [managerHash]);
      db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('cashier', 'cashier@restaurant.com', ?, 'cashier')`, [cashierHash]);
      db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('kitchen', 'kitchen@restaurant.com', ?, 'kitchen')`, [kitchenHash]);

      // ----- PERMISSIONS & ROLES -----
      const allPermissions = [
        { key: 'pos.access', name: 'POS Access', module: 'operations', desc: 'Access the POS interface' },
        { key: 'tables.access', name: 'Table Management', module: 'operations', desc: 'Access table management' },
        { key: 'orders.access', name: 'Order Management', module: 'operations', desc: 'View and manage orders' },
        { key: 'kitchen.access', name: 'Kitchen Display', module: 'operations', desc: 'Access kitchen display' },
        { key: 'dashboard.access', name: 'Dashboard', module: 'operations', desc: 'Access the dashboard' },
        { key: 'menu.view', name: 'View Menu', module: 'management', desc: 'View menu items' },
        { key: 'menu.edit', name: 'Edit Menu', module: 'management', desc: 'Create, edit, delete menu items' },
        { key: 'stock.view', name: 'View Stock', module: 'management', desc: 'View stock levels' },
        { key: 'stock.edit', name: 'Edit Stock', module: 'management', desc: 'Adjust stock levels' },
        { key: 'suppliers.access', name: 'Supplier Management', module: 'management', desc: 'Manage suppliers' },
        { key: 'customers.access', name: 'Customer Management', module: 'management', desc: 'Manage customers' },
        { key: 'loyalty.access', name: 'Loyalty Program', module: 'management', desc: 'Manage loyalty program' },
        { key: 'reports.access', name: 'Reports', module: 'reports', desc: 'Access reports' },
        { key: 'invoices.access', name: 'Invoice Management', module: 'reports', desc: 'Upload and manage invoices' },
        { key: 'invoices.approve', name: 'Approve Invoices', module: 'reports', desc: 'Approve invoices that exceed the approval threshold' },
        { key: 'users.manage', name: 'User Management', module: 'admin', desc: 'Manage user accounts' },
        { key: 'roles.manage', name: 'Role Management', module: 'admin', desc: 'Manage roles and permissions' },
        { key: 'settings.access', name: 'Settings', module: 'admin', desc: 'Access system settings' },
        { key: 'printers.manage', name: 'Printer Setup', module: 'admin', desc: 'Manage print stations' },
        { key: 'backup.manage', name: 'Backup & Restore', module: 'admin', desc: 'Backup and restore data' },
        { key: 'pos.void_order', name: 'Void Orders', module: 'pos', desc: 'Void/cancel orders' },
        { key: 'pos.apply_discount', name: 'Apply Discounts', module: 'pos', desc: 'Apply discounts to orders' },
        { key: 'pos.refund', name: 'Process Refunds', module: 'pos', desc: 'Process order refunds' },
        { key: 'pos.open_price', name: 'Open Pricing', module: 'pos', desc: 'Add custom items with manual pricing' },
        { key: 'shifts.manage', name: 'Manage Shifts', module: 'shifts', desc: 'Open and close shifts, view reports' },
        { key: 'tables.transfer', name: 'Transfer Tables', module: 'tables', desc: 'Transfer orders between tables' },
        { key: 'menu.86_item', name: '86 Items', module: 'menu', desc: "Mark items as out of stock (86'd)" }
      ];

      db.get(`SELECT COUNT(*) as cnt FROM permissions`, (err, row) => {
        if (!err && row && row.cnt === 0) {
          const pStmt = db.prepare(`INSERT INTO permissions (key, name, module, description) VALUES (?, ?, ?, ?)`);
          allPermissions.forEach(p => pStmt.run([p.key, p.name, p.module, p.desc]));
          pStmt.finalize();
        }
      });

      // Seed roles
      const systemRoles = [
        { name: 'admin', desc: 'Full system access', is_system: 1 },
        { name: 'manager', desc: 'Operations and management access', is_system: 1 },
        { name: 'cashier', desc: 'POS and basic operations access', is_system: 1 },
        { name: 'kitchen', desc: 'Kitchen display and order access', is_system: 1 }
      ];
      db.get(`SELECT COUNT(*) as cnt FROM roles`, (err, row) => {
        if (!err && row && row.cnt === 0) {
          const rStmt = db.prepare(`INSERT INTO roles (name, description, is_system) VALUES (?, ?, ?)`);
          systemRoles.forEach(r => rStmt.run([r.name, r.desc, r.is_system]));
          rStmt.finalize();

          setTimeout(() => {
            const rolePerms = {
              admin: allPermissions.map(p => p.key),
              manager: [
                'pos.access', 'tables.access', 'orders.access', 'kitchen.access', 'dashboard.access',
                'menu.view', 'menu.edit', 'stock.view', 'stock.edit', 'suppliers.access',
                'customers.access', 'loyalty.access', 'reports.access', 'invoices.access', 'invoices.approve',
                'pos.void_order', 'pos.apply_discount', 'pos.refund', 'pos.open_price', 'shifts.manage', 'tables.transfer', 'menu.86_item'
              ],
              cashier: [
                'pos.access', 'tables.access', 'orders.access',
                'menu.view', 'stock.view', 'customers.access', 'loyalty.access'
              ],
              kitchen: [
                'orders.access', 'kitchen.access', 'menu.view'
              ]
            };

            Object.entries(rolePerms).forEach(([roleName, permKeys]) => {
              db.get(`SELECT id FROM roles WHERE name = ?`, [roleName], (err, role) => {
                if (!err && role) {
                  permKeys.forEach(permKey => {
                    db.get(`SELECT id FROM permissions WHERE key = ?`, [permKey], (err, perm) => {
                      if (!err && perm) {
                        db.run(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [role.id, perm.id]);
                      }
                    });
                  });
                }
              });
            });

            db.all(`SELECT id, role FROM users`, (err, users) => {
              if (!err && users) {
                users.forEach(u => {
                  db.get(`SELECT id FROM roles WHERE name = ?`, [u.role], (err, role) => {
                    if (!err && role) {
                      db.run(`UPDATE users SET role_id = ? WHERE id = ? AND role_id IS NULL`, [role.id, u.id]);
                    }
                  });
                });
              }
            });
          }, 300);
        }
      });

      // Seed default restaurant settings
      const defaultSettings = [
        { key: 'restaurant_name', value: 'TKawa Restaurant' },
        { key: 'restaurant_address', value: '' },
        { key: 'restaurant_phone', value: '' },
        { key: 'currency', value: 'NZD' },
        { key: 'currency_symbol', value: '$' },
        { key: 'tax_rate', value: '15' },
        { key: 'tax_inclusive', value: 'false' },
        { key: 'service_charge_enabled', value: 'false' },
        { key: 'service_charge_rate', value: '10' },
        { key: 'service_charge_applies_to', value: 'dine_in' },
        { key: 'timezone', value: 'Pacific/Auckland' },
        { key: 'receipt_header', value: 'Thank you for dining with us!' },
        { key: 'receipt_footer', value: 'See you again soon!' },
        { key: 'session_timeout_minutes', value: '480' },
        { key: 'min_password_length', value: '6' },
        { key: 'force_password_change', value: 'false' },
        { key: 'invoice_approval_threshold', value: '' },
        // Online ordering configuration
        { key: 'order_type_dine_in_enabled', value: 'true' },
        { key: 'order_type_takeaway_enabled', value: 'true' },
        { key: 'order_type_delivery_enabled', value: 'true' },
        { key: 'payment_method_cash_enabled', value: 'true' },
        { key: 'payment_method_card_enabled', value: 'true' },
        { key: 'payment_method_online_enabled', value: 'true' },
        { key: 'table_ordering_mode', value: 'both' },
        { key: 'upsell_enabled', value: 'true' },
        { key: 'upsell_max_items', value: '5' },
        { key: 'upsell_cart_enabled', value: 'true' },
        { key: 'dine_in_pairing_enabled', value: 'true' },
      ];
      const settStmt = db.prepare(`INSERT OR IGNORE INTO restaurant_settings (key, value) VALUES (?, ?)`);
      defaultSettings.forEach(s => settStmt.run([s.key, s.value]));
      settStmt.finalize();

      // ----- DIETARY TAGS / ALLERGENS -----
      const dietaryTags = [
        { name: 'Vegetarian', type: 'dietary', icon: '🥬', color: '#22c55e' },
        { name: 'Vegan', type: 'dietary', icon: '🌱', color: '#16a34a' },
        { name: 'Gluten-Free', type: 'dietary', icon: '🌾', color: '#eab308' },
        { name: 'Dairy-Free', type: 'dietary', icon: '🥛', color: '#3b82f6' },
        { name: 'Nut-Free', type: 'dietary', icon: '🥜', color: '#f97316' },
        { name: 'Halal', type: 'dietary', icon: '☪️', color: '#059669' },
        { name: 'Kosher', type: 'dietary', icon: '✡️', color: '#7c3aed' },
        { name: 'Spicy', type: 'dietary', icon: '🌶️', color: '#ef4444' },
        { name: 'Contains Nuts', type: 'allergen', icon: '⚠️', color: '#f59e0b' },
        { name: 'Contains Dairy', type: 'allergen', icon: '⚠️', color: '#f59e0b' },
        { name: 'Contains Gluten', type: 'allergen', icon: '⚠️', color: '#f59e0b' },
        { name: 'Shellfish', type: 'allergen', icon: '🦐', color: '#dc2626' },
        { name: 'Eggs', type: 'allergen', icon: '🥚', color: '#fbbf24' },
        { name: 'Soy', type: 'allergen', icon: '🫘', color: '#a3e635' },
        { name: 'Sesame', type: 'allergen', icon: '⚠️', color: '#d97706' },
        { name: 'Fish', type: 'allergen', icon: '🐟', color: '#0ea5e9' }
      ];
      const tagStmt = db.prepare(`INSERT OR IGNORE INTO dietary_tags (name, type, icon, color) VALUES (?, ?, ?, ?)`);
      dietaryTags.forEach(t => tagStmt.run([t.name, t.type, t.icon, t.color]));
      tagStmt.finalize();

      // No demo seed data — admin starts with a clean slate


      // ==================== EMPLOYEE SCHEDULING & INTEGRATION (was end of index.js) ====================
      db.run(`CREATE TABLE IF NOT EXISTS schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        shift_date DATE NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        break_minutes INTEGER DEFAULT 0,
        role TEXT,
        status TEXT DEFAULT 'scheduled',
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS availability (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        day_of_week INTEGER NOT NULL,
        available_from TEXT,
        available_to TEXT,
        is_available BOOLEAN DEFAULT 1,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS clock_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        address TEXT,
        phone TEXT,
        tax_rate REAL DEFAULT 15,
        currency TEXT DEFAULT 'NZD',
        timezone TEXT DEFAULT 'Pacific/Auckland',
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS customer_segments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        criteria_json TEXT,
        auto_update BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT DEFAULT 'email',
        segment_id INTEGER,
        subject TEXT,
        body TEXT,
        scheduled_at DATETIME,
        sent_at DATETIME,
        status TEXT DEFAULT 'draft',
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS customer_preferences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        preference_key TEXT NOT NULL,
        preference_value TEXT,
        FOREIGN KEY (customer_id) REFERENCES customers(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS api_keys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        permissions TEXT,
        rate_limit INTEGER DEFAULT 100,
        created_by INTEGER,
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS webhooks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL,
        events TEXT NOT NULL,
        secret TEXT,
        is_active BOOLEAN DEFAULT 1,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // ── Marketplace ─────────────────────────────────────────────────────────

      // Consumer accounts shared across all vendors/venues
      db.run(`CREATE TABLE IF NOT EXISTS consumer_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        phone TEXT,
        first_name TEXT,
        last_name TEXT,
        avatar_url TEXT,
        wallet_balance_cents INTEGER DEFAULT 0,
        total_points INTEGER DEFAULT 0,
        preferred_suburb TEXT,
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Standalone vendor accounts (non-POS venues listing on marketplace)
      db.run(`CREATE TABLE IF NOT EXISTS marketplace_vendors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_type TEXT NOT NULL DEFAULT 'standalone',
        tenant_id INTEGER REFERENCES tenants(id),
        business_name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        description TEXT,
        logo_url TEXT,
        cover_image_url TEXT,
        cuisine_tags TEXT,
        address TEXT,
        suburb TEXT,
        city TEXT,
        lat REAL,
        lng REAL,
        phone TEXT,
        website TEXT,
        email TEXT NOT NULL,
        password_hash TEXT,
        status TEXT DEFAULT 'pending',
        approval_notes TEXT,
        approved_by INTEGER REFERENCES super_admins(id),
        approved_at DATETIME,
        stripe_account_id TEXT,
        commission_rate REAL DEFAULT 0.10,
        plan TEXT DEFAULT 'marketplace_free',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Vendor product/service listings
      db.run(`CREATE TABLE IF NOT EXISTS vendor_listings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id) ON DELETE CASCADE,
        tenant_id INTEGER REFERENCES tenants(id),
        title TEXT NOT NULL,
        description TEXT,
        price_cents INTEGER NOT NULL,
        original_price_cents INTEGER,
        image_url TEXT,
        category TEXT,
        dietary_tags TEXT,
        is_available INTEGER DEFAULT 1,
        sort_order INTEGER DEFAULT 0,
        source TEXT DEFAULT 'manual',
        pos_menu_item_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Vendor deals / offers
      db.run(`CREATE TABLE IF NOT EXISTS vendor_offers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        offer_type TEXT NOT NULL,
        value REAL NOT NULL,
        min_spend_cents INTEGER DEFAULT 0,
        max_uses_total INTEGER,
        max_uses_per_consumer INTEGER DEFAULT 1,
        valid_from DATETIME,
        valid_until DATETIME,
        days_of_week TEXT,
        time_from TEXT,
        time_until TEXT,
        status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Consumer wallet transaction ledger
      db.run(`CREATE TABLE IF NOT EXISTS consumer_wallet_txns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        consumer_id INTEGER NOT NULL REFERENCES consumer_users(id) ON DELETE CASCADE,
        vendor_id INTEGER REFERENCES marketplace_vendors(id),
        type TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        balance_after_cents INTEGER NOT NULL,
        reference_id TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Offer redemptions (cross-system: marketplace code redeemed at POS)
      db.run(`CREATE TABLE IF NOT EXISTS offer_redemptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        offer_id INTEGER NOT NULL REFERENCES vendor_offers(id),
        consumer_id INTEGER NOT NULL REFERENCES consumer_users(id),
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id),
        redemption_code TEXT UNIQUE NOT NULL,
        discount_cents INTEGER NOT NULL,
        status TEXT DEFAULT 'pending',
        used_at DATETIME,
        pos_order_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Wallet accounts for consumer balance tracking
      db.run(`CREATE TABLE IF NOT EXISTS wallet_accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        consumer_id INTEGER NOT NULL UNIQUE REFERENCES consumer_users(id) ON DELETE CASCADE,
        currency TEXT DEFAULT 'AUD',
        balance_cents INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Referral codes
      db.run(`CREATE TABLE IF NOT EXISTS referral_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        consumer_id INTEGER NOT NULL REFERENCES consumer_users(id) ON DELETE CASCADE,
        code TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // Referral usage tracking
      db.run(`CREATE TABLE IF NOT EXISTS referral_uses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        referral_code_id INTEGER NOT NULL REFERENCES referral_codes(id),
        referred_consumer_id INTEGER NOT NULL REFERENCES consumer_users(id),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(referral_code_id, referred_consumer_id)
      )`);

      // POS <-> Marketplace sync audit log
      db.run(`CREATE TABLE IF NOT EXISTS marketplace_sync_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id),
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        sync_type TEXT NOT NULL,
        records_synced INTEGER DEFAULT 0,
        errors TEXT,
        synced_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // ── End Marketplace ──────────────────────────────────────────────────────

      // ==================== RECIPE MANAGEMENT TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS recipes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        category TEXT,
        yield_quantity REAL NOT NULL DEFAULT 1,
        yield_unit TEXT NOT NULL DEFAULT 'portion',
        prep_time_mins INTEGER,
        cost_per_yield REAL,
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS recipe_ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recipe_id INTEGER NOT NULL,
        stock_id INTEGER,
        sub_recipe_id INTEGER,
        quantity REAL NOT NULL,
        unit TEXT,
        notes TEXT,
        sort_order INTEGER DEFAULT 0,
        FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
        FOREIGN KEY (stock_id) REFERENCES stock(id),
        FOREIGN KEY (sub_recipe_id) REFERENCES recipes(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS menu_item_recipes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        recipe_id INTEGER NOT NULL,
        quantity REAL NOT NULL DEFAULT 1,
        UNIQUE(menu_item_id, recipe_id),
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (recipe_id) REFERENCES recipes(id)
      )`);

      // ==================== PREP LISTS TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS prep_lists (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        prep_date TEXT NOT NULL,
        sales_date TEXT,
        status TEXT DEFAULT 'draft',
        created_by INTEGER,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (created_by) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS prep_list_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prep_list_id INTEGER NOT NULL,
        recipe_id INTEGER,
        stock_id INTEGER,
        item_name TEXT NOT NULL,
        quantity_required REAL NOT NULL,
        quantity_prepped REAL DEFAULT 0,
        unit TEXT,
        assigned_to INTEGER,
        status TEXT DEFAULT 'pending',
        notes TEXT,
        sort_order INTEGER DEFAULT 0,
        FOREIGN KEY (prep_list_id) REFERENCES prep_lists(id) ON DELETE CASCADE,
        FOREIGN KEY (recipe_id) REFERENCES recipes(id),
        FOREIGN KEY (stock_id) REFERENCES stock(id),
        FOREIGN KEY (assigned_to) REFERENCES users(id)
      )`);

      // ==================== KITCHEN STATIONS ====================

      db.run(`CREATE TABLE IF NOT EXISTS kitchen_stations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        color TEXT,
        print_station_id INTEGER,
        display_order INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (print_station_id) REFERENCES print_stations(id)
      )`);

      // ==================== RECIPE EXTENSIONS ====================

      db.run(`ALTER TABLE recipes ADD COLUMN station_id INTEGER`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN image_url TEXT`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN instructions TEXT`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN chef_notes TEXT`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN allergens TEXT`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN difficulty TEXT DEFAULT 'medium'`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN shelf_life_hours INTEGER`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN par_level REAL`, () => {});
      db.run(`ALTER TABLE recipes ADD COLUMN par_unit TEXT`, () => {});

      // ==================== PREP LIST ITEM EXTENSIONS ====================

      db.run(`ALTER TABLE prep_list_items ADD COLUMN station_id INTEGER`, () => {});
      db.run(`ALTER TABLE prep_list_items ADD COLUMN par_level REAL`, () => {});
      db.run(`ALTER TABLE prep_list_items ADD COLUMN current_on_hand REAL DEFAULT 0`, () => {});
      db.run(`ALTER TABLE prep_list_items ADD COLUMN priority INTEGER DEFAULT 0`, () => {});
      db.run(`ALTER TABLE prep_list_items ADD COLUMN completed_at DATETIME`, () => {});
      db.run(`ALTER TABLE prep_list_items ADD COLUMN completed_by INTEGER`, () => {});

      // ==================== WASTE LOG ====================

      db.run(`CREATE TABLE IF NOT EXISTS waste_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        stock_id INTEGER,
        recipe_id INTEGER,
        quantity REAL NOT NULL,
        unit TEXT,
        cost_amount REAL,
        reason TEXT NOT NULL,
        station_id INTEGER,
        logged_by INTEGER NOT NULL,
        logged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        notes TEXT,
        shift_date TEXT,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (stock_id) REFERENCES stock(id),
        FOREIGN KEY (recipe_id) REFERENCES recipes(id),
        FOREIGN KEY (station_id) REFERENCES kitchen_stations(id),
        FOREIGN KEY (logged_by) REFERENCES users(id)
      )`);

      // ==================== PREP COUNTS (ON-HAND TRACKING) ====================

      db.run(`CREATE TABLE IF NOT EXISTS prep_counts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        recipe_id INTEGER NOT NULL,
        count_date TEXT NOT NULL,
        quantity_on_hand REAL NOT NULL,
        unit TEXT,
        counted_by INTEGER,
        counted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (recipe_id) REFERENCES recipes(id),
        FOREIGN KEY (counted_by) REFERENCES users(id)
      )`);

      // ==================== CHECKLIST TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS checklist_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'custom',
        role_assignments TEXT,
        description TEXT,
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS checklist_template_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        template_id INTEGER NOT NULL,
        label TEXT NOT NULL,
        description TEXT,
        category TEXT,
        is_critical INTEGER DEFAULT 0,
        sort_order INTEGER DEFAULT 0,
        FOREIGN KEY (template_id) REFERENCES checklist_templates(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS checklist_instances (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        template_id INTEGER NOT NULL,
        instance_date TEXT NOT NULL,
        type TEXT NOT NULL,
        assigned_to INTEGER,
        status TEXT DEFAULT 'pending',
        completed_at DATETIME,
        approved_by INTEGER,
        approved_at DATETIME,
        critical_acknowledged INTEGER DEFAULT 0,
        notes TEXT,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (template_id) REFERENCES checklist_templates(id),
        FOREIGN KEY (assigned_to) REFERENCES users(id),
        FOREIGN KEY (approved_by) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS checklist_instance_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        instance_id INTEGER NOT NULL,
        template_item_id INTEGER,
        label TEXT NOT NULL,
        category TEXT,
        is_critical INTEGER DEFAULT 0,
        completed INTEGER DEFAULT 0,
        completed_by INTEGER,
        completed_at DATETIME,
        notes TEXT,
        sort_order INTEGER DEFAULT 0,
        FOREIGN KEY (instance_id) REFERENCES checklist_instances(id) ON DELETE CASCADE,
        FOREIGN KEY (completed_by) REFERENCES users(id)
      )`);

      // ==================== PURCHASE ORDERS TABLES ====================

      db.run(`CREATE TABLE IF NOT EXISTS purchase_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        supplier_id INTEGER NOT NULL,
        po_number TEXT,
        status TEXT DEFAULT 'draft',
        auto_generated INTEGER DEFAULT 0,
        created_by INTEGER,
        total_amount REAL DEFAULT 0,
        notes TEXT,
        expected_delivery TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
        FOREIGN KEY (created_by) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS purchase_order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        po_id INTEGER NOT NULL,
        stock_id INTEGER,
        kitchen_item_id INTEGER,
        quantity_ordered REAL NOT NULL,
        unit_price REAL DEFAULT 0,
        quantity_received REAL DEFAULT 0,
        notes TEXT,
        FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
        FOREIGN KEY (stock_id) REFERENCES stock(id),
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id)
      )`);

      // ── PO enhancements (send tracking, amendments, variance) ──
      const poAlters = [
        `ALTER TABLE purchase_orders ADD COLUMN sent_at DATETIME`,
        `ALTER TABLE purchase_orders ADD COLUMN sent_method TEXT`,
        `ALTER TABLE purchase_orders ADD COLUMN received_at DATETIME`,
        `ALTER TABLE purchase_orders ADD COLUMN reconciled_at DATETIME`,
        `ALTER TABLE purchase_orders ADD COLUMN amended_from_po_id INTEGER`,
        `ALTER TABLE purchase_orders ADD COLUMN amendment_count INTEGER DEFAULT 0`,
        `ALTER TABLE purchase_orders ADD COLUMN actual_total_amount REAL`,
        `ALTER TABLE purchase_orders ADD COLUMN delivery_date DATE`,
      ];
      poAlters.forEach(sql => db.run(sql, () => {}));

      const poItemAlters = [
        `ALTER TABLE purchase_order_items ADD COLUMN actual_unit_price REAL`,
        `ALTER TABLE purchase_order_items ADD COLUMN quantity_short REAL DEFAULT 0`,
        `ALTER TABLE purchase_order_items ADD COLUMN substitution_notes TEXT`,
        `ALTER TABLE purchase_order_items ADD COLUMN variance_amount REAL`,
      ];
      poItemAlters.forEach(sql => db.run(sql, () => {}));

      // PO status audit trail
      db.run(`CREATE TABLE IF NOT EXISTS purchase_order_status_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        po_id INTEGER NOT NULL,
        old_status TEXT,
        new_status TEXT NOT NULL,
        changed_by INTEGER,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
        FOREIGN KEY (changed_by) REFERENCES users(id)
      )`);

      // PO amendments tracking
      db.run(`CREATE TABLE IF NOT EXISTS purchase_order_amendments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        po_id INTEGER NOT NULL,
        amendment_number INTEGER DEFAULT 1,
        changes_json TEXT,
        reason TEXT,
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id)
      )`);

      // ==================== CHECKLIST / SCHEDULE MIGRATIONS ====================

      // Backfill NULL tenant_id on all seeded tables (column added by tenantTables.js but seed data has NULL)
      const backfillTables = ['schedules', 'availability', 'stock', 'suppliers', 'menu_items', 'menu_categories',
        'modifiers', 'modifier_groups', 'dietary_tags', 'customers', 'orders'];
      backfillTables.forEach(t => {
        db.run(`UPDATE ${t} SET tenant_id = (SELECT id FROM tenants ORDER BY id LIMIT 1) WHERE tenant_id IS NULL`, () => {});
      });

      // Checklist template frequency & assignment mode
      db.run(`ALTER TABLE checklist_templates ADD COLUMN frequency TEXT DEFAULT 'daily'`, () => {});
      db.run(`ALTER TABLE checklist_templates ADD COLUMN recurrence_config TEXT`, () => {});
      db.run(`ALTER TABLE checklist_templates ADD COLUMN assign_mode TEXT DEFAULT 'all_staff'`, () => {});

      // Checklist instance tracking
      db.run(`ALTER TABLE checklist_instances ADD COLUMN auto_generated INTEGER DEFAULT 0`, () => {});
      db.run(`ALTER TABLE checklist_instances ADD COLUMN source_schedule_id INTEGER`, () => {});

      // Checklist generation log
      db.run(`CREATE TABLE IF NOT EXISTS checklist_generation_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        generated_by INTEGER,
        trigger_type TEXT NOT NULL,
        date_range_start TEXT NOT NULL,
        date_range_end TEXT NOT NULL,
        instances_created INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id)
      )`);

      // ==================== UNIFIED KITCHEN ITEMS (BOM MODEL) ====================

      // Single table replacing stock + recipes — every kitchen item is one of:
      //   'purchased' (raw material from supplier, leaf node)
      //   'produced'  (made in-house, has a BOM of children, tracks prep inventory)
      //   'phantom'   (assembly pass-through, explodes to children, no inventory)
      db.run(`CREATE TABLE IF NOT EXISTS kitchen_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        category TEXT,
        item_type TEXT NOT NULL DEFAULT 'purchased',

        unit TEXT DEFAULT 'each',
        quantity_on_hand REAL DEFAULT 0,
        min_threshold REAL DEFAULT 0,
        par_level REAL DEFAULT 0,
        track_inventory INTEGER DEFAULT 1,

        cost_per_unit REAL DEFAULT 0,
        supplier_id INTEGER,
        barcode TEXT,
        lead_time_days INTEGER DEFAULT 7,

        yield_quantity REAL DEFAULT 1,
        yield_unit TEXT,
        yield_loss_pct REAL DEFAULT 0,
        prep_time_mins INTEGER,
        station_id INTEGER,
        shelf_life_hours INTEGER,
        difficulty TEXT DEFAULT 'medium',
        instructions TEXT,
        chef_notes TEXT,
        allergens TEXT,
        image_url TEXT,

        computed_cost_per_unit REAL,
        cost_last_calculated_at DATETIME,

        track_expiry INTEGER DEFAULT 0,
        expiry_date DATE,
        expiry_alert_days INTEGER DEFAULT 7,

        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
        FOREIGN KEY (station_id) REFERENCES kitchen_stations(id)
      )`);

      // Bill of Materials — links a parent kitchen_item to its children
      db.run(`CREATE TABLE IF NOT EXISTS kitchen_item_bom (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        parent_id INTEGER NOT NULL,
        child_id INTEGER NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT,
        sort_order INTEGER DEFAULT 0,
        notes TEXT,
        is_optional INTEGER DEFAULT 0,
        waste_factor REAL DEFAULT 0,
        FOREIGN KEY (parent_id) REFERENCES kitchen_items(id) ON DELETE CASCADE,
        FOREIGN KEY (child_id) REFERENCES kitchen_items(id) ON DELETE RESTRICT,
        UNIQUE(parent_id, child_id)
      )`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_bom_parent ON kitchen_item_bom(parent_id)`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_bom_child ON kitchen_item_bom(child_id)`);

      // Replaces menu_item_ingredients + menu_item_recipes
      db.run(`CREATE TABLE IF NOT EXISTS menu_item_components (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        menu_item_id INTEGER NOT NULL,
        kitchen_item_id INTEGER NOT NULL,
        quantity REAL NOT NULL DEFAULT 1,
        FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id) ON DELETE RESTRICT,
        UNIQUE(menu_item_id, kitchen_item_id)
      )`);

      // Unified inventory transactions (replaces stock_transactions)
      db.run(`CREATE TABLE IF NOT EXISTS inventory_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kitchen_item_id INTEGER NOT NULL,
        quantity_change REAL NOT NULL,
        quantity_before REAL,
        quantity_after REAL,
        transaction_type TEXT NOT NULL,
        reason_code TEXT,
        reference_id INTEGER,
        reference_type TEXT,
        user_id INTEGER,
        cost_at_transaction REAL,
        notes TEXT,
        tenant_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_inv_txn_item ON inventory_transactions(kitchen_item_id)`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_inv_txn_type ON inventory_transactions(transaction_type)`);

      // Batch tracking for kitchen items (both purchased and produced)
      db.run(`CREATE TABLE IF NOT EXISTS kitchen_item_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kitchen_item_id INTEGER NOT NULL,
        batch_number TEXT,
        quantity REAL NOT NULL,
        expiry_date DATE,
        cost_per_unit REAL,
        produced_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        received_date DATETIME,
        produced_by INTEGER,
        tenant_id INTEGER,
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id) ON DELETE CASCADE,
        FOREIGN KEY (produced_by) REFERENCES users(id)
      )`);

      // ==================== INVENTORY ROBUSTNESS COLUMNS ====================

      // Optimistic locking + negative stock policy on kitchen_items
      db.run(`ALTER TABLE kitchen_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1`, () => {});
      db.run(`ALTER TABLE kitchen_items ADD COLUMN allow_negative_stock INTEGER DEFAULT 0`, () => {});

      // Idempotency + negative tracking on inventory_transactions
      db.run(`ALTER TABLE inventory_transactions ADD COLUMN idempotency_key TEXT`, () => {});
      db.run(`ALTER TABLE inventory_transactions ADD COLUMN group_id TEXT`, () => {});
      db.run(`ALTER TABLE inventory_transactions ADD COLUMN went_negative INTEGER DEFAULT 0`, () => {});
      db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_tx_idempotency ON inventory_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL`);

      // Inventory reconciliation count sessions
      db.run(`CREATE TABLE IF NOT EXISTS inventory_counts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        scope_type TEXT NOT NULL DEFAULT 'all',
        scope_value TEXT,
        created_by INTEGER,
        approved_by INTEGER,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME,
        notes TEXT,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (created_by) REFERENCES users(id),
        FOREIGN KEY (approved_by) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS inventory_count_lines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        count_id INTEGER NOT NULL,
        kitchen_item_id INTEGER NOT NULL,
        system_quantity REAL NOT NULL,
        counted_quantity REAL,
        adjustments_during_count REAL DEFAULT 0,
        variance REAL,
        variance_pct REAL,
        notes TEXT,
        counted_by INTEGER,
        counted_at DATETIME,
        FOREIGN KEY (count_id) REFERENCES inventory_counts(id) ON DELETE CASCADE,
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id),
        FOREIGN KEY (counted_by) REFERENCES users(id),
        UNIQUE(count_id, kitchen_item_id)
      )`);

      // Add kitchen_item_id columns to existing tables for migration bridge
      db.run(`ALTER TABLE prep_list_items ADD COLUMN kitchen_item_id INTEGER`, () => {});
      db.run(`ALTER TABLE waste_log ADD COLUMN kitchen_item_id INTEGER`, () => {});

      // ==================== ADVANCED PAR LEVELS (Day-of-Week + Occasions) ====================

      // Par level overrides by day of week (Mon=1, Sun=0)
      // If a row exists for (kitchen_item_id, day_of_week), it overrides kitchen_items.par_level
      // If no row exists, the base par_level from kitchen_items is used
      db.run(`CREATE TABLE IF NOT EXISTS par_level_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        kitchen_item_id INTEGER NOT NULL,
        day_of_week INTEGER NOT NULL,
        par_level REAL NOT NULL,
        min_prep REAL DEFAULT 0,
        max_prep REAL,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id) ON DELETE CASCADE,
        UNIQUE(kitchen_item_id, day_of_week)
      )`);

      // Special occasions: holidays, events, promotions that affect demand
      // par_multiplier: 1.0 = normal, 1.5 = 50% increase, 0.5 = 50% decrease, 0 = closed
      db.run(`CREATE TABLE IF NOT EXISTS special_occasions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        occasion_type TEXT NOT NULL DEFAULT 'holiday',
        start_date DATE NOT NULL,
        end_date DATE,
        par_multiplier REAL DEFAULT 1.0,
        is_recurring INTEGER DEFAULT 0,
        recurrence_rule TEXT,
        color TEXT,
        notes TEXT,
        is_active INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id)
      )`);

      // Per-item overrides for specific occasions (optional fine-tuning)
      db.run(`CREATE TABLE IF NOT EXISTS occasion_par_overrides (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        occasion_id INTEGER NOT NULL,
        kitchen_item_id INTEGER NOT NULL,
        par_multiplier REAL,
        fixed_par_level REAL,
        notes TEXT,
        FOREIGN KEY (occasion_id) REFERENCES special_occasions(id) ON DELETE CASCADE,
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id) ON DELETE CASCADE,
        UNIQUE(occasion_id, kitchen_item_id)
      )`);

      // Pre-computed sales patterns by day-of-week for fast prep forecasting
      // Refreshed periodically (e.g. nightly or on-demand)
      db.run(`CREATE TABLE IF NOT EXISTS sales_day_patterns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tenant_id INTEGER NOT NULL,
        kitchen_item_id INTEGER NOT NULL,
        day_of_week INTEGER NOT NULL,
        avg_daily_qty REAL DEFAULT 0,
        median_daily_qty REAL DEFAULT 0,
        max_daily_qty REAL DEFAULT 0,
        p75_daily_qty REAL DEFAULT 0,
        sample_weeks INTEGER DEFAULT 0,
        last_computed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tenant_id) REFERENCES tenants(id),
        FOREIGN KEY (kitchen_item_id) REFERENCES kitchen_items(id) ON DELETE CASCADE,
        UNIQUE(tenant_id, kitchen_item_id, day_of_week)
      )`);

      const { applyTenantIdColumns } = require('./tenantTables');

      // Sentinel: apply tenant_id columns after all tables exist, then resolve schema init
      db.run('SELECT 1', [], (err) => {
        if (err) reject(err);
        else {
          applyTenantIdColumns(db)
            .then(() => resolve())
            .catch((e) => reject(e));
        }
      });
    });
  });
};
