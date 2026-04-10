-- TKawa Marketplace Database Schema
-- PostgreSQL 16+

-- ============================================================
-- Consumer Domain
-- ============================================================

CREATE TABLE IF NOT EXISTS consumers (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT,
  phone TEXT,
  avatar_url TEXT,
  referral_code TEXT UNIQUE,
  referred_by INTEGER REFERENCES consumers(id),
  push_token TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS venues (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  cuisine_tags TEXT[] DEFAULT '{}',
  address TEXT,
  city TEXT,
  state TEXT,
  postcode TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  phone TEXT,
  email TEXT,
  image_url TEXT,
  logo_url TEXT,
  opening_hours JSONB DEFAULT '{}',
  is_published BOOLEAN DEFAULT FALSE,
  is_tkawa_pos BOOLEAN DEFAULT FALSE,
  tkawa_tenant_id INTEGER,
  subscription_tier TEXT,
  avg_rating NUMERIC(3,2) DEFAULT 0,
  review_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallet_accounts (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  balance_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AUD',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(consumer_id, currency)
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id SERIAL PRIMARY KEY,
  wallet_id INTEGER NOT NULL REFERENCES wallet_accounts(id),
  type TEXT NOT NULL CHECK (type IN ('topup', 'payment', 'refund')),
  amount_cents INTEGER NOT NULL,
  stripe_payment_id TEXT,
  reference TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS favourites (
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (consumer_id, venue_id)
);

-- ============================================================
-- Venue Domain
-- ============================================================

CREATE TABLE IF NOT EXISTS vendor_users (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'staff')),
  push_token TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS venue_subscriptions (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  plan TEXT NOT NULL DEFAULT 'basic' CHECK (plan IN ('basic', 'pro', 'premium')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'cancelled')),
  stripe_subscription_id TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Menu Domain (mirrors POS schema for seamless migration)
-- ============================================================

CREATE TABLE IF NOT EXISTS menu_categories (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  name TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  is_visible BOOLEAN DEFAULT TRUE,
  pos_category_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  category_id INTEGER REFERENCES menu_categories(id),
  name TEXT NOT NULL,
  description TEXT,
  price_cents INTEGER NOT NULL,
  marketplace_price_cents INTEGER,
  image_url TEXT,
  dietary_tags TEXT[] DEFAULT '{}',
  is_available BOOLEAN DEFAULT TRUE,
  is_visible_marketplace BOOLEAN DEFAULT TRUE,
  pos_item_id INTEGER,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS modifier_groups (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  name TEXT NOT NULL,
  required BOOLEAN DEFAULT FALSE,
  max_selections INTEGER DEFAULT 1,
  pos_group_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS modifiers (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES modifier_groups(id),
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  pos_modifier_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_item_modifier_groups (
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  modifier_group_id INTEGER NOT NULL REFERENCES modifier_groups(id) ON DELETE CASCADE,
  PRIMARY KEY (menu_item_id, modifier_group_id)
);

-- ============================================================
-- Deals & Redemptions
-- ============================================================

CREATE TABLE IF NOT EXISTS offers (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  title TEXT NOT NULL,
  description TEXT,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed', 'time_based')),
  discount_value NUMERIC(10,2),
  min_spend_cents INTEGER,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'expired')),
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  max_redemptions INTEGER,
  redemption_count INTEGER DEFAULT 0,
  offer_type TEXT NOT NULL DEFAULT 'both' CHECK (offer_type IN ('dine_in', 'takeaway', 'both')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offer_timeslots (
  id SERIAL PRIMARY KEY,
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  discount_value NUMERIC(10,2) NOT NULL,
  max_claims INTEGER
);

CREATE TABLE IF NOT EXISTS claimed_offers (
  id SERIAL PRIMARY KEY,
  offer_id INTEGER NOT NULL REFERENCES offers(id),
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  timeslot_id INTEGER REFERENCES offer_timeslots(id),
  qr_token TEXT UNIQUE NOT NULL,
  short_code TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'redeemed', 'expired', 'cancelled')),
  claimed_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS redemptions (
  id SERIAL PRIMARY KEY,
  claimed_offer_id INTEGER NOT NULL REFERENCES claimed_offers(id),
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  redeemed_by INTEGER REFERENCES vendor_users(id),
  bill_amount_cents INTEGER,
  discount_applied_cents INTEGER NOT NULL,
  redemption_type TEXT NOT NULL CHECK (redemption_type IN ('dine_in', 'takeaway')),
  pos_order_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Takeaway Orders
-- ============================================================

CREATE TABLE IF NOT EXISTS takeaway_orders (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  claimed_offer_id INTEGER REFERENCES claimed_offers(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'preparing', 'ready', 'collected', 'cancelled')),
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('wallet', 'stripe')),
  stripe_payment_id TEXT,
  pickup_time TIMESTAMPTZ,
  special_instructions TEXT,
  pos_order_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS takeaway_order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES takeaway_orders(id) ON DELETE CASCADE,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL,
  modifiers JSONB DEFAULT '[]',
  notes TEXT
);

-- ============================================================
-- Reviews
-- ============================================================

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  redemption_id INTEGER REFERENCES redemptions(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Loyalty, Referrals & Notifications
-- ============================================================

CREATE TABLE IF NOT EXISTS loyalty_points (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER UNIQUE NOT NULL REFERENCES consumers(id),
  points_balance INTEGER NOT NULL DEFAULT 0,
  lifetime_points INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id SERIAL PRIMARY KEY,
  loyalty_id INTEGER NOT NULL REFERENCES loyalty_points(id),
  type TEXT NOT NULL CHECK (type IN ('earn', 'redeem')),
  points INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('redemption', 'referral', 'bonus')),
  reference_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS referral_codes (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER UNIQUE NOT NULL REFERENCES consumers(id),
  code TEXT UNIQUE NOT NULL,
  uses_count INTEGER NOT NULL DEFAULT 0,
  reward_points_per_use INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS push_notifications (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER REFERENCES consumers(id),
  type TEXT NOT NULL CHECK (type IN ('deal_nearby', 'deal_expiring', 'order_status', 'promo')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data JSONB DEFAULT '{}',
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

-- ============================================================
-- Fraud Prevention
-- ============================================================

CREATE TABLE IF NOT EXISTS consumer_trust (
  consumer_id INTEGER PRIMARY KEY REFERENCES consumers(id),
  trust_score NUMERIC(5,2) NOT NULL DEFAULT 100,
  no_show_count INTEGER NOT NULL DEFAULT 0,
  chargeback_count INTEGER NOT NULL DEFAULT 0,
  flags TEXT[] DEFAULT '{}',
  restricted_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS venue_trust (
  venue_id INTEGER PRIMARY KEY REFERENCES venues(id),
  trust_score NUMERIC(5,2) NOT NULL DEFAULT 100,
  flags TEXT[] DEFAULT '{}',
  suspended_until TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  abn_verified BOOLEAN DEFAULT FALSE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  name TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('consumer', 'vendor', 'staff', 'admin', 'system')),
  actor_id INTEGER,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id INTEGER,
  metadata JSONB DEFAULT '{}',
  ip TEXT,
  device_fingerprint TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disputes (
  id SERIAL PRIMARY KEY,
  raised_by_type TEXT NOT NULL CHECK (raised_by_type IN ('consumer', 'vendor')),
  raised_by_id INTEGER NOT NULL,
  against_type TEXT NOT NULL CHECK (against_type IN ('consumer', 'vendor', 'venue')),
  against_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved')),
  resolution TEXT,
  admin_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS device_fingerprints (
  id SERIAL PRIMARY KEY,
  consumer_id INTEGER NOT NULL REFERENCES consumers(id),
  fingerprint_hash TEXT NOT NULL,
  platform TEXT,
  last_seen_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS price_change_log (
  id SERIAL PRIMARY KEY,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
  old_price_cents INTEGER NOT NULL,
  new_price_cents INTEGER NOT NULL,
  changed_by INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_consumers_email ON consumers(email);
CREATE INDEX IF NOT EXISTS idx_consumers_referral_code ON consumers(referral_code);
CREATE INDEX IF NOT EXISTS idx_venues_slug ON venues(slug);
CREATE INDEX IF NOT EXISTS idx_venues_city ON venues(city);
CREATE INDEX IF NOT EXISTS idx_venues_is_published ON venues(is_published);
CREATE INDEX IF NOT EXISTS idx_venues_location ON venues(lat, lng);
CREATE INDEX IF NOT EXISTS idx_venues_tkawa_tenant ON venues(tkawa_tenant_id) WHERE tkawa_tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vendor_users_email ON vendor_users(email);
CREATE INDEX IF NOT EXISTS idx_vendor_users_venue ON vendor_users(venue_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_venue ON menu_items(venue_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items(category_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_pos_id ON menu_items(pos_item_id) WHERE pos_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_offers_venue ON offers(venue_id);
CREATE INDEX IF NOT EXISTS idx_offers_status ON offers(status);
CREATE INDEX IF NOT EXISTS idx_offers_valid ON offers(valid_from, valid_until);
CREATE INDEX IF NOT EXISTS idx_claimed_offers_consumer ON claimed_offers(consumer_id);
CREATE INDEX IF NOT EXISTS idx_claimed_offers_offer ON claimed_offers(offer_id);
CREATE INDEX IF NOT EXISTS idx_claimed_offers_qr ON claimed_offers(qr_token);
CREATE INDEX IF NOT EXISTS idx_claimed_offers_code ON claimed_offers(short_code);
CREATE INDEX IF NOT EXISTS idx_claimed_offers_status ON claimed_offers(status);
CREATE INDEX IF NOT EXISTS idx_redemptions_venue ON redemptions(venue_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_consumer ON redemptions(consumer_id);
CREATE INDEX IF NOT EXISTS idx_takeaway_orders_venue ON takeaway_orders(venue_id);
CREATE INDEX IF NOT EXISTS idx_takeaway_orders_consumer ON takeaway_orders(consumer_id);
CREATE INDEX IF NOT EXISTS idx_takeaway_orders_status ON takeaway_orders(status);
CREATE INDEX IF NOT EXISTS idx_reviews_venue ON reviews(venue_id);
CREATE INDEX IF NOT EXISTS idx_reviews_consumer ON reviews(consumer_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_wallet ON wallet_transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_push_notifications_consumer ON push_notifications(consumer_id);
CREATE INDEX IF NOT EXISTS idx_push_notifications_unread ON push_notifications(consumer_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON audit_log(actor_type, actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_resource ON audit_log(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_device_fingerprints_consumer ON device_fingerprints(consumer_id);
CREATE INDEX IF NOT EXISTS idx_device_fingerprints_hash ON device_fingerprints(fingerprint_hash);
