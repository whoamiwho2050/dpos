/**
 * Promise-based wrappers around SQLite's callback API.
 * Usage:
 *   const { dbGet, dbAll, dbRun } = require('./utils/dbHelpers')(db);
 */

module.exports = (db) => {
  const dbGet = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });

  const dbAll = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });

  const dbRun = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) return reject(err);
        resolve({ lastID: this.lastID, changes: this.changes });
      });
    });

  return { dbGet, dbAll, dbRun };
};
