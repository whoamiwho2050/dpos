-- =============================================================================
-- TKawa POS — PostgreSQL Production Schema (Golden File)
-- =============================================================================
--
-- This file creates the complete PostgreSQL schema from scratch.
-- Run against a fresh database: psql -f pg-schema.sql tkawa
--
-- Includes: tables, indexes, RLS policies, triggers, partitioning, comments.
-- Generated from schema.js (90+ tables) + migrations 012-016.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. CORE AUTH TABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS permissions (
  id SERIAL PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);
COMMENT ON TABLE super_admins IS 'Platform-level administrators with cross-tenant access';

-- =============================================================================
-- 2. MULTI-TENANT TABLES
-- =============================================================================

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
);
COMMENT ON TABLE tenants IS 'Root multi-tenant table — every restaurant is one tenant';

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
);

CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  UNIQUE(role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_permissions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  grant_type TEXT NOT NULL DEFAULT 'grant',
  UNIQUE(user_id, permission_id)
);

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
);

CREATE TABLE IF NOT EXISTS tenant_users (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT,
  is_owner BOOLEAN DEFAULT FALSE,
  invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS tenant_usage (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  period TEXT NOT NULL,
  value INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tenant_id, metric, period)
);

CREATE TABLE IF NOT EXISTS tenant_databases (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  database_path TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

CREATE TABLE IF NOT EXISTS tenant_notes (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  admin_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  is_pinned BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 3. MENU TABLES
-- =============================================================================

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
);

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
);

CREATE TABLE IF NOT EXISTS modifier_groups (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  display_order INTEGER DEFAULT 0,
  is_required BOOLEAN DEFAULT FALSE,
  min_selections INTEGER DEFAULT 0,
  max_selections INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

CREATE TABLE IF NOT EXISTS menu_item_modifiers (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  modifier_id INTEGER NOT NULL REFERENCES modifiers(id) ON DELETE CASCADE,
  UNIQUE(menu_item_id, modifier_id)
);

CREATE TABLE IF NOT EXISTS menu_item_modifier_groups (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  modifier_group_id INTEGER NOT NULL REFERENCES modifier_groups(id) ON DELETE CASCADE,
  UNIQUE(menu_item_id, modifier_group_id)
);

CREATE TABLE IF NOT EXISTS menu_bundles (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  description TEXT,
  price DOUBLE PRECISION NOT NULL,
  image_url TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_bundle_items (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  bundle_id INTEGER NOT NULL REFERENCES menu_bundles(id) ON DELETE CASCADE,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  quantity INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS menu_item_recommendations (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  recommended_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  recommendation_type TEXT DEFAULT 'frequently_ordered',
  priority INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS daily_specials (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  special_price DOUBLE PRECISION,
  start_time TIME,
  end_time TIME,
  day_of_week INTEGER,
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS dietary_tags (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'dietary',
  icon TEXT,
  color TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_item_tags (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES dietary_tags(id) ON DELETE CASCADE,
  UNIQUE(menu_item_id, tag_id)
);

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
);

CREATE TABLE IF NOT EXISTS combo_meal_items (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  combo_id INTEGER NOT NULL REFERENCES combo_meals(id) ON DELETE CASCADE,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  is_required BOOLEAN DEFAULT TRUE,
  group_name TEXT
);

CREATE TABLE IF NOT EXISTS courses (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  display_order INTEGER DEFAULT 0,
  default_fire_delay_minutes INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 4. ORDER TABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  order_number TEXT NOT NULL,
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
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  -- Sync columns
  _sync_version INTEGER DEFAULT 0,
  _sync_deleted BOOLEAN DEFAULT FALSE,
  _last_modified_at TIMESTAMPTZ DEFAULT NOW(),
  _last_modified_by INTEGER,
  _last_modified_device TEXT
);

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
);

CREATE TABLE IF NOT EXISTS order_item_modifiers (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  modifier_id INTEGER NOT NULL REFERENCES modifiers(id)
);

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
);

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
);

CREATE TABLE IF NOT EXISTS order_split_items (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  split_id INTEGER NOT NULL REFERENCES order_splits(id),
  order_item_id INTEGER NOT NULL REFERENCES order_items(id),
  quantity INTEGER NOT NULL
);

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
);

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
);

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
);

