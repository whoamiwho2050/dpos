/**
 * Migration 010: Terminal long-lived token
 * Adds terminal_token column so a terminal can authenticate PIN requests
 * without requiring a global user session.
 */
module.exports = async function (db) {
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  await run(`ALTER TABLE terminals ADD COLUMN terminal_token TEXT`).catch(() => {});
  await run(`ALTER TABLE terminals ADD COLUMN pin_attempts   INTEGER DEFAULT 0`).catch(() => {});
  await run(`ALTER TABLE terminals ADD COLUMN locked_until   DATETIME`).catch(() => {});

  await run(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_terminals_token ON terminals(terminal_token)`
  ).catch(() => {});
};
