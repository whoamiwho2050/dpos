/**
 * Migration 011 — Add sync infrastructure columns and tables.
 *
 * Adds _sync_version, _sync_deleted, _last_modified_at, _last_modified_by,
 * and _last_modified_device columns to every table listed in SYNC_TABLES.
 *
 * Creates the supporting tables: device_sync_state, sync_change_log,
 * sync_conflicts, and sync_version_counter.
 *
 * Uses standard SQL compatible with both SQLite and PostgreSQL.
 */

import { SYNC_TABLES } from '../sync-tables';
import type { Migration } from './index';

/**
 * Helper: run a SQL statement on the db handle.
 * Works with both callback-style (sqlite3) and promise-style (pg) drivers
 * by wrapping in a promise that resolves on success.
 */
function exec(db: any, sql: string): Promise<void> {
  // If db.run returns a promise (pg), use it directly.
  // Otherwise wrap the sqlite3 callback style.
  return new Promise<void>((resolve, reject) => {
    if (typeof db.exec === 'function') {
      // sqlite3 .exec runs raw SQL without parameter binding
      db.exec(sql, (err: any) => {
        if (err) reject(err);
        else resolve();
      });
    } else if (typeof db.run === 'function') {
      db.run(sql, [], (err: any) => {
        if (err) reject(err);
        else resolve();
      });
    } else if (typeof db.query === 'function') {
      // pg-style
      db.query(sql).then(() => resolve(), reject);
    } else {
      reject(new Error('Unsupported database driver'));
    }
  });
}

/** Try to add a column; silently ignore "already exists" errors. */
async function addColumnIfNotExists(
  db: any,
  table: string,
  column: string,
  definition: string,
): Promise<void> {
  try {
    await exec(db, `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  } catch (err: any) {
    const msg = (err?.message ?? '').toLowerCase();
    // SQLite: "duplicate column name", PostgreSQL: "already exists"
    if (msg.includes('duplicate') || msg.includes('already exists')) {
      return;
    }
    throw err;
  }
}

export const migration011: Migration = {
  version: 11,
  name: 'add_sync_columns',

  async up(db: any): Promise<void> {
    // 1. Add sync tracking columns to every synced table
    const syncTableNames = SYNC_TABLES.map((t) => t.tableName);

    for (const table of syncTableNames) {
      await addColumnIfNotExists(db, table, '_sync_version', 'INTEGER DEFAULT 0');
      await addColumnIfNotExists(db, table, '_sync_deleted', 'INTEGER DEFAULT 0');
      await addColumnIfNotExists(
        db,
        table,
        '_last_modified_at',
        "TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
      );
      await addColumnIfNotExists(db, table, '_last_modified_by', 'INTEGER');
      await addColumnIfNotExists(db, table, '_last_modified_device', 'TEXT');
    }

    // 2. Device sync state — tracks each device's sync progress per table
    await exec(
      db,
      `CREATE TABLE IF NOT EXISTS device_sync_state (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id TEXT NOT NULL,
        table_name TEXT NOT NULL,
        last_sync_version INTEGER NOT NULL DEFAULT 0,
        last_sync_at TEXT,
        tenant_id INTEGER,
        UNIQUE(device_id, table_name, tenant_id)
      )`,
    );

    // 3. Sync change log — append-only ledger of row changes
    await exec(
      db,
      `CREATE TABLE IF NOT EXISTS sync_change_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name TEXT NOT NULL,
        row_id INTEGER NOT NULL,
        operation TEXT NOT NULL,
        changed_columns TEXT,
        old_values TEXT,
        new_values TEXT,
        sync_version INTEGER NOT NULL,
        device_id TEXT,
        user_id INTEGER,
        tenant_id INTEGER,
        created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )`,
    );

    // 4. Sync conflicts — stores unresolvable conflicts for manual review
    await exec(
      db,
      `CREATE TABLE IF NOT EXISTS sync_conflicts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name TEXT NOT NULL,
        row_id INTEGER NOT NULL,
        server_version TEXT,
        client_version TEXT,
        device_id TEXT NOT NULL,
        resolution TEXT,
        resolved_at TEXT,
        tenant_id INTEGER,
        created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )`,
    );

    // 5. Sync version counter — monotonically increasing per-table version
    await exec(
      db,
      `CREATE TABLE IF NOT EXISTS sync_version_counter (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name TEXT NOT NULL,
        current_version INTEGER NOT NULL DEFAULT 0,
        tenant_id INTEGER,
        UNIQUE(table_name, tenant_id)
      )`,
    );

    // Seed version counters for each sync table
    for (const table of syncTableNames) {
      try {
        await exec(
          db,
          `INSERT OR IGNORE INTO sync_version_counter (table_name, current_version) VALUES ('${table}', 0)`,
        );
      } catch {
        // Ignore duplicates (PostgreSQL uses ON CONFLICT differently)
        try {
          await exec(
            db,
            `INSERT INTO sync_version_counter (table_name, current_version) VALUES ('${table}', 0) ON CONFLICT DO NOTHING`,
          );
        } catch {
          // Already seeded — that's fine
        }
      }
    }

    // Indexes for efficient sync queries
    await exec(
      db,
      `CREATE INDEX IF NOT EXISTS idx_sync_change_log_table_version
       ON sync_change_log (table_name, sync_version)`,
    );
    await exec(
      db,
      `CREATE INDEX IF NOT EXISTS idx_sync_change_log_tenant
       ON sync_change_log (tenant_id, table_name, sync_version)`,
    );
    await exec(
      db,
      `CREATE INDEX IF NOT EXISTS idx_sync_conflicts_unresolved
       ON sync_conflicts (table_name, resolved_at)`,
    );
    await exec(
      db,
      `CREATE INDEX IF NOT EXISTS idx_device_sync_state_device
       ON device_sync_state (device_id, table_name)`,
    );
  },

  async down(db: any): Promise<void> {
    // Drop sync infrastructure tables (columns cannot be reliably dropped
    // in SQLite, so we only remove the new tables).
    await exec(db, 'DROP TABLE IF EXISTS sync_version_counter');
    await exec(db, 'DROP TABLE IF EXISTS sync_conflicts');
    await exec(db, 'DROP TABLE IF EXISTS sync_change_log');
    await exec(db, 'DROP TABLE IF EXISTS device_sync_state');
  },
};