CREATE TABLE IF NOT EXISTS held_order_items (
  id SERIAL PRIMARY KEY,
  held_order_id INTEGER NOT NULL REFERENCES held_orders(id) ON DELETE CASCADE,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
  quantity INTEGER DEFAULT 1,
  price DOUBLE PRECISION NOT NULL,
  modifiers JSONB,
  special_instructions TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 5. PAYMENT TABLES
-- =============================================================================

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
);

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
);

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
);

CREATE TABLE IF NOT EXISTS refund_items (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  refund_id INTEGER NOT NULL REFERENCES refunds(id),
  order_item_id INTEGER NOT NULL REFERENCES order_items(id),
  quantity INTEGER NOT NULL,
  amount DOUBLE PRECISION NOT NULL
);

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
);

CREATE TABLE IF NOT EXISTS gift_card_transactions (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  gift_card_id INTEGER NOT NULL REFERENCES gift_cards(id),
  transaction_type TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  order_id INTEGER REFERENCES orders(id),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 6. STOCK TABLES
-- =============================================================================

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
);

CREATE TABLE IF NOT EXISTS stock_categories (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

CREATE TABLE IF NOT EXISTS stock_batches (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  stock_id INTEGER NOT NULL REFERENCES stock(id) ON DELETE CASCADE,
  batch_number TEXT,
  quantity DOUBLE PRECISION NOT NULL,
  expiry_date DATE,
  cost_per_unit DOUBLE PRECISION,
  received_date DATE DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS menu_item_ingredients (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  stock_id INTEGER NOT NULL REFERENCES stock(id) ON DELETE CASCADE,
  quantity_required DOUBLE PRECISION NOT NULL DEFAULT 1
);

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
);

-- =============================================================================
-- 7. KITCHEN TABLES
-- =============================================================================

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
);

CREATE TABLE IF NOT EXISTS print_station_categories (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  station_id INTEGER NOT NULL REFERENCES print_stations(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
  UNIQUE(station_id, category_id)
);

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
);

CREATE TABLE IF NOT EXISTS kitchen_stations (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  color TEXT,
  print_station_id INTEGER REFERENCES print_stations(id),
  display_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE
);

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
  version INTEGER NOT NULL DEFAULT 1,
  allow_negative_stock BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
COMMENT ON TABLE kitchen_items IS 'Unified BOM model: purchased (raw), produced (prep), phantom (assembly pass-through)';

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
);
COMMENT ON TABLE kitchen_item_bom IS 'Bill of Materials linking parent kitchen items to children';

CREATE TABLE IF NOT EXISTS menu_item_components (
  id SERIAL PRIMARY KEY,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE RESTRICT,
  quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
  UNIQUE(menu_item_id, kitchen_item_id)
);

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
  idempotency_key TEXT,
  group_id TEXT,
  went_negative BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_tx_idempotency
  ON inventory_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;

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
);

CREATE TABLE IF NOT EXISTS inventory_counts (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  status TEXT NOT NULL DEFAULT 'draft',
  scope_type TEXT NOT NULL DEFAULT 'all',
  scope_value TEXT,
  created_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  notes TEXT
);
COMMENT ON TABLE inventory_counts IS 'Physical inventory count sessions for reconciliation';

