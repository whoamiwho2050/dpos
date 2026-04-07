/**
 * Migration 009: PIN-based staff authentication
 * - Adds pin_hash, pin_enabled, pin_set_by, pin_set_at columns to users
 */
module.exports = async function (db) {
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  await run(`ALTER TABLE users ADD COLUMN pin_hash     TEXT`).catch(() => {});
  await run(`ALTER TABLE users ADD COLUMN pin_enabled  BOOLEAN DEFAULT 0`).catch(() => {});
  await run(`ALTER TABLE users ADD COLUMN pin_set_by   INTEGER`).catch(() => {});
  await run(`ALTER TABLE users ADD COLUMN pin_set_at   DATETIME`).catch(() => {});

  // Index for fast PIN lookup within a tenant
  await run(
    `CREATE INDEX IF NOT EXISTS idx_users_pin_enabled
     ON users(tenant_id, pin_enabled) WHERE pin_enabled = 1`
  ).catch(() => {});
};
