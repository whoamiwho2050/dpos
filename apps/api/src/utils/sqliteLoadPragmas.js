/**
 * Apply pragmas for better concurrency under load (WAL, busy timeout, synchronous).
 * Call once per sqlite3 Database instance after it is constructed.
 */

function applySqliteLoadPragmas(db) {
  const busyMs = Math.max(0, parseInt(process.env.SQLITE_BUSY_TIMEOUT_MS || '5000', 10) || 5000);
  const raw = (process.env.SQLITE_SYNCHRONOUS || 'NORMAL').toUpperCase();
  const allowed = new Set(['OFF', 'NORMAL', 'FULL', 'EXTRA']);
  const synchronous = allowed.has(raw) ? raw : 'NORMAL';

  db.serialize(() => {
    db.run('PRAGMA journal_mode=WAL');
    db.run(`PRAGMA busy_timeout=${busyMs}`);
    db.run(`PRAGMA synchronous=${synchronous}`);
  });
}

module.exports = { applySqliteLoadPragmas };