CREATE TABLE IF NOT EXISTS inventory_count_lines (
  id SERIAL PRIMARY KEY,
  count_id INTEGER NOT NULL REFERENCES inventory_counts(id) ON DELETE CASCADE,
  kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id),
  system_quantity DOUBLE PRECISION NOT NULL,
  counted_quantity DOUBLE PRECISION,
  adjustments_during_count DOUBLE PRECISION DEFAULT 0,
  variance DOUBLE PRECISION,
  variance_pct DOUBLE PRECISION,
  notes TEXT,
  counted_by INTEGER REFERENCES users(id),
  counted_at TIMESTAMPTZ,
  UNIQUE(count_id, kitchen_item_id)
);
COMMENT ON TABLE inventory_count_lines IS 'Per-item lines within a count session';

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
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id SERIAL PRIMARY KEY,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  stock_id INTEGER REFERENCES stock(id),
  sub_recipe_id INTEGER REFERENCES recipes(id),
  quantity DOUBLE PRECISION NOT NULL,
  unit TEXT,
  notes TEXT,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_item_recipes (
  id SERIAL PRIMARY KEY,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id),
  quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
  UNIQUE(menu_item_id, recipe_id)
);

CREATE TABLE IF NOT EXISTS prep_lists (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  prep_date TEXT NOT NULL,
  sales_date TEXT,
  status TEXT DEFAULT 'draft',
  created_by INTEGER REFERENCES users(id),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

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
);

CREATE TABLE IF NOT EXISTS prep_counts (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  recipe_id INTEGER NOT NULL REFERENCES recipes(id),
  count_date TEXT NOT NULL,
  quantity_on_hand DOUBLE PRECISION NOT NULL,
  unit TEXT,
  counted_by INTEGER REFERENCES users(id),
  counted_at TIMESTAMPTZ DEFAULT NOW()
);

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
);
COMMENT ON TABLE par_level_schedules IS 'Day-of-week par level overrides for kitchen items';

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
);
COMMENT ON TABLE special_occasions IS 'Holidays/events that affect prep demand via par_multiplier';

CREATE TABLE IF NOT EXISTS occasion_par_overrides (
  id SERIAL PRIMARY KEY,
  occasion_id INTEGER NOT NULL REFERENCES special_occasions(id) ON DELETE CASCADE,
  kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id) ON DELETE CASCADE,
  par_multiplier DOUBLE PRECISION,
  fixed_par_level DOUBLE PRECISION,
  notes TEXT,
  UNIQUE(occasion_id, kitchen_item_id)
);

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
);

-- =============================================================================
-- 8. TABLE / RESERVATION TABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS restaurant_areas (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  display_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

-- =============================================================================
-- 9. CUSTOMER TABLES
-- =============================================================================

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
);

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
);

CREATE TABLE IF NOT EXISTS table_sessions (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  table_id INTEGER NOT NULL REFERENCES restaurant_tables(id),
  order_id INTEGER REFERENCES orders(id),
  covers INTEGER DEFAULT 0,
  opened_at TIMESTAMPTZ DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  seated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS table_transfers (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  order_id INTEGER NOT NULL REFERENCES orders(id),
  from_table_id INTEGER REFERENCES restaurant_tables(id),
  to_table_id INTEGER NOT NULL REFERENCES restaurant_tables(id),
  transferred_by INTEGER NOT NULL REFERENCES users(id),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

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
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  points_change INTEGER NOT NULL,
  transaction_type TEXT NOT NULL,
  order_id INTEGER REFERENCES orders(id),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

CREATE TABLE IF NOT EXISTS customer_favorites (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(customer_id, menu_item_id)
);

CREATE TABLE IF NOT EXISTS customer_segments (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  name TEXT NOT NULL,
  criteria_json JSONB,
  auto_update BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_preferences (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  preference_key TEXT NOT NULL,
  preference_value TEXT
);

-- =============================================================================
-- 10. TERMINAL TABLES
-- =============================================================================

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
);

CREATE TABLE IF NOT EXISTS terminal_sessions (
  id SERIAL PRIMARY KEY,
  terminal_id INTEGER NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shift_id INTEGER,
  logged_in_at TIMESTAMPTZ DEFAULT NOW(),
  logged_out_at TIMESTAMPTZ,
  ip_address TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS terminal_activity (
  id SERIAL PRIMARY KEY,
  terminal_id INTEGER NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id INTEGER,
  details_json JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_locks (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  terminal_id INTEGER NOT NULL REFERENCES terminals(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  locked_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  UNIQUE(order_id)
);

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
);

-- =============================================================================
-- 11. STAFF TABLES
-- =============================================================================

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
);

CREATE TABLE IF NOT EXISTS cash_movements (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  shift_id INTEGER NOT NULL REFERENCES shifts(id),
  type TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  reason TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

CREATE TABLE IF NOT EXISTS availability (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  day_of_week INTEGER NOT NULL,
  available_from TEXT,
  available_to TEXT,
  is_available BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS clock_events (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  event_type TEXT NOT NULL,
  timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_activity (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  user_id INTEGER REFERENCES users(id),
  action TEXT,
  details TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 12. DELIVERY TABLES
-- =============================================================================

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
);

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
);

-- =============================================================================
-- 13. MARKETPLACE TABLES
-- =============================================================================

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
);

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
);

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
);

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
);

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
);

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
);

