/**
 * Marketplace: consumers, venue discovery, offers, wallet ledger, redemptions
 */

module.exports = async function (db) {
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  const pragmaCols = (table) =>
    new Promise((resolve, reject) => {
      db.all(`PRAGMA table_info(${table})`, (err, rows) =>
        err ? reject(err) : resolve(rows || [])
      );
    });

  // schema.js creates an older vendor_offers–shaped offer_redemptions; 002 uses marketplace_offers + token/short_code.
  const redemptionCols = await pragmaCols('offer_redemptions');
  if (redemptionCols.length > 0 && !redemptionCols.some((c) => c.name === 'token')) {
    await run(`DROP TABLE IF EXISTS offer_redemptions`);
  }

  await run(`CREATE TABLE IF NOT EXISTS consumer_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    phone TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS venue_marketplace_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL UNIQUE,
    city TEXT,
    slug TEXT UNIQUE,
    cuisines_json TEXT,
    lat REAL,
    lng REAL,
    description TEXT,
    image_url TEXT,
    hours_json TEXT,
    is_published INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  )`);

  await run(`CREATE TABLE IF NOT EXISTS marketplace_offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    discount_type TEXT NOT NULL,
    discount_value REAL NOT NULL,
    min_bill_amount REAL DEFAULT 0,
    max_discount_amount REAL,
    commission_rate REAL DEFAULT 0,
    starts_at DATETIME,
    ends_at DATETIME,
    daily_start_time TEXT,
    daily_end_time TEXT,
    capacity_total INTEGER,
    capacity_used INTEGER DEFAULT 0,
    status TEXT DEFAULT 'draft',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  )`);

  await run(`CREATE TABLE IF NOT EXISTS offer_redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer_id INTEGER NOT NULL,
    consumer_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    short_code TEXT NOT NULL,
    state TEXT DEFAULT 'initiated',
    bill_subtotal REAL,
    discount_applied REAL,
    wallet_debit_cents INTEGER,
    platform_fee REAL,
    initiated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME,
    expires_at DATETIME NOT NULL,
    FOREIGN KEY (offer_id) REFERENCES marketplace_offers(id),
    FOREIGN KEY (consumer_id) REFERENCES consumer_users(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS wallet_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    consumer_id INTEGER NOT NULL UNIQUE,
    currency TEXT DEFAULT 'AUD',
    balance_cents INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (consumer_id) REFERENCES consumer_users(id) ON DELETE CASCADE
  )`);

  await run(`CREATE TABLE IF NOT EXISTS wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wallet_account_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    balance_after_cents INTEGER NOT NULL,
    ref_type TEXT,
    ref_id TEXT,
    meta_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (wallet_account_id) REFERENCES wallet_accounts(id),
    UNIQUE(ref_type, ref_id)
  )`);

  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_venue_mkt_profiles_tenant ON venue_marketplace_profiles(tenant_id)',
    'CREATE INDEX IF NOT EXISTS idx_venue_mkt_profiles_city ON venue_marketplace_profiles(city)',
    'CREATE INDEX IF NOT EXISTS idx_venue_mkt_published ON venue_marketplace_profiles(is_published)',
    'CREATE INDEX IF NOT EXISTS idx_mkt_offers_tenant_status ON marketplace_offers(tenant_id, status)',
    'CREATE INDEX IF NOT EXISTS idx_offer_redemptions_token ON offer_redemptions(token)',
    'CREATE INDEX IF NOT EXISTS idx_offer_redemptions_short ON offer_redemptions(short_code)',
    'CREATE INDEX IF NOT EXISTS idx_offer_redemptions_offer ON offer_redemptions(offer_id)',
    'CREATE INDEX IF NOT EXISTS idx_wallet_tx_account ON wallet_transactions(wallet_account_id)',
    'CREATE INDEX IF NOT EXISTS idx_consumer_email ON consumer_users(email)',
  ];
  for (const sql of indexes) {
    await run(sql);
  }
};
