/**
 * Migration 008: Multi-Terminal P2P Support
 * - Adds order_prefix, is_leader columns to terminals
 * - Creates offline_sync_queue table for offline order batching
 */
module.exports = async function (db) {
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  const all = (sql) =>
    new Promise((resolve, reject) => {
      db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });

  // Add order_prefix column (T1, T2, T3 ...) — unique short ID per terminal within a tenant
  await run(`ALTER TABLE terminals ADD COLUMN order_prefix TEXT`).catch(() => {});

  // Add is_leader column — true for the currently elected leader terminal
  await run(`ALTER TABLE terminals ADD COLUMN is_leader BOOLEAN DEFAULT 0`).catch(() => {});

  // Add leader_since for tracking when this terminal became leader
  await run(`ALTER TABLE terminals ADD COLUMN leader_since DATETIME`).catch(() => {});

  // offline_sync_queue: holds orders created while server was unreachable
  await run(`CREATE TABLE IF NOT EXISTS offline_sync_queue (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id        INTEGER NOT NULL,
    terminal_id      INTEGER NOT NULL,
    offline_id       TEXT    NOT NULL UNIQUE,
    order_data       TEXT    NOT NULL,
    status           TEXT    DEFAULT 'pending',
    server_order_id  INTEGER,
    error_message    TEXT,
    synced_at        DATETIME,
    created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (terminal_id) REFERENCES terminals(id)
  )`);

  await run(`CREATE INDEX IF NOT EXISTS idx_offline_sync_tenant
             ON offline_sync_queue(tenant_id, status)`).catch(() => {});

  // Back-fill order_prefix for existing terminals (T1, T2 per tenant order)
  const terminals = await all(
    `SELECT id, tenant_id FROM terminals ORDER BY tenant_id ASC, id ASC`
  );

  const counters = {};
  for (const t of terminals) {
    counters[t.tenant_id] = (counters[t.tenant_id] || 0) + 1;
    await run(
      `UPDATE terminals SET order_prefix = 'T${counters[t.tenant_id]}' WHERE id = ${t.id}`
    ).catch(() => {});
  }
};