CREATE TABLE IF NOT EXISTS wallet_accounts (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER NOT NULL UNIQUE REFERENCES consumer_users(id) ON DELETE CASCADE,
  currency TEXT DEFAULT 'AUD',
  balance_cents INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS referral_codes (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER NOT NULL REFERENCES consumer_users(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS referral_uses (
  id SERIAL PRIMARY KEY,
  referral_code_id INTEGER NOT NULL REFERENCES referral_codes(id),
  referred_consumer_id INTEGER NOT NULL REFERENCES consumer_users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(referral_code_id, referred_consumer_id)
);

CREATE TABLE IF NOT EXISTS marketplace_sync_log (
  id SERIAL PRIMARY KEY,
  vendor_id INTEGER NOT NULL REFERENCES marketplace_vendors(id),
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  sync_type TEXT NOT NULL,
  records_synced INTEGER DEFAULT 0,
  errors TEXT,
  synced_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 14. INVOICE / PURCHASE ORDER TABLES
-- =============================================================================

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
);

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
);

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
);

CREATE TABLE IF NOT EXISTS customer_invoice_items (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  invoice_id INTEGER NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity DOUBLE PRECISION DEFAULT 1,
  unit_price DOUBLE PRECISION DEFAULT 0,
  total_price DOUBLE PRECISION DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoice_approvals (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  approved_by INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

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
);

CREATE TABLE IF NOT EXISTS purchase_order_status_log (
  id SERIAL PRIMARY KEY,
  po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  changed_by INTEGER REFERENCES users(id),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_amendments (
  id SERIAL PRIMARY KEY,
  po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  amendment_number INTEGER DEFAULT 1,
  changes_json JSONB,
  reason TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 15. SYSTEM TABLES
-- =============================================================================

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
);

CREATE TABLE IF NOT EXISTS system_health_metrics (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
  metric_type TEXT NOT NULL,
  metric_value DOUBLE PRECISION NOT NULL,
  threshold_warning DOUBLE PRECISION,
  threshold_critical DOUBLE PRECISION,
  status TEXT,
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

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
);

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
);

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
);

CREATE TABLE IF NOT EXISTS announcement_reads (
  id SERIAL PRIMARY KEY,
  announcement_id INTEGER NOT NULL REFERENCES announcements(id),
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  read_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(announcement_id, tenant_id)
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_by INTEGER,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_settings (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  key TEXT NOT NULL,
  value TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tenant_id, key)
);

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
);

-- =============================================================================
-- 16. SYNC TABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS device_sync_state (
  id SERIAL PRIMARY KEY,
  device_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  last_sync_version INTEGER NOT NULL DEFAULT 0,
  last_sync_at TIMESTAMPTZ,
  tenant_id INTEGER REFERENCES tenants(id),
  UNIQUE(device_id, table_name, tenant_id)
);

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
);
COMMENT ON TABLE sync_change_log IS 'Append-only ledger of row changes for offline-first sync';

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
);

