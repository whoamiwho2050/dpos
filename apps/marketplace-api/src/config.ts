import dotenv from 'dotenv';
dotenv.config();

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ports, services } = require('@tkawa/config');

export const config = {
  port: parseInt(process.env.PORT || String(ports.MARKETPLACE_API), 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || 'postgresql://tkawa:tkawa@localhost:5433/marketplace',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6380',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
  jwtConsumerExpiry: process.env.JWT_CONSUMER_EXPIRY || '7d',
  jwtVendorExpiry: process.env.JWT_VENDOR_EXPIRY || '24h',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  syncApiKey: process.env.SYNC_API_KEY || 'dev-sync-key',
  posApiBaseUrl: process.env.POS_API_BASE_URL || services.api.origin,
};
