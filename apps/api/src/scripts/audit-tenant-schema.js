#!/usr/bin/env node
/**
 * Audit SQLite tables for expected tenant_id column.
 * Usage: node server/scripts/audit-tenant-schema.js [path/to/database.sqlite]
 * Default DB path matches server (see .env or tkawa.db in project root).
 */

const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { TABLES_NEEDING_TENANT_ID } = require('../database/tenantTables');

const dbPath = process.argv[2] || path.join(__dirname, '..', 'database.sqlite');

const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
  if (err) {
    console.error('Could not open database:', dbPath, err.message);
    process.exit(1);
  }
});

function tableInfo(name) {
  return new Promise((resolve, reject) => {
    db.all(`PRAGMA table_info(${name})`, [], (e, rows) => (e ? reject(e) : resolve(rows || [])));
  });
}

(async () => {
  const missing = [];
  const noTable = [];

  for (const table of TABLES_NEEDING_TENANT_ID) {
    let cols;
    try {
      cols = await tableInfo(table);
    } catch (e) {
      if (e.message && e.message.includes('no such table')) {
        noTable.push(table);
        continue;
      }
      throw e;
    }
    if (cols.length === 0) {
      noTable.push(table);
      continue;
    }
    const hasTenant = cols.some((c) => c.name === 'tenant_id');
    if (!hasTenant) {
      missing.push(table);
    }
  }

  if (noTable.length) {
    console.warn('Missing tables (expected for optional features):', noTable.join(', '));
  }
  if (missing.length) {
    console.error('FAIL: tables missing tenant_id column:', missing.join(', '));
    process.exitCode = 1;
  } else {
    console.log('OK: All present tables have tenant_id where expected.');
  }
  db.close();
})();
