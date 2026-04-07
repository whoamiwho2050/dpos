/**
 * Migration 012 — PostgreSQL production schema.
 *
 * Creates ALL tables natively in PostgreSQL syntax. This is the canonical
 * schema for production deployments. The SQLite schema.js remains the
 * source of truth for local/dev — this migration is its PostgreSQL twin.
 *
 * Tables are grouped logically and created in dependency order.
 */

import type { Migration } from './index';

function exec(db: any, sql: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof db.query === 'function') {
      db.query(sql).then(() => resolve(), reject);
    } else {
      reject(new Error('Migration 012 requires a PostgreSQL connection'));
    }
  });
}

export const migration012: Migration = {
  version: 12,
  name: 'postgresql_production',

  async up(db: any): Promise<void> {
    // =====================================================================
    // 1. CORE AUTH TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS permissions (
        id SERIAL PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        module TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS super_admins (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT,
        role TEXT DEFAULT 'super_admin',
        totp_secret TEXT,
        totp_enabled BOOLEAN DEFAULT FALSE,
        is_active BOOLEAN DEFAULT TRUE,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 2. MULTI-TENANT TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS tenants (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        plan TEXT DEFAULT 'basic',
        subscription_status TEXT DEFAULT 'trial',
        trial_ends_at TIMESTAMPTZ,
        subscription_ends_at TIMESTAMPTZ,
        custom_domain TEXT,
        branding_json JSONB,
        settings_json JSONB,
        onboarding_status TEXT DEFAULT 'pending_setup',
        onboarding_checklist JSONB DEFAULT '{}',
        deleted_at TIMESTAMPTZ,
        cancelled_at TIMESTAMPTZ,
        cancel_reason TEXT,
        business_type TEXT DEFAULT 'restaurant',
        phone TEXT,
        address TEXT,
        contact_email TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        username TEXT NOT NULL,
        email TEXT,
        password_hash TEXT NOT NULL,
        full_name TEXT,
        role TEXT DEFAULT 'cashier',
        role_id INTEGER,
        pin_hash TEXT,
        employee_id TEXT,
        hire_date TIMESTAMPTZ,
        position TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        last_login TIMESTAMPTZ,
        UNIQUE(tenant_id, username)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS roles (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        is_system BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS role_permissions (
        id SERIAL PRIMARY KEY,
        role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        UNIQUE(role_id, permission_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS user_permissions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        grant_type TEXT NOT NULL DEFAULT 'grant',
        UNIQUE(user_id, permission_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS subscriptions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        plan TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        current_period_start TIMESTAMPTZ,
        current_period_end TIMESTAMPTZ,
        stripe_subscription_id TEXT,
        stripe_customer_id TEXT,
        amount DOUBLE PRECISION,
        currency TEXT DEFAULT 'USD',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS tenant_users (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT,
        is_owner BOOLEAN DEFAULT FALSE,
        invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(tenant_id, user_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS tenant_usage (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        metric TEXT NOT NULL,
        period TEXT NOT NULL,
        value INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(tenant_id, metric, period)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS tenant_databases (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
        database_path TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS tenant_feature_overrides (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        feature_key TEXT NOT NULL,
        enabled BOOLEAN DEFAULT TRUE,
        reason TEXT,
        expires_at TIMESTAMPTZ,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(tenant_id, feature_key)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS tenant_notes (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        admin_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        is_pinned BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 3. MENU TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_categories (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        parent_id INTEGER REFERENCES menu_categories(id) ON DELETE SET NULL,
        display_order INTEGER DEFAULT 0,
        icon TEXT,
        color TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        available_from TEXT,
        available_until TEXT,
        available_days TEXT,
        print_station_id INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        price DOUBLE PRECISION NOT NULL,
        category TEXT,
        category_id INTEGER REFERENCES menu_categories(id) ON DELETE SET NULL,
        image_url TEXT,
        is_available BOOLEAN DEFAULT TRUE,
        preparation_time INTEGER,
        calories INTEGER,
        tax_rate DOUBLE PRECISION DEFAULT 0,
        display_order INTEGER DEFAULT 0,
        is_featured BOOLEAN DEFAULT FALSE,
        is_seasonal BOOLEAN DEFAULT FALSE,
        course_type TEXT,
        default_course_id INTEGER,
        spice_level INTEGER DEFAULT 0,
        serving_size TEXT,
        print_station_id INTEGER,
        allergens TEXT,
        is_86d BOOLEAN DEFAULT FALSE,
        "86d_at" TIMESTAMPTZ,
        "86d_by" INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS modifier_groups (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        display_order INTEGER DEFAULT 0,
        is_required BOOLEAN DEFAULT FALSE,
        min_selections INTEGER DEFAULT 0,
        max_selections INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS modifiers (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        price_adjustment DOUBLE PRECISION DEFAULT 0,
        group_id INTEGER REFERENCES modifier_groups(id) ON DELETE SET NULL,
        display_order INTEGER DEFAULT 0,
        is_available BOOLEAN DEFAULT TRUE,
        max_quantity INTEGER DEFAULT 1,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_modifiers (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        modifier_id INTEGER NOT NULL REFERENCES modifiers(id) ON DELETE CASCADE,
        UNIQUE(menu_item_id, modifier_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_modifier_groups (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        modifier_group_id INTEGER NOT NULL REFERENCES modifier_groups(id) ON DELETE CASCADE,
        UNIQUE(menu_item_id, modifier_group_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_bundles (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        price DOUBLE PRECISION NOT NULL,
        image_url TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_bundle_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        bundle_id INTEGER NOT NULL REFERENCES menu_bundles(id) ON DELETE CASCADE,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        quantity INTEGER DEFAULT 1
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_recommendations (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        recommended_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        recommendation_type TEXT DEFAULT 'frequently_ordered',
        priority INTEGER DEFAULT 0
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS daily_specials (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        special_price DOUBLE PRECISION,
        start_time TIME,
        end_time TIME,
        day_of_week INTEGER,
        is_active BOOLEAN DEFAULT TRUE
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS dietary_tags (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'dietary',
        icon TEXT,
        color TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_tags (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES dietary_tags(id) ON DELETE CASCADE,
        UNIQUE(menu_item_id, tag_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS combo_meals (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        price DOUBLE PRECISION NOT NULL,
        discount_type TEXT DEFAULT 'fixed',
        discount_value DOUBLE PRECISION DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        category_id INTEGER REFERENCES menu_categories(id) ON DELETE SET NULL,
        image_url TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS combo_meal_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        combo_id INTEGER NOT NULL REFERENCES combo_meals(id) ON DELETE CASCADE,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        is_required BOOLEAN DEFAULT TRUE,
        group_name TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS courses (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        display_order INTEGER DEFAULT 0,
        default_fire_delay_minutes INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 4. ORDER TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_number TEXT UNIQUE NOT NULL,
        total_amount DOUBLE PRECISION NOT NULL,
        status TEXT DEFAULT 'pending',
        customer_name TEXT,
        customer_phone TEXT,
        customer_id INTEGER,
        order_type TEXT DEFAULT 'takeaway',
        table_id INTEGER,
        covers INTEGER,
        subtotal DOUBLE PRECISION,
        tax_amount DOUBLE PRECISION,
        discount_amount DOUBLE PRECISION,
        service_charge DOUBLE PRECISION,
        tip_amount DOUBLE PRECISION,
        tax_inclusive BOOLEAN DEFAULT FALSE,
        discount_id INTEGER,
        discount_reason TEXT,
        waiter_id INTEGER,
        server_name TEXT,
        transferred_from_table_id INTEGER,
        merged_with_order_id INTEGER,
        feedback_rating INTEGER,
        feedback_comment TEXT,
        estimated_time TEXT,
        scheduled_time TIMESTAMPTZ,
        cancelled_at TIMESTAMPTZ,
        cancelled_by INTEGER,
        cancel_reason TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS order_items (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
        quantity INTEGER NOT NULL DEFAULT 1,
        price DOUBLE PRECISION NOT NULL,
        course_id INTEGER,
        order_course_id INTEGER,
        special_instructions TEXT,
        voided_at TIMESTAMPTZ,
        voided_by INTEGER,
        void_reason TEXT,
        tax_rate DOUBLE PRECISION,
        tax_amount DOUBLE PRECISION,
        discount_amount DOUBLE PRECISION,
        discount_reason TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS order_item_modifiers (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
        modifier_id INTEGER NOT NULL REFERENCES modifiers(id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS order_courses (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        course_id INTEGER NOT NULL REFERENCES courses(id),
        status TEXT DEFAULT 'waiting',
        fired_at TIMESTAMPTZ,
        ready_at TIMESTAMPTZ,
        served_at TIMESTAMPTZ,
        auto_fire_delay_minutes INTEGER,
        call_type TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS order_splits (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id),
        split_number INTEGER NOT NULL,
        seat_number INTEGER,
        subtotal DOUBLE PRECISION NOT NULL,
        tax_amount DOUBLE PRECISION,
        discount_amount DOUBLE PRECISION,
        service_charge DOUBLE PRECISION,
        tip_amount DOUBLE PRECISION,
        total_amount DOUBLE PRECISION NOT NULL,
        status TEXT DEFAULT 'pending'
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS order_split_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        split_id INTEGER NOT NULL REFERENCES order_splits(id),
        order_item_id INTEGER NOT NULL REFERENCES order_items(id),
        quantity INTEGER NOT NULL
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS order_locks (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        terminal_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        locked_at TIMESTAMPTZ DEFAULT NOW(),
        expires_at TIMESTAMPTZ,
        UNIQUE(order_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS group_orders (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        group_code TEXT NOT NULL UNIQUE,
        session_code TEXT UNIQUE,
        table_id INTEGER,
        host_name TEXT,
        status TEXT DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        closed_at TIMESTAMPTZ
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS group_order_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        group_order_id INTEGER NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
        participant_name TEXT NOT NULL,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
        quantity INTEGER DEFAULT 1,
        price DOUBLE PRECISION NOT NULL,
        modifiers TEXT,
        special_instructions TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS held_orders (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        items TEXT NOT NULL,
        customer_info TEXT,
        order_type TEXT,
        table_id INTEGER,
        covers INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS held_order_items (
        id SERIAL PRIMARY KEY,
        held_order_id INTEGER NOT NULL REFERENCES held_orders(id) ON DELETE CASCADE,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
        quantity INTEGER DEFAULT 1,
        price DOUBLE PRECISION NOT NULL,
        modifiers JSONB,
        special_instructions TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 5. PAYMENT TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id),
        payment_method TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        status TEXT DEFAULT 'completed',
        transaction_id TEXT,
        change_amount DOUBLE PRECISION DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS refunds (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id),
        refund_type TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        reason TEXT NOT NULL,
        payment_method TEXT,
        processed_by INTEGER NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS refund_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        refund_id INTEGER NOT NULL REFERENCES refunds(id),
        order_item_id INTEGER NOT NULL REFERENCES order_items(id),
        quantity INTEGER NOT NULL,
        amount DOUBLE PRECISION NOT NULL
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS discounts (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        code TEXT,
        type TEXT NOT NULL,
        value DOUBLE PRECISION NOT NULL,
        applies_to TEXT DEFAULT 'order',
        min_order_amount DOUBLE PRECISION DEFAULT 0,
        max_discount_amount DOUBLE PRECISION,
        is_active BOOLEAN DEFAULT TRUE,
        start_date TIMESTAMPTZ,
        end_date TIMESTAMPTZ,
        created_by INTEGER REFERENCES users(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS gift_cards (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        card_number TEXT UNIQUE NOT NULL,
        initial_amount DOUBLE PRECISION NOT NULL,
        balance DOUBLE PRECISION NOT NULL,
        issued_to TEXT,
        issued_at TIMESTAMPTZ DEFAULT NOW(),
        expires_at TIMESTAMPTZ,
        is_active BOOLEAN DEFAULT TRUE
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS gift_card_transactions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        gift_card_id INTEGER NOT NULL REFERENCES gift_cards(id),
        transaction_type TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        order_id INTEGER REFERENCES orders(id),
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 6. STOCK TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS suppliers (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        contact_person TEXT,
        email TEXT,
        phone TEXT,
        address TEXT,
        notes TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        delivery_days TEXT,
        cutoff_time TEXT,
        lead_time_days INTEGER DEFAULT 1,
        min_order_amount DOUBLE PRECISION DEFAULT 0,
        preferred_order_method TEXT DEFAULT 'email',
        order_email TEXT,
        payment_terms TEXT DEFAULT 'account',
        account_number TEXT,
        email_template TEXT,
        auto_send BOOLEAN DEFAULT FALSE,
        holiday_calendar TEXT DEFAULT 'use_occasions',
        notes_for_orders TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS stock_categories (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS stock (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        unit TEXT DEFAULT 'pieces',
        quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
        min_threshold DOUBLE PRECISION DEFAULT 10,
        cost_per_unit DOUBLE PRECISION DEFAULT 0,
        supplier TEXT,
        supplier_id INTEGER REFERENCES suppliers(id),
        category TEXT,
        expiry_date DATE,
        track_expiry BOOLEAN DEFAULT FALSE,
        expiry_alert_days INTEGER DEFAULT 7,
        last_restocked TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS stock_batches (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        stock_id INTEGER NOT NULL REFERENCES stock(id) ON DELETE CASCADE,
        batch_number TEXT,
        quantity DOUBLE PRECISION NOT NULL,
        expiry_date DATE,
        cost_per_unit DOUBLE PRECISION,
        received_date DATE DEFAULT CURRENT_DATE
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_ingredients (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        stock_id INTEGER NOT NULL REFERENCES stock(id) ON DELETE CASCADE,
        quantity_required DOUBLE PRECISION NOT NULL DEFAULT 1
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS stock_transactions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        stock_id INTEGER NOT NULL REFERENCES stock(id),
        quantity_change DOUBLE PRECISION NOT NULL,
        quantity_before DOUBLE PRECISION,
        quantity_after DOUBLE PRECISION,
        transaction_type TEXT NOT NULL,
        reason_code TEXT,
        reference_id INTEGER,
        user_id INTEGER REFERENCES users(id),
        cost_at_transaction DOUBLE PRECISION,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 7. KITCHEN TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS print_stations (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        station_type TEXT DEFAULT 'kitchen',
        printer_type TEXT DEFAULT 'screen',
        printer_ip TEXT,
        printer_port INTEGER DEFAULT 9100,
        is_active BOOLEAN DEFAULT TRUE,
        print_header TEXT,
        display_order INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS print_station_categories (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        station_id INTEGER NOT NULL REFERENCES print_stations(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
        UNIQUE(station_id, category_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS print_jobs (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        station_id INTEGER NOT NULL REFERENCES print_stations(id),
        course_id INTEGER REFERENCES courses(id),
        status TEXT DEFAULT 'pending',
        docket_content TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        printed_at TIMESTAMPTZ,
        retry_count INTEGER DEFAULT 0
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS kitchen_stations (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        color TEXT,
        print_station_id INTEGER REFERENCES print_stations(id),
        display_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS kitchen_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        category TEXT,
        item_type TEXT NOT NULL DEFAULT 'purchased',
        unit TEXT DEFAULT 'each',
        quantity_on_hand DOUBLE PRECISION DEFAULT 0,
        min_threshold DOUBLE PRECISION DEFAULT 0,
        par_level DOUBLE PRECISION DEFAULT 0,
        track_inventory BOOLEAN DEFAULT TRUE,
        cost_per_unit DOUBLE PRECISION DEFAULT 0,
        supplier_id INTEGER REFERENCES suppliers(id),
        barcode TEXT,
        lead_time_days INTEGER DEFAULT 7,
        yield_quantity DOUBLE PRECISION DEFAULT 1,
        yield_unit TEXT,
        yield_loss_pct DOUBLE PRECISION DEFAULT 0,
        prep_time_mins INTEGER,
        station_id INTEGER REFERENCES kitchen_stations(id),
        shelf_life_hours INTEGER,
        difficulty TEXT DEFAULT 'medium',
        instructions TEXT,
        chef_notes TEXT,
        allergens TEXT,
        image_url TEXT,
        computed_cost_per_unit DOUBLE PRECISION,
        cost_last_calculated_at TIMESTAMPTZ,
        track_expiry BOOLEAN DEFAULT FALSE,
        expiry_date DATE,
        expiry_alert_days INTEGER DEFAULT 7,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS kitchen_item_bom (
        id SERIAL PRIMARY KEY,
        parent_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE CASCADE,
        child_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE RESTRICT,
        quantity DOUBLE PRECISION NOT NULL,
        unit TEXT,
        sort_order INTEGER DEFAULT 0,
        notes TEXT,
        is_optional BOOLEAN DEFAULT FALSE,
        waste_factor DOUBLE PRECISION DEFAULT 0,
        UNIQUE(parent_id, child_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_components (
        id SERIAL PRIMARY KEY,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE RESTRICT,
        quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
        UNIQUE(menu_item_id, kitchen_item_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS inventory_transactions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id),
        quantity_change DOUBLE PRECISION NOT NULL,
        quantity_before DOUBLE PRECISION,
        quantity_after DOUBLE PRECISION,
        transaction_type TEXT NOT NULL,
        reason_code TEXT,
        reference_id INTEGER,
        reference_type TEXT,
        user_id INTEGER REFERENCES users(id),
        cost_at_transaction DOUBLE PRECISION,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS kitchen_item_batches (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE CASCADE,
        batch_number TEXT,
        quantity DOUBLE PRECISION NOT NULL,
        expiry_date DATE,
        cost_per_unit DOUBLE PRECISION,
        produced_date TIMESTAMPTZ DEFAULT NOW(),
        received_date TIMESTAMPTZ,
        produced_by INTEGER REFERENCES users(id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS recipes (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        name TEXT NOT NULL,
        description TEXT,
        category TEXT,
        yield_quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
        yield_unit TEXT NOT NULL DEFAULT 'portion',
        prep_time_mins INTEGER,
        cost_per_yield DOUBLE PRECISION,
        station_id INTEGER REFERENCES kitchen_stations(id),
        image_url TEXT,
        instructions TEXT,
        chef_notes TEXT,
        allergens TEXT,
        difficulty TEXT DEFAULT 'medium',
        shelf_life_hours INTEGER,
        par_level DOUBLE PRECISION,
        par_unit TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS recipe_ingredients (
        id SERIAL PRIMARY KEY,
        recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        stock_id INTEGER REFERENCES stock(id),
        sub_recipe_id INTEGER REFERENCES recipes(id),
        quantity DOUBLE PRECISION NOT NULL,
        unit TEXT,
        notes TEXT,
        sort_order INTEGER DEFAULT 0
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS menu_item_recipes (
        id SERIAL PRIMARY KEY,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        recipe_id INTEGER NOT NULL REFERENCES recipes(id),
        quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
        UNIQUE(menu_item_id, recipe_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS prep_lists (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        prep_date TEXT NOT NULL,
        sales_date TEXT,
        status TEXT DEFAULT 'draft',
        created_by INTEGER REFERENCES users(id),
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS prep_list_items (
        id SERIAL PRIMARY KEY,
        prep_list_id INTEGER NOT NULL REFERENCES prep_lists(id) ON DELETE CASCADE,
        recipe_id INTEGER REFERENCES recipes(id),
        stock_id INTEGER REFERENCES stock(id),
        kitchen_item_id INTEGER REFERENCES kitchen_items(id),
        item_name TEXT NOT NULL,
        quantity_required DOUBLE PRECISION NOT NULL,
        quantity_prepped DOUBLE PRECISION DEFAULT 0,
        unit TEXT,
        assigned_to INTEGER REFERENCES users(id),
        station_id INTEGER REFERENCES kitchen_stations(id),
        par_level DOUBLE PRECISION,
        current_on_hand DOUBLE PRECISION DEFAULT 0,
        priority INTEGER DEFAULT 0,
        status TEXT DEFAULT 'pending',
        notes TEXT,
        sort_order INTEGER DEFAULT 0,
        completed_at TIMESTAMPTZ,
        completed_by INTEGER REFERENCES users(id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS waste_log (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        stock_id INTEGER REFERENCES stock(id),
        recipe_id INTEGER REFERENCES recipes(id),
        kitchen_item_id INTEGER REFERENCES kitchen_items(id),
        quantity DOUBLE PRECISION NOT NULL,
        unit TEXT,
        cost_amount DOUBLE PRECISION,
        reason TEXT NOT NULL,
        station_id INTEGER REFERENCES kitchen_stations(id),
        logged_by INTEGER NOT NULL REFERENCES users(id),
        logged_at TIMESTAMPTZ DEFAULT NOW(),
        notes TEXT,
        shift_date TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS prep_counts (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        recipe_id INTEGER NOT NULL REFERENCES recipes(id),
        count_date TEXT NOT NULL,
        quantity_on_hand DOUBLE PRECISION NOT NULL,
        unit TEXT,
        counted_by INTEGER REFERENCES users(id),
        counted_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS par_level_schedules (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL,
        par_level DOUBLE PRECISION NOT NULL,
        min_prep DOUBLE PRECISION DEFAULT 0,
        max_prep DOUBLE PRECISION,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(kitchen_item_id, day_of_week)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS special_occasions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        name TEXT NOT NULL,
        occasion_type TEXT NOT NULL DEFAULT 'holiday',
        start_date DATE NOT NULL,
        end_date DATE,
        par_multiplier DOUBLE PRECISION DEFAULT 1.0,
        is_recurring BOOLEAN DEFAULT FALSE,
        recurrence_rule TEXT,
        color TEXT,
        notes TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS occasion_par_overrides (
        id SERIAL PRIMARY KEY,
        occasion_id INTEGER NOT NULL REFERENCES special_occasions(id) ON DELETE CASCADE,
        kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE CASCADE,
        par_multiplier DOUBLE PRECISION,
        fixed_par_level DOUBLE PRECISION,
        notes TEXT,
        UNIQUE(occasion_id, kitchen_item_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS sales_day_patterns (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL,
        avg_daily_qty DOUBLE PRECISION DEFAULT 0,
        median_daily_qty DOUBLE PRECISION DEFAULT 0,
        max_daily_qty DOUBLE PRECISION DEFAULT 0,
        p75_daily_qty DOUBLE PRECISION DEFAULT 0,
        sample_weeks INTEGER DEFAULT 0,
        last_computed_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(tenant_id, kitchen_item_id, day_of_week)
      )
    `);

    // =====================================================================
    // 8. TABLE / RESERVATION TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS restaurant_areas (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        display_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS restaurant_tables (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        area_id INTEGER REFERENCES restaurant_areas(id) ON DELETE SET NULL,
        table_number TEXT NOT NULL,
        capacity INTEGER DEFAULT 4,
        shape TEXT DEFAULT 'square',
        pos_x DOUBLE PRECISION DEFAULT 0,
        pos_y DOUBLE PRECISION DEFAULT 0,
        width DOUBLE PRECISION DEFAULT 80,
        height DOUBLE PRECISION DEFAULT 80,
        status TEXT DEFAULT 'available',
        current_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
        current_covers INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS reservations (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        table_id INTEGER REFERENCES restaurant_tables(id) ON DELETE SET NULL,
        customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
        customer_name TEXT NOT NULL,
        customer_phone TEXT,
        party_size INTEGER DEFAULT 2,
        reservation_date TEXT NOT NULL,
        reservation_time TEXT NOT NULL,
        duration_minutes INTEGER DEFAULT 90,
        status TEXT DEFAULT 'confirmed',
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS table_sessions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        table_id INTEGER NOT NULL REFERENCES restaurant_tables(id),
        order_id INTEGER REFERENCES orders(id),
        covers INTEGER DEFAULT 0,
        opened_at TIMESTAMPTZ DEFAULT NOW(),
        closed_at TIMESTAMPTZ,
        seated_at TIMESTAMPTZ
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS table_transfers (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id),
        from_table_id INTEGER REFERENCES restaurant_tables(id),
        to_table_id INTEGER NOT NULL REFERENCES restaurant_tables(id),
        transferred_by INTEGER NOT NULL REFERENCES users(id),
        reason TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS waitlist (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_name TEXT NOT NULL,
        customer_phone TEXT,
        party_size INTEGER NOT NULL,
        estimated_wait INTEGER,
        status TEXT DEFAULT 'waiting',
        added_at TIMESTAMPTZ DEFAULT NOW(),
        seated_at TIMESTAMPTZ,
        notes TEXT
      )
    `);

    // =====================================================================
    // 9. CUSTOMER TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customers (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        address TEXT,
        password_hash TEXT,
        total_orders INTEGER DEFAULT 0,
        total_spent DOUBLE PRECISION DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS loyalty_points (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        points_balance INTEGER DEFAULT 0,
        tier TEXT DEFAULT 'Bronze',
        total_points_earned INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(customer_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS loyalty_transactions (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        points_change INTEGER NOT NULL,
        transaction_type TEXT NOT NULL,
        order_id INTEGER REFERENCES orders(id),
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customer_saved_addresses (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        address TEXT NOT NULL,
        city TEXT,
        postcode TEXT,
        is_default BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customer_favorites (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(customer_id, menu_item_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customer_segments (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        criteria_json JSONB,
        auto_update BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customer_preferences (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_id INTEGER NOT NULL REFERENCES customers(id),
        preference_key TEXT NOT NULL,
        preference_value TEXT
      )
    `);

    // =====================================================================
    // 10. TERMINAL TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS terminals (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        terminal_code TEXT UNIQUE NOT NULL,
        terminal_name TEXT NOT NULL,
        device_id TEXT UNIQUE,
        device_type TEXT DEFAULT 'browser',
        location TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        last_seen_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS terminal_sessions (
        id SERIAL PRIMARY KEY,
        terminal_id INTEGER NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        shift_id INTEGER,
        logged_in_at TIMESTAMPTZ DEFAULT NOW(),
        logged_out_at TIMESTAMPTZ,
        ip_address TEXT,
        user_agent TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS terminal_activity (
        id SERIAL PRIMARY KEY,
        terminal_id INTEGER NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        resource_type TEXT,
        resource_id INTEGER,
        details_json JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS offline_sync_queue (
        id SERIAL PRIMARY KEY,
        terminal_id INTEGER NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        table_name TEXT NOT NULL,
        row_id INTEGER NOT NULL,
        operation TEXT NOT NULL,
        payload JSONB NOT NULL,
        status TEXT DEFAULT 'pending',
        retry_count INTEGER DEFAULT 0,
        error_message TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        processed_at TIMESTAMPTZ
      )
    `);

    // =====================================================================
    // 11. STAFF TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS shifts (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        opened_at TIMESTAMPTZ DEFAULT NOW(),
        closed_at TIMESTAMPTZ,
        opening_float DOUBLE PRECISION NOT NULL DEFAULT 0,
        closing_cash DOUBLE PRECISION,
        expected_cash DOUBLE PRECISION,
        cash_difference DOUBLE PRECISION,
        status TEXT DEFAULT 'open',
        notes TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS cash_movements (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        shift_id INTEGER NOT NULL REFERENCES shifts(id),
        type TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        reason TEXT,
        user_id INTEGER NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS schedules (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        shift_date DATE NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        break_minutes INTEGER DEFAULT 0,
        role TEXT,
        status TEXT DEFAULT 'scheduled',
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS availability (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        day_of_week INTEGER NOT NULL,
        available_from TEXT,
        available_to TEXT,
        is_available BOOLEAN DEFAULT TRUE
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS clock_events (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        event_type TEXT NOT NULL,
        timestamp TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS user_activity (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        user_id INTEGER REFERENCES users(id),
        action TEXT,
        details TEXT,
        ip_address TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 12. DELIVERY TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS delivery_zones (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        postcodes TEXT NOT NULL,
        base_fee DOUBLE PRECISION DEFAULT 0,
        per_km_fee DOUBLE PRECISION DEFAULT 0,
        min_order_amount DOUBLE PRECISION DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS deliveries (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        order_id INTEGER NOT NULL REFERENCES orders(id),
        delivery_address TEXT NOT NULL,
        delivery_fee DOUBLE PRECISION DEFAULT 0,
        estimated_time INTEGER,
        driver_id INTEGER REFERENCES users(id),
        driver_name TEXT,
        zone_id INTEGER REFERENCES delivery_zones(id),
        status TEXT DEFAULT 'pending',
        assigned_at TIMESTAMPTZ,
        picked_up_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 13. MARKETPLACE TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS consumer_users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        phone TEXT,
        first_name TEXT,
        last_name TEXT,
        avatar_url TEXT,
        wallet_balance_cents INTEGER DEFAULT 0,
        total_points INTEGER DEFAULT 0,
        preferred_suburb TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS marketplace_vendors (
        id SERIAL PRIMARY KEY,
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
        lat DOUBLE PRECISION,
        lng DOUBLE PRECISION,
        phone TEXT,
        website TEXT,
        email TEXT NOT NULL,
        password_hash TEXT,
        status TEXT DEFAULT 'pending',
        approval_notes TEXT,
        approved_by INTEGER REFERENCES super_admins(id),
        approved_at TIMESTAMPTZ,
        stripe_account_id TEXT,
        commission_rate DOUBLE PRECISION DEFAULT 0.10,
        plan TEXT DEFAULT 'marketplace_free',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS vendor_listings (
        id SERIAL PRIMARY KEY,
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id) ON DELETE CASCADE,
        tenant_id INTEGER REFERENCES tenants(id),
        title TEXT NOT NULL,
        description TEXT,
        price_cents INTEGER NOT NULL,
        original_price_cents INTEGER,
        image_url TEXT,
        category TEXT,
        dietary_tags TEXT,
        is_available BOOLEAN DEFAULT TRUE,
        sort_order INTEGER DEFAULT 0,
        source TEXT DEFAULT 'manual',
        pos_menu_item_id INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS vendor_offers (
        id SERIAL PRIMARY KEY,
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        offer_type TEXT NOT NULL,
        value DOUBLE PRECISION NOT NULL,
        min_spend_cents INTEGER DEFAULT 0,
        max_uses_total INTEGER,
        max_uses_per_consumer INTEGER DEFAULT 1,
        valid_from TIMESTAMPTZ,
        valid_until TIMESTAMPTZ,
        days_of_week TEXT,
        time_from TEXT,
        time_until TEXT,
        status TEXT DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS consumer_wallet_txns (
        id SERIAL PRIMARY KEY,
        consumer_id INTEGER NOT NULL REFERENCES consumer_users(id) ON DELETE CASCADE,
        vendor_id INTEGER REFERENCES marketplace_vendors(id),
        type TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        balance_after_cents INTEGER NOT NULL,
        reference_id TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS offer_redemptions (
        id SERIAL PRIMARY KEY,
        offer_id INTEGER NOT NULL REFERENCES vendor_offers(id),
        consumer_id INTEGER NOT NULL REFERENCES consumer_users(id),
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id),
        redemption_code TEXT UNIQUE NOT NULL,
        discount_cents INTEGER NOT NULL,
        status TEXT DEFAULT 'pending',
        used_at TIMESTAMPTZ,
        pos_order_id TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS wallet_accounts (
        id SERIAL PRIMARY KEY,
        consumer_id INTEGER NOT NULL UNIQUE REFERENCES consumer_users(id) ON DELETE CASCADE,
        currency TEXT DEFAULT 'AUD',
        balance_cents INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS referral_codes (
        id SERIAL PRIMARY KEY,
        consumer_id INTEGER NOT NULL REFERENCES consumer_users(id) ON DELETE CASCADE,
        code TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS referral_uses (
        id SERIAL PRIMARY KEY,
        referral_code_id INTEGER NOT NULL REFERENCES referral_codes(id),
        referred_consumer_id INTEGER NOT NULL REFERENCES consumer_users(id),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(referral_code_id, referred_consumer_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS marketplace_sync_log (
        id SERIAL PRIMARY KEY,
        vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id),
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        sync_type TEXT NOT NULL,
        records_synced INTEGER DEFAULT 0,
        errors TEXT,
        synced_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 14. INVOICE TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS invoices (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        filename TEXT NOT NULL,
        original_name TEXT,
        file_path TEXT,
        ocr_text TEXT,
        ocr_confidence DOUBLE PRECISION,
        processed_at TIMESTAMPTZ DEFAULT NOW(),
        status TEXT DEFAULT 'pending',
        supplier_id INTEGER REFERENCES suppliers(id),
        total_amount DOUBLE PRECISION,
        invoice_date TEXT,
        is_duplicate BOOLEAN DEFAULT FALSE,
        duplicate_of INTEGER REFERENCES invoices(id),
        validation_status TEXT DEFAULT 'pending',
        validation_errors TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS invoice_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        quantity DOUBLE PRECISION DEFAULT 1,
        unit_price DOUBLE PRECISION DEFAULT 0,
        total_price DOUBLE PRECISION DEFAULT 0,
        stock_id INTEGER REFERENCES stock(id),
        kitchen_item_id INTEGER REFERENCES kitchen_items(id),
        matched_at TIMESTAMPTZ
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customer_invoices (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        customer_id INTEGER NOT NULL REFERENCES customers(id),
        order_id INTEGER REFERENCES orders(id),
        invoice_number TEXT NOT NULL,
        subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
        tax_amount DOUBLE PRECISION DEFAULT 0,
        total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        status TEXT DEFAULT 'draft',
        due_date DATE,
        paid_at TIMESTAMPTZ,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS customer_invoice_items (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        invoice_id INTEGER NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        quantity DOUBLE PRECISION DEFAULT 1,
        unit_price DOUBLE PRECISION DEFAULT 0,
        total_price DOUBLE PRECISION DEFAULT 0
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS invoice_approvals (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        approved_by INTEGER NOT NULL REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 15. PURCHASE ORDER TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS purchase_orders (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
        po_number TEXT,
        status TEXT DEFAULT 'draft',
        auto_generated BOOLEAN DEFAULT FALSE,
        created_by INTEGER REFERENCES users(id),
        total_amount DOUBLE PRECISION DEFAULT 0,
        notes TEXT,
        expected_delivery TEXT,
        sent_at TIMESTAMPTZ,
        sent_method TEXT,
        received_at TIMESTAMPTZ,
        reconciled_at TIMESTAMPTZ,
        amended_from_po_id INTEGER,
        amendment_count INTEGER DEFAULT 0,
        actual_total_amount DOUBLE PRECISION,
        delivery_date DATE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS purchase_order_items (
        id SERIAL PRIMARY KEY,
        po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
        stock_id INTEGER REFERENCES stock(id),
        kitchen_item_id INTEGER REFERENCES kitchen_items(id),
        quantity_ordered DOUBLE PRECISION NOT NULL,
        unit_price DOUBLE PRECISION DEFAULT 0,
        quantity_received DOUBLE PRECISION DEFAULT 0,
        actual_unit_price DOUBLE PRECISION,
        quantity_short DOUBLE PRECISION DEFAULT 0,
        substitution_notes TEXT,
        variance_amount DOUBLE PRECISION,
        notes TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS purchase_order_status_log (
        id SERIAL PRIMARY KEY,
        po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
        old_status TEXT,
        new_status TEXT NOT NULL,
        changed_by INTEGER REFERENCES users(id),
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS purchase_order_amendments (
        id SERIAL PRIMARY KEY,
        po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
        amendment_number INTEGER DEFAULT 1,
        changes_json JSONB,
        reason TEXT,
        created_by INTEGER REFERENCES users(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 16. SYSTEM TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS support_tickets (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        category TEXT,
        priority TEXT DEFAULT 'medium',
        status TEXT DEFAULT 'open',
        assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolution_notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        resolved_at TIMESTAMPTZ
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS system_health_metrics (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
        metric_type TEXT NOT NULL,
        metric_value DOUBLE PRECISION NOT NULL,
        threshold_warning DOUBLE PRECISION,
        threshold_critical DOUBLE PRECISION,
        status TEXT,
        recorded_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS system_alerts (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
        alert_type TEXT NOT NULL,
        severity TEXT DEFAULT 'warning',
        title TEXT NOT NULL,
        message TEXT,
        resolved BOOLEAN DEFAULT FALSE,
        resolved_at TIMESTAMPTZ,
        resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS super_admin_audit_logs (
        id SERIAL PRIMARY KEY,
        admin_user_id INTEGER NOT NULL REFERENCES super_admins(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        resource_type TEXT,
        resource_id INTEGER,
        details_json JSONB,
        ip_address TEXT,
        user_agent TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS announcements (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        target_type TEXT DEFAULT 'all',
        target_filter TEXT,
        scheduled_at TIMESTAMPTZ,
        published_at TIMESTAMPTZ,
        created_by INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS announcement_reads (
        id SERIAL PRIMARY KEY,
        announcement_id INTEGER NOT NULL REFERENCES announcements(id),
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        read_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(announcement_id, tenant_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_by INTEGER,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS restaurant_settings (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        key TEXT NOT NULL,
        value TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(tenant_id, key)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS locations (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        address TEXT,
        phone TEXT,
        tax_rate DOUBLE PRECISION DEFAULT 15,
        currency TEXT DEFAULT 'NZD',
        timezone TEXT DEFAULT 'Pacific/Auckland',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 17. SYNC TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS device_sync_state (
        id SERIAL PRIMARY KEY,
        device_id TEXT NOT NULL,
        table_name TEXT NOT NULL,
        last_sync_version INTEGER NOT NULL DEFAULT 0,
        last_sync_at TIMESTAMPTZ,
        tenant_id INTEGER REFERENCES tenants(id),
        UNIQUE(device_id, table_name, tenant_id)
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS sync_change_log (
        id SERIAL PRIMARY KEY,
        table_name TEXT NOT NULL,
        row_id INTEGER NOT NULL,
        operation TEXT NOT NULL,
        changed_columns TEXT,
        old_values JSONB,
        new_values JSONB,
        sync_version INTEGER NOT NULL,
        device_id TEXT,
        user_id INTEGER,
        tenant_id INTEGER REFERENCES tenants(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS sync_conflicts (
        id SERIAL PRIMARY KEY,
        table_name TEXT NOT NULL,
        row_id INTEGER NOT NULL,
        server_version JSONB,
        client_version JSONB,
        device_id TEXT NOT NULL,
        resolution TEXT,
        resolved_at TIMESTAMPTZ,
        tenant_id INTEGER REFERENCES tenants(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS sync_version_counter (
        id SERIAL PRIMARY KEY,
        table_name TEXT NOT NULL,
        current_version INTEGER NOT NULL DEFAULT 0,
        tenant_id INTEGER REFERENCES tenants(id),
        UNIQUE(table_name, tenant_id)
      )
    `);

    // =====================================================================
    // 18. CHECKLIST TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS checklist_templates (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'custom',
        role_assignments TEXT,
        description TEXT,
        frequency TEXT DEFAULT 'daily',
        recurrence_config JSONB,
        assign_mode TEXT DEFAULT 'all_staff',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS checklist_template_items (
        id SERIAL PRIMARY KEY,
        template_id INTEGER NOT NULL REFERENCES checklist_templates(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        description TEXT,
        category TEXT,
        is_critical BOOLEAN DEFAULT FALSE,
        sort_order INTEGER DEFAULT 0
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS checklist_instances (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        template_id INTEGER NOT NULL REFERENCES checklist_templates(id),
        instance_date TEXT NOT NULL,
        type TEXT NOT NULL,
        assigned_to INTEGER REFERENCES users(id),
        status TEXT DEFAULT 'pending',
        completed_at TIMESTAMPTZ,
        approved_by INTEGER REFERENCES users(id),
        approved_at TIMESTAMPTZ,
        critical_acknowledged BOOLEAN DEFAULT FALSE,
        auto_generated BOOLEAN DEFAULT FALSE,
        source_schedule_id INTEGER,
        notes TEXT
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS checklist_instance_items (
        id SERIAL PRIMARY KEY,
        instance_id INTEGER NOT NULL REFERENCES checklist_instances(id) ON DELETE CASCADE,
        template_item_id INTEGER,
        label TEXT NOT NULL,
        category TEXT,
        is_critical BOOLEAN DEFAULT FALSE,
        completed BOOLEAN DEFAULT FALSE,
        completed_by INTEGER REFERENCES users(id),
        completed_at TIMESTAMPTZ,
        notes TEXT,
        sort_order INTEGER DEFAULT 0
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS checklist_generation_log (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        generated_by INTEGER,
        trigger_type TEXT NOT NULL,
        date_range_start TEXT NOT NULL,
        date_range_end TEXT NOT NULL,
        instances_created INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 19. CAMPAIGN TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS campaigns (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        name TEXT NOT NULL,
        type TEXT DEFAULT 'email',
        segment_id INTEGER REFERENCES customer_segments(id),
        subject TEXT,
        body TEXT,
        scheduled_at TIMESTAMPTZ,
        sent_at TIMESTAMPTZ,
        status TEXT DEFAULT 'draft',
        created_by INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // 20. API / INTEGRATION TABLES
    // =====================================================================

    await exec(db, `
      CREATE TABLE IF NOT EXISTS api_keys (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        key_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        permissions TEXT,
        rate_limit INTEGER DEFAULT 100,
        created_by INTEGER,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await exec(db, `
      CREATE TABLE IF NOT EXISTS webhooks (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES tenants(id),
        url TEXT NOT NULL,
        events TEXT NOT NULL,
        secret TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_by INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // =====================================================================
    // Add foreign key constraints for orders that reference tables created later
    // =====================================================================

    // These ALTER TABLEs add FK constraints for cross-references
    // that couldn't be declared inline due to creation order.
    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_orders_customer'
        ) THEN
          ALTER TABLE orders ADD CONSTRAINT fk_orders_customer
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
        END IF;
      END $$
    `);

    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_orders_table'
        ) THEN
          ALTER TABLE orders ADD CONSTRAINT fk_orders_table
            FOREIGN KEY (table_id) REFERENCES restaurant_tables(id) ON DELETE SET NULL;
        END IF;
      END $$
    `);

    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_orders_discount'
        ) THEN
          ALTER TABLE orders ADD CONSTRAINT fk_orders_discount
            FOREIGN KEY (discount_id) REFERENCES discounts(id) ON DELETE SET NULL;
        END IF;
      END $$
    `);

    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_orders_waiter'
        ) THEN
          ALTER TABLE orders ADD CONSTRAINT fk_orders_waiter
            FOREIGN KEY (waiter_id) REFERENCES users(id) ON DELETE SET NULL;
        END IF;
      END $$
    `);

    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_users_role'
        ) THEN
          ALTER TABLE users ADD CONSTRAINT fk_users_role
            FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL;
        END IF;
      END $$
    `);

    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_order_locks_terminal'
        ) THEN
          ALTER TABLE order_locks ADD CONSTRAINT fk_order_locks_terminal
            FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE;
        END IF;
      END $$
    `);

    await exec(db, `
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'fk_group_orders_table'
        ) THEN
          ALTER TABLE group_orders ADD CONSTRAINT fk_group_orders_table
            FOREIGN KEY (table_id) REFERENCES restaurant_tables(id) ON DELETE SET NULL;
        END IF;
      END $$
    `);

    // Add comments on tables for documentation
    await exec(db, `COMMENT ON TABLE tenants IS 'Root multi-tenant table — every restaurant is one tenant'`);
    await exec(db, `COMMENT ON TABLE kitchen_items IS 'Unified BOM model: purchased (raw), produced (prep), phantom (assembly pass-through)'`);
    await exec(db, `COMMENT ON TABLE kitchen_item_bom IS 'Bill of Materials linking parent kitchen items to children'`);
    await exec(db, `COMMENT ON TABLE sync_change_log IS 'Append-only ledger of row changes for offline-first sync'`);
    await exec(db, `COMMENT ON TABLE sync_version_counter IS 'Monotonically increasing per-table version for sync protocol'`);
    await exec(db, `COMMENT ON TABLE par_level_schedules IS 'Day-of-week par level overrides for kitchen items'`);
    await exec(db, `COMMENT ON TABLE special_occasions IS 'Holidays/events that affect prep demand via par_multiplier'`);
  },

  async down(db: any): Promise<void> {
    // Drop in reverse dependency order
    const tables = [
      'sales_day_patterns', 'occasion_par_overrides', 'special_occasions',
      'par_level_schedules', 'kitchen_item_batches', 'inventory_transactions',
      'menu_item_components', 'kitchen_item_bom', 'kitchen_items',
      'checklist_generation_log', 'checklist_instance_items', 'checklist_instances',
      'checklist_template_items', 'checklist_templates',
      'purchase_order_amendments', 'purchase_order_status_log',
      'purchase_order_items', 'purchase_orders',
      'prep_counts', 'waste_log', 'prep_list_items', 'prep_lists',
      'menu_item_recipes', 'recipe_ingredients', 'recipes', 'kitchen_stations',
      'marketplace_sync_log', 'referral_uses', 'referral_codes',
      'wallet_accounts', 'offer_redemptions', 'consumer_wallet_txns',
      'vendor_offers', 'vendor_listings', 'marketplace_vendors', 'consumer_users',
      'webhooks', 'api_keys', 'campaigns', 'customer_preferences',
      'customer_segments', 'locations', 'clock_events', 'availability',
      'schedules', 'invoice_approvals', 'customer_invoice_items',
      'customer_invoices', 'invoice_items', 'invoices',
      'held_order_items', 'held_orders', 'waitlist',
      'gift_card_transactions', 'gift_cards', 'deliveries', 'delivery_zones',
      'table_transfers', 'order_split_items', 'order_splits',
      'cash_movements', 'shifts', 'refund_items', 'refunds',
      'discounts', 'customer_favorites', 'customer_saved_addresses',
      'loyalty_transactions', 'loyalty_points', 'customers',
      'user_activity', 'offline_sync_queue', 'terminal_activity',
      'terminal_sessions', 'terminals', 'order_locks',
      'group_order_items', 'group_orders',
      'print_jobs', 'print_station_categories', 'print_stations',
      'order_courses', 'order_item_modifiers', 'order_items', 'orders',
      'payments', 'stock_transactions', 'menu_item_ingredients',
      'stock_batches', 'stock', 'stock_categories',
      'daily_specials', 'menu_item_recommendations',
      'combo_meal_items', 'combo_meals', 'courses',
      'menu_item_modifier_groups', 'menu_item_tags', 'dietary_tags',
      'menu_bundle_items', 'menu_bundles',
      'menu_item_modifiers', 'modifiers', 'modifier_groups',
      'menu_categories', 'menu_items',
      'announcement_reads', 'announcements', 'platform_settings',
      'restaurant_settings',
      'system_alerts', 'super_admin_audit_logs',
      'system_health_metrics', 'support_tickets',
      'sync_version_counter', 'sync_conflicts', 'sync_change_log',
      'device_sync_state',
      'tenant_notes', 'tenant_feature_overrides',
      'tenant_databases', 'tenant_usage', 'tenant_users',
      'subscriptions', 'user_permissions', 'role_permissions',
      'roles', 'tenants', 'super_admins', 'permissions', 'users',
    ];

    for (const table of tables) {
      await exec(db, `DROP TABLE IF EXISTS ${table} CASCADE`);
    }
  },
};
