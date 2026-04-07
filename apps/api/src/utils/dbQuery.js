/**
 * Database Query Wrapper
 * Auto-injects tenant_id into all queries
 * Handles separate database connections for sensitive queries
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const { applySqliteLoadPragmas } = require('./sqliteLoadPragmas');

class TenantAwareDB {
  constructor(mainDb, tenantDbPath = null) {
    this.mainDb = mainDb;
    this.tenantDbPath = tenantDbPath;
    this.tenantDbs = {}; // Cache for tenant-specific databases
  }

  /**
   * Get tenant-specific database connection
   */
  getTenantDb(tenantId) {
    if (!this.tenantDbPath) {
      // If no separate DB path configured, use main DB
      return this.mainDb;
    }

    // Check cache
    if (this.tenantDbs[tenantId]) {
      return this.tenantDbs[tenantId];
    }

    // Create tenant-specific database path
    const dbPath = path.join(this.tenantDbPath, `tenant_${tenantId}.db`);
    
    // Ensure directory exists
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    const tenantDb = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error(`Error opening tenant database for tenant ${tenantId}:`, err);
      }
    });
    applySqliteLoadPragmas(tenantDb);

    this.tenantDbs[tenantId] = tenantDb;
    return tenantDb;
  }

  /**
   * Execute query with automatic tenant_id injection
   */
  queryWithTenant(tenantId, query, params = [], callback) {
    // For sensitive tables, use separate database
    const sensitiveTables = ['payments', 'customers', 'loyalty_points', 'loyalty_transactions'];
    const isSensitiveQuery = sensitiveTables.some(table => query.toLowerCase().includes(`from ${table}`) || query.toLowerCase().includes(`into ${table}`));

    const db = isSensitiveQuery ? this.getTenantDb(tenantId) : this.mainDb;

    // Inject tenant_id into WHERE clause if not already present
    let modifiedQuery = query;
    let modifiedParams = [...params];

    // Check if query already has tenant_id filter
    const hasTenantFilter = query.toLowerCase().includes('tenant_id');

    if (!hasTenantFilter && tenantId) {
      // Add tenant_id to WHERE clause
      if (query.toLowerCase().includes('where')) {
        modifiedQuery = query.replace(/where/gi, `WHERE tenant_id = ? AND`);
        modifiedParams = [tenantId, ...params];
      } else if (query.toLowerCase().includes('update') || query.toLowerCase().includes('delete')) {
        // For UPDATE/DELETE, add WHERE clause
        modifiedQuery = query + ` WHERE tenant_id = ?`;
        modifiedParams = [...params, tenantId];
      } else if (query.toLowerCase().includes('insert into')) {
        // For INSERT, add tenant_id to column list and values
        const insertMatch = query.match(/insert\s+into\s+(\w+)\s*\(([^)]+)\)/i);
        if (insertMatch) {
          const tableName = insertMatch[1];
          const columns = insertMatch[2];
          modifiedQuery = query.replace(
            /insert\s+into\s+\w+\s*\([^)]+\)/i,
            `INSERT INTO ${tableName} (tenant_id, ${columns})`
          );
          modifiedParams = [tenantId, ...params];
        }
      }
    }

    // Execute query
    if (query.trim().toLowerCase().startsWith('select')) {
      return db.all(modifiedQuery, modifiedParams, callback);
    } else if (query.trim().toLowerCase().startsWith('insert')) {
      return db.run(modifiedQuery, modifiedParams, callback);
    } else if (query.trim().toLowerCase().startsWith('update') || query.trim().toLowerCase().startsWith('delete')) {
      return db.run(modifiedQuery, modifiedParams, callback);
    } else {
      return db.run(modifiedQuery, modifiedParams, callback);
    }
  }

  /**
   * Get single row with tenant filter
   */
  getWithTenant(tenantId, query, params = [], callback) {
    const db = this.mainDb;
    let modifiedQuery = query;
    let modifiedParams = [...params];

    const hasTenantFilter = query.toLowerCase().includes('tenant_id');
    if (!hasTenantFilter && tenantId) {
      if (query.toLowerCase().includes('where')) {
        modifiedQuery = query.replace(/where/gi, `WHERE tenant_id = ? AND`);
        modifiedParams = [tenantId, ...params];
      } else {
        modifiedQuery = query + ` WHERE tenant_id = ?`;
        modifiedParams = [...params, tenantId];
      }
    }

    return db.get(modifiedQuery, modifiedParams, callback);
  }

  /**
   * Get all rows with tenant filter
   */
  allWithTenant(tenantId, query, params = [], callback) {
    const db = this.mainDb;
    let modifiedQuery = query;
    let modifiedParams = [...params];

    const hasTenantFilter = query.toLowerCase().includes('tenant_id');
    if (!hasTenantFilter && tenantId) {
      if (query.toLowerCase().includes('where')) {
        modifiedQuery = query.replace(/where/gi, `WHERE tenant_id = ? AND`);
        modifiedParams = [tenantId, ...params];
      } else {
        modifiedQuery = query + ` WHERE tenant_id = ?`;
        modifiedParams = [...params, tenantId];
      }
    }

    return db.all(modifiedQuery, modifiedParams, callback);
  }

  /**
   * Run query with tenant filter
   */
  runWithTenant(tenantId, query, params = [], callback) {
    const db = this.mainDb;
    let modifiedQuery = query;
    let modifiedParams = [...params];

    const hasTenantFilter = query.toLowerCase().includes('tenant_id');
    if (!hasTenantFilter && tenantId) {
      if (query.toLowerCase().includes('insert into')) {
        const insertMatch = query.match(/insert\s+into\s+(\w+)\s*\(([^)]+)\)/i);
        if (insertMatch) {
          const tableName = insertMatch[1];
          const columns = insertMatch[2];
          modifiedQuery = query.replace(
            /insert\s+into\s+\w+\s*\([^)]+\)/i,
            `INSERT INTO ${tableName} (tenant_id, ${columns})`
          );
          modifiedParams = [tenantId, ...params];
        }
      } else if (query.toLowerCase().includes('where')) {
        modifiedQuery = query.replace(/where/gi, `WHERE tenant_id = ? AND`);
        modifiedParams = [tenantId, ...params];
      } else if (query.toLowerCase().includes('update') || query.toLowerCase().includes('delete')) {
        modifiedQuery = query + ` WHERE tenant_id = ?`;
        modifiedParams = [...params, tenantId];
      }
    }

    return db.run(modifiedQuery, modifiedParams, callback);
  }

  /**
   * Close all tenant database connections
   */
  closeAll() {
    Object.values(this.tenantDbs).forEach(db => {
      db.close((err) => {
        if (err) console.error('Error closing tenant database:', err);
      });
    });
    this.tenantDbs = {};
  }
}

module.exports = TenantAwareDB;
