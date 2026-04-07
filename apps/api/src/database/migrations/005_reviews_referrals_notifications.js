module.exports = async function (db) {
  const all = (sql) =>
    new Promise((resolve, reject) => {
      db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  // venue_reviews
  await run(`
    CREATE TABLE IF NOT EXISTS venue_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      consumer_id INTEGER NOT NULL,
      venue_profile_id INTEGER NOT NULL,
      redemption_id INTEGER,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (consumer_id) REFERENCES consumer_users(id) ON DELETE CASCADE,
      FOREIGN KEY (venue_profile_id) REFERENCES venue_marketplace_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (redemption_id) REFERENCES offer_redemptions(id) ON DELETE SET NULL,
      UNIQUE(consumer_id, venue_profile_id)
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_venue_reviews_venue ON venue_reviews(venue_profile_id)`);

  // referral_codes
  await run(`
    CREATE TABLE IF NOT EXISTS referral_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      consumer_id INTEGER NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (consumer_id) REFERENCES consumer_users(id) ON DELETE CASCADE
    )
  `);

  // referral_uses
  await run(`
    CREATE TABLE IF NOT EXISTS referral_uses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referral_code_id INTEGER NOT NULL,
      referred_consumer_id INTEGER NOT NULL UNIQUE,
      bonus_credited INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (referral_code_id) REFERENCES referral_codes(id),
      FOREIGN KEY (referred_consumer_id) REFERENCES consumer_users(id) ON DELETE CASCADE
    )
  `);

  // consumer_notifications
  await run(`
    CREATE TABLE IF NOT EXISTS consumer_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      consumer_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      ref_type TEXT,
      ref_id INTEGER,
      read_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (consumer_id) REFERENCES consumer_users(id) ON DELETE CASCADE
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_consumer_notifications_consumer ON consumer_notifications(consumer_id)`);
};