CREATE TABLE IF NOT EXISTS sync_version_counter (
  id SERIAL PRIMARY KEY,
  table_name TEXT NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 0,
  tenant_id INTEGER REFERENCES tenants(id),
  UNIQUE(table_name, tenant_id)
);
COMMENT ON TABLE sync_version_counter IS 'Monotonically increasing per-table version for sync protocol';

-- =============================================================================
-- 17. CHECKLIST TABLES
-- =============================================================================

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
);

CREATE TABLE IF NOT EXISTS checklist_template_items (
  id SERIAL PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES checklist_templates(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  description TEXT,
  category TEXT,
  is_critical BOOLEAN DEFAULT FALSE,
  sort_order INTEGER DEFAULT 0
);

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
);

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
);

CREATE TABLE IF NOT EXISTS checklist_generation_log (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  generated_by INTEGER,
  trigger_type TEXT NOT NULL,
  date_range_start TEXT NOT NULL,
  date_range_end TEXT NOT NULL,
  instances_created INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 18. CAMPAIGN / INTEGRATION TABLES
-- =============================================================================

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
);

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
);

CREATE TABLE IF NOT EXISTS webhooks (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id),
  url TEXT NOT NULL,
  events TEXT NOT NULL,
  secret TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_by INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- DEFERRED FOREIGN KEYS (cross-references created after all tables exist)
-- =============================================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'fk_orders_customer') THEN
    ALTER TABLE orders ADD CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'fk_orders_table') THEN
    ALTER TABLE orders ADD CONSTRAINT fk_orders_table FOREIGN KEY (table_id) REFERENCES restaurant_tables(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'fk_orders_discount') THEN
    ALTER TABLE orders ADD CONSTRAINT fk_orders_discount FOREIGN KEY (discount_id) REFERENCES discounts(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'fk_orders_waiter') THEN
    ALTER TABLE orders ADD CONSTRAINT fk_orders_waiter FOREIGN KEY (waiter_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'fk_users_role') THEN
    ALTER TABLE users ADD CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_name = 'fk_group_orders_table') THEN
    ALTER TABLE group_orders ADD CONSTRAINT fk_group_orders_table FOREIGN KEY (table_id) REFERENCES restaurant_tables(id) ON DELETE SET NULL;
  END IF;
END $$;

-- =============================================================================
-- INDEXES
-- =============================================================================

