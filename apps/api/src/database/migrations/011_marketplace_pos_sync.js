/**
 * Migration 011: Marketplace POS sync columns
 * Adds marketplace_redemption_id and source columns to orders table
 * so the POS can track which orders originated from the marketplace.
 */
module.exports = async function (db) {
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  // Add marketplace fields to orders table (silent no-op if already present)
  await run(`ALTER TABLE orders ADD COLUMN marketplace_redemption_id INTEGER`).catch(() => {});
  await run(`ALTER TABLE orders ADD COLUMN source TEXT DEFAULT 'pos'`).catch(() => {});

  // Index for quick lookup of marketplace orders
  await run(`CREATE INDEX IF NOT EXISTS idx_orders_source ON orders(source)`);
  await run(
    `CREATE INDEX IF NOT EXISTS idx_orders_marketplace_redemption ON orders(marketplace_redemption_id) WHERE marketplace_redemption_id IS NOT NULL`
  ).catch(() => {}); // partial index not supported on all SQLite versions
};
