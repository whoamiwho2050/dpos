# High API volume and scale (~10,000 customers)

This document describes how the **current tkawa codebase** behaves under load. It is not a performance guarantee; **load test** your own deployment.

## What “10,000 customers” might mean

| Meaning | Rough assessment on the default stack |
|--------|----------------------------------------|
| **10,000 tenants** (separate restaurants on SaaS) | **High risk**: one SQLite database, write serialization, single PM2 instance by default ([ecosystem.config.js](../ecosystem.config.js) uses `instances: 1`). Expect to change database and scaling architecture. |
| **10,000 end customers** (diners / loyalty) across fewer tenants | **More plausible** if traffic is spread and mostly reads; still limited by DB, memory, and rate limits. |
| **10,000 requests** once vs **sustained requests per second** | Very different. The repo does not ship documented SLOs or load-test results. |

## Phase 1 tuning (implemented)

These settings improve **single-node** throughput and correct behavior behind a proxy. They do **not** replace PostgreSQL or horizontal scale (see below).

### Environment variables

Documented in [`.env.example`](../.env.example):

| Variable | Purpose |
|----------|---------|
| `TRUST_PROXY` | When set (e.g. `1`), Express `trust proxy` is enabled so **per-IP rate limits** see the client behind Nginx/ALB/Render. Omit or `0`/`false` for local dev without a proxy. |
| `API_RATE_LIMIT_WINDOW_MS` / `API_RATE_LIMIT_MAX` | Window and max hits for `/api/` (defaults: 60_000 ms, **200**). |
| `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` | Tenant auth login throttling (defaults: 15 min, **20**). |
| `SUPER_ADMIN_AUTH_RATE_LIMIT_WINDOW_MS` / `SUPER_ADMIN_AUTH_RATE_LIMIT_MAX` | Super admin login (defaults: 15 min, **10**). |
| `SQLITE_BUSY_TIMEOUT_MS` | Milliseconds SQLite waits on lock (default **5000**). Applied to main DB and each tenant SQLite file. |
| `SQLITE_SYNCHRONOUS` | `NORMAL`, `FULL`, `EXTRA`, or `OFF` (default **NORMAL**). Weaker than `FULL` can improve write concurrency; understand durability tradeoffs. |

### SQLite load pragmas

[server/utils/sqliteLoadPragmas.js](../server/utils/sqliteLoadPragmas.js) runs **WAL**, **busy_timeout**, and **synchronous** on the main database ([server/index.js](../server/index.js)) and on tenant DB connections ([server/utils/dbQuery.js](../server/utils/dbQuery.js)).

## Current behavior (as implemented)

### API rate limiting

In [server/index.js](../server/index.js):

- **`apiLimiter`**: defaults to **200 requests per minute** per client IP; override with `API_RATE_LIMIT_*`. With `TRUST_PROXY`, “client IP” comes from `X-Forwarded-For` when appropriate.
- **Auth**: stricter defaults; override with `AUTH_RATE_LIMIT_*` and `SUPER_ADMIN_AUTH_RATE_LIMIT_*`.

