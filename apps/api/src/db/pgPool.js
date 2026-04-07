'use strict';

const { Pool } = require('pg');

function createPgPool() {
  const url = process.env.DATABASE_URL && String(process.env.DATABASE_URL).trim();
  if (!url) {
    throw new Error('DATABASE_URL is required when USE_POSTGRES=true');
  }
  return new Pool({
    connectionString: url,
    max: Math.max(2, parseInt(process.env.PG_POOL_MAX || '20', 10) || 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

module.exports = { createPgPool };
