# PostgreSQL Migration Guide

This guide documents the path from SQLite to PostgreSQL for production deployments.

## Implemented in this repo (Phase 3)

- Set **`USE_POSTGRES=true`** and **`DATABASE_URL`** (see root [`.env.example`](../../.env.example)).
- The server uses the **`pg`** pool ([`server/db/pgPool.js`](../db/pgPool.js)) and a **callback-compatible** adapter ([`server/db/pgCompatDatabase.js`](../db/pgCompatDatabase.js)) so existing `db.run` / `db.get` / `db.all` / `prepare` code paths keep working.
- SQL strings are passed through [`server/db/sqliteSqlToPg.js`](../db/sqliteSqlToPg.js) for common SQLite → PostgreSQL differences.
- **Not covered automatically:** migrating existing SQLite file data; retiring per-tenant `.db` files under `TENANT_DB_PATH`; every possible SQLite-specific query. Validate with integration tests and load tests.

## Why Migrate?

SQLite limitations for commercial use:
- Single-writer lock (no concurrent writes)
- No built-in connection pooling
- Limited to single-server deployments
- No role-based database access control
- File-based storage limits disaster recovery options

## Migration Steps

### 1. Install Dependencies

```bash
npm install pg pg-pool
```

### 2. Schema Conversion

Key SQLite → PostgreSQL changes:
- `AUTOINCREMENT` → `SERIAL` or `GENERATED ALWAYS AS IDENTITY`
- `TEXT` → `TEXT` or `VARCHAR(n)`
- `REAL` → `NUMERIC(10,2)` or `DOUBLE PRECISION`
- `BOOLEAN DEFAULT 1` → `BOOLEAN DEFAULT TRUE`
- `CURRENT_TIMESTAMP` → `NOW()`
- `datetime('now')` → `NOW()`
- `DATE('now')` → `CURRENT_DATE`
- `strftime('%Y-%m-%d', ...)` → `TO_CHAR(..., 'YYYY-MM-DD')`

### 3. Connection Pooling

Replace SQLite db instance with pg-pool:

```javascript
const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'tkawa',
  user: process.env.DB_USER || 'tkawa',
  password: process.env.DB_PASSWORD,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});
```

### 4. Query Adapter

The `dbHelpers.js` module already provides a Promise-based interface.
Update it to use `pool.query()` instead of SQLite callbacks:

```javascript
module.exports = (pool) => {
  const dbGet = async (sql, params = []) => {
    const { rows } = await pool.query(sql, params);
    return rows[0] || null;
  };

  const dbAll = async (sql, params = []) => {
    const { rows } = await pool.query(sql, params);
    return rows;
  };

  const dbRun = async (sql, params = []) => {
    const result = await pool.query(sql, params);
    return { lastID: result.rows[0]?.id, changes: result.rowCount };
  };

  return { dbGet, dbAll, dbRun };
};
```

### 5. Parameter Placeholder Change

SQLite uses `?` placeholders. PostgreSQL uses `$1`, `$2`, etc.

Options:
- Use a query builder like Knex.js that abstracts this
- Write a simple converter: `sql.replace(/\?/g, (_, i) => '$' + (i + 1))`

### 6. Multi-Tenant with PostgreSQL

For true tenant isolation with PostgreSQL:

**Option A: Schema-per-tenant**
```sql
CREATE SCHEMA tenant_123;
SET search_path TO tenant_123;
```

**Option B: Row-level security**
```sql
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON orders
  USING (tenant_id = current_setting('app.tenant_id')::int);
```

### 7. Docker Compose with PostgreSQL

The root [docker-compose.yml](../../docker-compose.yml) includes a **`postgres`** service: host port **5433** → container `5432` (avoids conflicts with a local Postgres on 5432). User/password/database default to **`tkawa`**.

Example generic compose (internal port 5432 only):

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: tkawa
      POSTGRES_USER: tkawa
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  app:
    build: .
    depends_on:
      - db
    environment:
      DB_HOST: db
      DB_PORT: 5432
      DB_NAME: tkawa
      DB_USER: tkawa
      DB_PASSWORD: ${DB_PASSWORD}
```

## Timeline Estimate

| Phase | Effort | Description |
|-------|--------|-------------|
| Schema conversion | 2 days | Convert all CREATE TABLE + ALTER TABLE |
| Query adapter | 1 day | Update dbHelpers, convert `?` to `$N` |
| Route updates | 3 days | Update SQLite-specific syntax in queries |
| Testing | 2 days | Run full test suite against PostgreSQL |
| Data migration | 1 day | Script to export SQLite → import PostgreSQL |

**Total: ~9 days**