The app **intentionally caps** per-client API volume; it does not auto-scale throughput beyond that policy. With **`REDIS_URL`** set, rate limits use **Redis** ([`rate-limit-redis`](https://github.com/express-rate-limit/rate-limit-redis)) so limits are **consistent across multiple Node processes**. Without Redis, each process keeps its own in-memory counts.

### Database

- Primary store is **SQLite** via `sqlite3` ([server/index.js](../server/index.js), `DATABASE_PATH` or `server/database.sqlite`).
- **PostgreSQL is not wired** in `server/` today; the README “production path” wording is **aspirational** until a driver, schema, and migrations exist.
- SQLite **serializes writes**; many concurrent writes (orders, sync) remain a bottleneck before “web-scale” traffic. WAL + `busy_timeout` reduce lock errors and improve reader/writer overlap but do not remove the single-writer model.

### Process model

- [ecosystem.config.js](../ecosystem.config.js): **`instances`** defaults to **1**; set environment variable **`PM2_INSTANCES=max`** (or a number) when **`REDIS_URL`** is configured so Socket.IO and rate limits stay coherent across workers. `max_memory_restart: 1G`.
- **Phase 2 (implemented when `REDIS_URL` is set):** [`server/utils/setupRedisScaling.js`](../server/utils/setupRedisScaling.js) attaches **`@socket.io/redis-adapter`** and swaps limiters to Redis-backed stores during bootstrap (before `listen`). Connection failure exits the process (fail fast).
- No built-in distributed cache, job queue, or read replicas in core paths.

### Multi-tenancy

Tenant isolation is enforced in middleware and SQL (correctness). It does **not** add throughput by itself: all tenants share the same app instance and SQLite file unless you shard or migrate the database.

## Short answers

- **High API volume out of the box?** **Not without tuning or architecture changes** (rate limits, DB, horizontal scale).
- **~10,000 customers?** **Depends** on whether those are tenants vs patrons and on traffic shape. **Do not assume** 10k SaaS tenants on SQLite + single instance without evidence from tests.

## Phase 2 (horizontal API + realtime)

| Variable | Purpose |
|----------|---------|
| `REDIS_URL` | e.g. `redis://127.0.0.1:6379` or TLS URL from your provider. Enables `@socket.io/redis-adapter` and Redis-backed rate limiters. If unset, the app uses in-memory limits and the default Socket.IO adapter (single process). |
| `PM2_INSTANCES` | Read by [ecosystem.config.js](../ecosystem.config.js): `max` or an integer (default **1**). Use **`max`** or **N > 1** only with **`REDIS_URL`** set. |

Enable by setting **`REDIS_URL`** (see [`.env.example`](../.env.example)). Use a managed Redis (ElastiCache, Upstash, Redis Cloud, etc.) in production. Place the API behind a **load balancer**; enable **`TRUST_PROXY`** to match hop count. Sticky sessions for Socket.IO are usually **not** required when using the Redis adapter (verify for your client transports).

## Phase 3 (PostgreSQL — optional, best-effort)

| Variable | Purpose |
|----------|---------|
| `USE_POSTGRES` | Set to `true` with **`DATABASE_URL`** (e.g. `postgresql://user:pass@host:5432/dbname`) to use PostgreSQL for the **main** app database via [server/db/pgCompatDatabase.js](../server/db/pgCompatDatabase.js). |
| `PG_POOL_MAX` | Optional pool size (default **20**). |

**What works:** Fresh schema bootstrap (`schema.js`, tracked migrations), most CRUD paths, and automatic SQL rewrites for common SQLite forms (`?` placeholders, `strftime`, `date('now')`, `GROUP_CONCAT`, etc.) in [server/db/sqliteSqlToPg.js](../server/db/sqliteSqlToPg.js).

**Caveats:** This is a **compatibility layer**, not a formally verified SQL translator. **Load-test** your deployment. **Per-tenant SQLite files** ([server/utils/dbQuery.js](../server/utils/dbQuery.js) `getTenantDb`) are still used for sensitive tables when `TENANT_DB_PATH` is set — consolidating that data into PostgreSQL is a further step. **Data migration** from existing `database.sqlite` is not automated here; use pgloader or a custom ETL. See [server/database/POSTGRESQL_MIGRATION.md](../server/database/POSTGRESQL_MIGRATION.md).

## If you need higher scale

1. **Load test** realistic scenarios (e.g. k6, Artillery) on production-like hardware with **`TRUST_PROXY`** matching production.
2. **Move production data** to a server database (e.g. PostgreSQL) with pooling and migrations.
3. **Scale the API**: multiple Node instances behind a load balancer; align **Socket.IO** with Redis adapter if you use multiple nodes.
4. **Revisit rate limits** (per tenant, per API key, paid tiers) and add caching for hot reads where safe.
5. **Observability**: metrics and tracing to find limits before launch.

## Local Docker (Postgres + Redis)

The repo [docker-compose.yml](../docker-compose.yml) includes **`postgres`** (16) and **`redis`** (7) for development.

```bash
docker compose up -d postgres redis
```

Then in `.env` (defaults match compose):

- `DATABASE_URL=postgresql://tkawa:tkawa@localhost:5433/tkawa` (compose maps **5433** → container 5432 to avoid host Postgres on 5432)
- `USE_POSTGRES=true`
- Optional scaling: `REDIS_URL=redis://127.0.0.1:6379`

The default **`app`** service still uses SQLite in a volume; run the API on the host with `npm run server` when testing Postgres locally.

See also: root [README.md](../README.md) (Security, Tech stack).
