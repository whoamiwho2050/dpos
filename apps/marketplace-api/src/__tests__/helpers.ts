import { app, server, start } from '../index';
import { getPool, closePool } from '../db/pool';
import request from 'supertest';

let started = false;

export async function setupTestServer() {
  if (!started) {
    process.env.NODE_ENV = 'test';
    process.env.PORT = '4199';
    await start();
    started = true;
  }
  return { app, server };
}

export async function teardownTestServer() {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await closePool();
}

export async function getConsumerToken(email = 'test@example.com', password = 'test1234'): Promise<string> {
  await request(app)
    .post('/api/auth/consumer/register')
    .send({ email, password, phone: '0400000000' });
  const res = await request(app)
    .post('/api/auth/consumer/login')
    .send({ email, password });
  return res.body.token;
}

export async function getVendorToken(
  email = 'vendor@example.com',
  password = 'vendor1234',
  venueName = 'Test Venue'
): Promise<{ token: string; venueId: number }> {
  const res = await request(app)
    .post('/api/auth/vendor/register')
    .send({
      email,
      password,
      name: 'Test Vendor',
      venue_name: venueName,
      venue_slug: venueName.toLowerCase().replace(/\s+/g, '-'),
      city: 'Melbourne',
      address: '123 Test St',
    });
  return { token: res.body.token, venueId: res.body.venue.id };
}

export async function cleanDatabase() {
  const pool = getPool();
  const tables = [
    'audit_log', 'disputes', 'device_fingerprints', 'price_change_log',
    'consumer_trust', 'venue_trust',
    'push_notifications', 'loyalty_transactions', 'loyalty_points', 'referral_codes',
    'takeaway_order_items', 'takeaway_orders',
    'redemptions', 'claimed_offers', 'offer_timeslots', 'offers',
    'reviews', 'favourites',
    'modifiers', 'menu_item_modifier_groups', 'modifier_groups', 'menu_items', 'menu_categories',
    'wallet_transactions', 'wallet_accounts',
    'venue_subscriptions', 'vendor_users', 'venues', 'consumers',
  ];
  for (const table of tables) {
    await pool.query(`DELETE FROM ${table}`);
  }
}

export { app, request };
