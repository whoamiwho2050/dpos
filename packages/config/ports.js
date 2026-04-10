/**
 * Single source of truth for all application ports.
 *
 * Every app and build config should reference these values instead of
 * hard-coding port numbers. Override any port at runtime via the
 * corresponding environment variable (e.g. PORT_API=6001).
 */

const ports = {
  // ── Backend APIs ──────────────────────────────────────────────
  API:                        int(process.env.PORT_API,                        5001),
  MARKETPLACE_API:            int(process.env.PORT_MARKETPLACE_API,            4100),

  // ── Web frontends ─────────────────────────────────────────────
  WEB:                        int(process.env.PORT_WEB,                        3000),
  MARKETPLACE:                int(process.env.PORT_MARKETPLACE,                5173),
  MARKETPLACE_VENDOR:         int(process.env.PORT_MARKETPLACE_VENDOR,         5175),

  // ── Mobile (Expo dev servers) ─────────────────────────────────
  MOBILE:                     int(process.env.PORT_MOBILE,                     8081),
  MARKETPLACE_MOBILE:         int(process.env.PORT_MARKETPLACE_MOBILE,         8082),
  MARKETPLACE_VENDOR_MOBILE:  int(process.env.PORT_MARKETPLACE_VENDOR_MOBILE,  8083),

  // ── Infrastructure ────────────────────────────────────────────
  POSTGRES:                   int(process.env.PORT_POSTGRES,                   5432),
  REDIS:                      int(process.env.PORT_REDIS,                      6379),
  PGBOUNCER:                  int(process.env.PORT_PGBOUNCER,                  6432),
};

function int(envValue, fallback) {
  if (envValue != null && envValue !== '') {
    const parsed = parseInt(envValue, 10);
    if (!isNaN(parsed)) return parsed;
  }
  return fallback;
}

module.exports = ports;
