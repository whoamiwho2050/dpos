module.exports = async function (db) {
  const all = (sql) =>
    new Promise((resolve, reject) => {
      db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
  const run = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.run(sql, params, (err) => (err ? reject(err) : resolve()));
    });

  // ── table_sessions: add guest_code for customer re-join ─────────────────────
  const tsCols = await all(`PRAGMA table_info(table_sessions)`);
  const tsColNames = tsCols.map((c) => c.name);
  if (!tsColNames.includes('guest_code')) {
    await run(`ALTER TABLE table_sessions ADD COLUMN guest_code TEXT`);
  }
  await run(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_table_sessions_guest_code ON table_sessions(guest_code)`
  );

  // ── orders: add split_mode ───────────────────────────────────────────────────
  const ordCols = await all(`PRAGMA table_info(orders)`);
  const ordColNames = ordCols.map((c) => c.name);
  if (!ordColNames.includes('split_mode')) {
    await run(`ALTER TABLE orders ADD COLUMN split_mode TEXT DEFAULT 'none'`);
  }

  // ── order_splits: add person_name for split identification ──────────────────
  const splitCols = await all(`PRAGMA table_info(order_splits)`);
  const splitColNames = splitCols.map((c) => c.name);
  if (!splitColNames.includes('person_name')) {
    await run(`ALTER TABLE order_splits ADD COLUMN person_name TEXT`);
  }
};
