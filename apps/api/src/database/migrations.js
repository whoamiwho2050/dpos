/**
 * Simple migration system for tracking schema changes.
 * Migrations are numbered and tracked in a `schema_migrations` table.
 */

const path = require('path');
const fs = require('fs');

class MigrationRunner {
  constructor(db) {
    this.db = db;
  }

  async initialize() {
    return new Promise((resolve, reject) => {
      this.db.run(`CREATE TABLE IF NOT EXISTS schema_migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version TEXT NOT NULL UNIQUE,
        name TEXT,
        applied_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`, (err) => (err ? reject(err) : resolve()));
    });
  }

  async getApplied() {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT version FROM schema_migrations ORDER BY version', (err, rows) => {
        if (err) return reject(err);
        resolve(new Set((rows || []).map(r => r.version)));
      });
    });
  }

  async run(version, name, fn) {
    const applied = await this.getApplied();
    if (applied.has(version)) return false;

    console.log(`Running migration ${version}: ${name}`);
    await fn(this.db);

    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO schema_migrations (version, name) VALUES (?, ?)',
        [version, name],
        (err) => (err ? reject(err) : resolve(true))
      );
    });
  }
}

module.exports = MigrationRunner;
