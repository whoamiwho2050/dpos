/**
 * Add optional street address to marketplace venue profiles (EatClub-style venue headers).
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

  const cols =
    db._driver === 'pg'
      ? await all(
          `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'venue_marketplace_profiles'`
        )
      : await all(`PRAGMA table_info(venue_marketplace_profiles)`);
  if (!cols.some((c) => c.name === 'address')) {
    await run(`ALTER TABLE venue_marketplace_profiles ADD COLUMN address TEXT`);
  }
};