-- Orders
CREATE INDEX IF NOT EXISTS idx_orders_tenant_created ON orders(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_tenant_status ON orders(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_tenant_type ON orders(tenant_id, order_type);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_table ON orders(table_id) WHERE table_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_pending ON orders(tenant_id) WHERE status IN ('pending', 'preparing', 'ready');

-- Order items
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_menu_item ON order_items(menu_item_id);
CREATE INDEX IF NOT EXISTS idx_order_item_modifiers_item ON order_item_modifiers(order_item_id);

-- Menu items
CREATE INDEX IF NOT EXISTS idx_menu_items_tenant ON menu_items(tenant_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items(tenant_id, category_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_available ON menu_items(tenant_id) WHERE is_available = true;
CREATE INDEX IF NOT EXISTS idx_menu_items_search ON menu_items USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));

-- Payments
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_tenant_created ON payments(tenant_id, created_at DESC);

-- Stock
CREATE INDEX IF NOT EXISTS idx_stock_tenant ON stock(tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_low ON stock(tenant_id) WHERE quantity <= min_threshold;
CREATE INDEX IF NOT EXISTS idx_stock_txn_tenant_created ON stock_transactions(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_txn_stock ON stock_transactions(stock_id);

-- Kitchen items
CREATE INDEX IF NOT EXISTS idx_kitchen_items_tenant ON kitchen_items(tenant_id);
CREATE INDEX IF NOT EXISTS idx_kitchen_items_type ON kitchen_items(tenant_id, item_type);
CREATE INDEX IF NOT EXISTS idx_kitchen_items_low_stock ON kitchen_items(tenant_id) WHERE track_inventory = true AND quantity_on_hand <= min_threshold;
CREATE INDEX IF NOT EXISTS idx_bom_parent ON kitchen_item_bom(parent_id);
CREATE INDEX IF NOT EXISTS idx_bom_child ON kitchen_item_bom(child_id);
CREATE INDEX IF NOT EXISTS idx_menu_item_components_menu ON menu_item_components(menu_item_id);

-- Inventory transactions
CREATE INDEX IF NOT EXISTS idx_inv_txn_item ON inventory_transactions(kitchen_item_id);
CREATE INDEX IF NOT EXISTS idx_inv_txn_tenant_created ON inventory_transactions(tenant_id, created_at DESC);

-- Customers
CREATE INDEX IF NOT EXISTS idx_customers_tenant ON customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(tenant_id, phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_customers_search ON customers USING gin(to_tsvector('english', name || ' ' || COALESCE(email, '') || ' ' || COALESCE(phone, '')));

-- Loyalty
CREATE INDEX IF NOT EXISTS idx_loyalty_points_customer ON loyalty_points(customer_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_txn_customer ON loyalty_transactions(customer_id);

-- Tables
CREATE INDEX IF NOT EXISTS idx_tables_tenant ON restaurant_tables(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tables_available ON restaurant_tables(tenant_id) WHERE status = 'available';
CREATE INDEX IF NOT EXISTS idx_reservations_tenant_date ON reservations(tenant_id, reservation_date);
CREATE INDEX IF NOT EXISTS idx_table_sessions_open ON table_sessions(tenant_id) WHERE closed_at IS NULL;

-- Shifts
CREATE INDEX IF NOT EXISTS idx_shifts_tenant ON shifts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_shifts_open ON shifts(tenant_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_schedules_tenant_date ON schedules(tenant_id, shift_date);

-- Users
CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(tenant_id) WHERE is_active = true;

-- Delivery
CREATE INDEX IF NOT EXISTS idx_deliveries_tenant ON deliveries(tenant_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_order ON deliveries(order_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_active ON deliveries(tenant_id) WHERE status IN ('pending', 'assigned', 'picked_up');

-- Gift cards
CREATE INDEX IF NOT EXISTS idx_gift_cards_number ON gift_cards(card_number);
CREATE INDEX IF NOT EXISTS idx_gift_cards_active ON gift_cards(tenant_id) WHERE is_active = true AND balance > 0;

-- Print jobs
CREATE INDEX IF NOT EXISTS idx_print_jobs_pending ON print_jobs(station_id) WHERE status = 'pending';

-- Invoices
CREATE INDEX IF NOT EXISTS idx_invoices_tenant ON invoices(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(tenant_id, status);

-- Purchase orders
CREATE INDEX IF NOT EXISTS idx_po_tenant ON purchase_orders(tenant_id);
CREATE INDEX IF NOT EXISTS idx_po_supplier ON purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders(tenant_id, status);

-- Prep / waste
CREATE INDEX IF NOT EXISTS idx_prep_lists_tenant_date ON prep_lists(tenant_id, prep_date);
CREATE INDEX IF NOT EXISTS idx_waste_log_tenant ON waste_log(tenant_id, logged_at DESC);

-- Par levels
CREATE INDEX IF NOT EXISTS idx_par_schedules_item ON par_level_schedules(kitchen_item_id);
CREATE INDEX IF NOT EXISTS idx_occasions_tenant ON special_occasions(tenant_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_sales_patterns_item ON sales_day_patterns(kitchen_item_id, day_of_week);

-- Checklists
CREATE INDEX IF NOT EXISTS idx_checklist_templates_tenant ON checklist_templates(tenant_id);
CREATE INDEX IF NOT EXISTS idx_checklist_instances_tenant_date ON checklist_instances(tenant_id, instance_date);

-- Terminals
CREATE INDEX IF NOT EXISTS idx_terminals_tenant ON terminals(tenant_id);
CREATE INDEX IF NOT EXISTS idx_terminal_activity_terminal ON terminal_activity(terminal_id, created_at DESC);

-- Sync
CREATE INDEX IF NOT EXISTS idx_sync_cl_tenant_version ON sync_change_log(tenant_id, sync_version);
CREATE INDEX IF NOT EXISTS idx_sync_cl_table_version ON sync_change_log(table_name, sync_version);
CREATE INDEX IF NOT EXISTS idx_sync_conflicts_unresolved ON sync_conflicts(table_name) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_device_sync_device ON device_sync_state(device_id, table_name);
CREATE INDEX IF NOT EXISTS idx_offline_queue_pending ON offline_sync_queue(terminal_id) WHERE status = 'pending';

-- Multi-tenant admin
CREATE INDEX IF NOT EXISTS idx_tenant_users_tenant ON tenant_users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_users_user ON tenant_users(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe ON subscriptions(stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_support_tickets_open ON support_tickets(tenant_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_audit_logs_admin ON super_admin_audit_logs(admin_user_id, created_at DESC);

-- Marketplace
CREATE INDEX IF NOT EXISTS idx_vendors_status ON marketplace_vendors(status);
CREATE INDEX IF NOT EXISTS idx_vendor_listings_vendor ON vendor_listings(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_listings_available ON vendor_listings(vendor_id) WHERE is_available = true;
CREATE INDEX IF NOT EXISTS idx_consumer_wallet_consumer ON consumer_wallet_txns(consumer_id);

-- Suppliers / discounts
CREATE INDEX IF NOT EXISTS idx_suppliers_tenant ON suppliers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_discounts_tenant ON discounts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_discounts_code ON discounts(code) WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_discounts_active ON discounts(tenant_id) WHERE is_active = true;

-- =============================================================================
-- RLS POLICIES
-- =============================================================================

-- Helper functions
CREATE OR REPLACE FUNCTION set_tenant_context(
  p_tenant_id INTEGER,
  p_is_super_admin BOOLEAN DEFAULT FALSE
) RETURNS VOID AS $$
BEGIN
  PERFORM set_config('app.current_tenant_id', p_tenant_id::TEXT, true);
  PERFORM set_config('app.is_super_admin', p_is_super_admin::TEXT, true);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION clear_tenant_context() RETURNS VOID AS $$
BEGIN
  PERFORM set_config('app.current_tenant_id', '', true);
  PERFORM set_config('app.is_super_admin', 'false', true);
END;
$$ LANGUAGE plpgsql;

-- Enable RLS on all tenant tables
DO $$
DECLARE
  t TEXT;
  tenant_tables TEXT[] := ARRAY[
    'menu_items', 'modifiers', 'menu_item_modifiers', 'menu_bundles',
    'menu_bundle_items', 'menu_item_recommendations', 'daily_specials',
    'group_orders', 'group_order_items', 'stock_categories', 'stock_batches',
    'stock', 'menu_item_ingredients', 'orders', 'order_items',
    'order_item_modifiers', 'stock_transactions', 'payments', 'users',
    'user_activity', 'customers', 'loyalty_points', 'loyalty_transactions',
    'suppliers', 'menu_categories', 'dietary_tags', 'menu_item_tags',
    'modifier_groups', 'menu_item_modifier_groups', 'combo_meals',
    'combo_meal_items', 'courses', 'order_courses', 'print_stations',
    'print_station_categories', 'print_jobs', 'restaurant_areas',
    'restaurant_tables', 'reservations', 'table_sessions',
    'customer_saved_addresses', 'customer_favorites', 'delivery_zones',
    'discounts', 'refunds', 'refund_items', 'roles', 'shifts',
    'cash_movements', 'order_splits', 'order_split_items',
    'table_transfers', 'deliveries', 'gift_cards', 'gift_card_transactions',
    'waitlist', 'held_orders', 'schedules', 'availability', 'clock_events',
    'locations', 'customer_segments', 'campaigns', 'customer_preferences',
    'api_keys', 'webhooks', 'restaurant_settings', 'invoices',
    'invoice_items', 'customer_invoices', 'customer_invoice_items',
    'invoice_approvals', 'kitchen_items', 'kitchen_stations', 'recipes',
    'prep_lists', 'waste_log', 'prep_counts', 'kitchen_item_batches',
    'inventory_transactions', 'par_level_schedules', 'special_occasions',
    'sales_day_patterns', 'checklist_templates', 'checklist_instances',
    'purchase_orders', 'device_sync_state', 'sync_change_log',
    'sync_conflicts', 'sync_version_counter', 'terminals',
    'terminal_sessions', 'terminal_activity', 'offline_sync_queue',
    'support_tickets', 'system_health_metrics', 'tenant_feature_overrides',
    'system_alerts', 'tenant_notes', 'tenant_usage', 'marketplace_sync_log',
    'checklist_generation_log'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', t, t);
    EXECUTE format('DROP POLICY IF EXISTS super_admin_bypass_%I ON %I', t, t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = current_setting(''app.current_tenant_id'')::INTEGER)',
      t, t
    );
    EXECUTE format(
      'CREATE POLICY super_admin_bypass_%I ON %I USING (current_setting(''app.is_super_admin'', true)::BOOLEAN = true)',
      t, t
    );
  END LOOP;
END $$;

-- =============================================================================
-- TRIGGER FUNCTIONS
-- =============================================================================

CREATE OR REPLACE FUNCTION update_sync_version() RETURNS TRIGGER AS $$
DECLARE
  v_new_version INTEGER;
  v_tenant_id INTEGER;
  v_operation TEXT;
BEGIN
  v_tenant_id := COALESCE(NEW.tenant_id, 0);
  v_operation := TG_OP;

  INSERT INTO sync_version_counter (table_name, current_version, tenant_id)
  VALUES (TG_TABLE_NAME, 1, v_tenant_id)
  ON CONFLICT (table_name, tenant_id)
  DO UPDATE SET current_version = sync_version_counter.current_version + 1
  RETURNING current_version INTO v_new_version;

  NEW._sync_version := v_new_version;
  NEW._last_modified_at := NOW();

  INSERT INTO sync_change_log (
    table_name, row_id, operation, sync_version,
    device_id, user_id, tenant_id
  ) VALUES (
    TG_TABLE_NAME,
    CASE WHEN TG_OP = 'INSERT' THEN NEW.id ELSE OLD.id END,
    v_operation, v_new_version,
    NEW._last_modified_device, NEW._last_modified_by, v_tenant_id
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION soft_delete_sync() RETURNS TRIGGER AS $$
DECLARE
  v_new_version INTEGER;
  v_tenant_id INTEGER;
BEGIN
  v_tenant_id := COALESCE(OLD.tenant_id, 0);

  INSERT INTO sync_version_counter (table_name, current_version, tenant_id)
  VALUES (TG_TABLE_NAME, 1, v_tenant_id)
  ON CONFLICT (table_name, tenant_id)
  DO UPDATE SET current_version = sync_version_counter.current_version + 1
  RETURNING current_version INTO v_new_version;

  EXECUTE format(
    'UPDATE %I SET _sync_deleted = TRUE, _sync_version = $1, _last_modified_at = NOW() WHERE id = $2',
    TG_TABLE_NAME
  ) USING v_new_version, OLD.id;

  INSERT INTO sync_change_log (
    table_name, row_id, operation, old_values, sync_version, tenant_id
  ) VALUES (
    TG_TABLE_NAME, OLD.id, 'DELETE', to_jsonb(OLD), v_new_version, v_tenant_id
  );

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION update_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- SEED PLATFORM SETTINGS
-- =============================================================================

INSERT INTO platform_settings (key, value) VALUES
  ('default_trial_days', '14'),
  ('max_tenants', '1000'),
  ('maintenance_mode', 'false'),
  ('basic_plan_price', '29'),
  ('pro_plan_price', '79'),
  ('enterprise_plan_price', '299')
ON CONFLICT (key) DO NOTHING;

COMMIT;
