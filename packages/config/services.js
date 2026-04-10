/**
 * Service URL builders derived from the central port config.
 *
 * Use these helpers instead of constructing localhost URLs by hand.
 * In production, override via environment variables (e.g. API_URL).
 */

const ports = require('./ports');

const HOST = process.env.DEV_HOST || 'localhost';

/** Build a local dev URL from host + port + optional path. */
function localUrl(port, path = '') {
  return `http://${HOST}:${port}${path}`;
}

const services = {
  // ── Backend service URLs ──────────────────────────────────────
  api: {
    origin: process.env.API_URL || localUrl(ports.API),
    baseUrl: process.env.API_URL ? `${process.env.API_URL}/api` : localUrl(ports.API, '/api'),
  },
  marketplaceApi: {
    origin: process.env.MARKETPLACE_API_URL || localUrl(ports.MARKETPLACE_API),
    baseUrl: process.env.MARKETPLACE_API_URL || localUrl(ports.MARKETPLACE_API),
  },

  // ── Frontend app URLs ─────────────────────────────────────────
  web:                    localUrl(ports.WEB),
  marketplace:            localUrl(ports.MARKETPLACE),
  marketplaceVendor:      localUrl(ports.MARKETPLACE_VENDOR),

  // ── Infrastructure ────────────────────────────────────────────
  postgres: process.env.DATABASE_URL || `postgresql://tkawa:tkawa@${HOST}:${ports.POSTGRES}/tkawa`,
  redis:    process.env.REDIS_URL    || `redis://${HOST}:${ports.REDIS}`,
};

module.exports = services;
