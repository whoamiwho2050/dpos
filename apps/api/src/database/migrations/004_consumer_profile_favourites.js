/**
 * Add name column to consumer_users and create consumer_favourites table.
 * Enables consumer profile editing and venue saving (EatClub-style favourites).
 */

module.exports = async function (db) {
  const all = (sql) =>
    new Promise((resolve, reject) => {
      db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  // Add name column to consumer_users if missing
  const cols =
    db._driver === 'pg'
      ? await all(
          `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'consumer_users'`
        )
      : await all(`PRAGMA table_info(consumer_users)`);
  if (!cols.some((c) => c.name === 'name')) {
    await run(`ALTER TABLE consumer_users ADD COLUMN name TEXT`);
  }

  // Create consumer_favourites table
  await run(`
    CREATE TABLE IF NOT EXISTS consumer_favourites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      consumer_id INTEGER NOT NULL,
      venue_profile_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (consumer_id) REFERENCES consumer_users(id) ON DELETE CASCADE,
      FOREIGN KEY (venue_profile_id) REFERENCES venue_marketplace_profiles(id) ON DELETE CASCADE,
      UNIQUE(consumer_id, venue_profile_id)
    )
  `);
  await run(
    `CREATE INDEX IF NOT EXISTS idx_consumer_favourites_consumer ON consumer_favourites(consumer_id)`
  );
  await run(
    `CREATE INDEX IF NOT EXISTS idx_consumer_favourites_venue ON consumer_favourites(venue_profile_id)`
  );
};
