import { setupTestServer, teardownTestServer, cleanDatabase, getConsumerToken, getVendorToken, app, request } from './helpers';
import { getPool } from '../db/pool';

let consumerToken: string;
let venueId: number;
let offerId: number;

beforeAll(async () => { await setupTestServer(); });
afterAll(async () => { await teardownTestServer(); });

beforeEach(async () => {
  await cleanDatabase();
  consumerToken = await getConsumerToken('consumer@test.com', 'pass123');
  const v = await getVendorToken('vendor@test.com', 'pass123', 'Test Venue');
  venueId = v.venueId;

  const pool = getPool();
  await pool.query('UPDATE venues SET is_published = TRUE WHERE id = $1', [venueId]);
  const offerResult = await pool.query(
    `INSERT INTO offers (venue_id, title, discount_type, discount_value, status, offer_type, valid_until)
     VALUES ($1, '20% off', 'percent', 20, 'active', 'both', NOW() + INTERVAL '7 days') RETURNING id`,
    [venueId]
  );
  offerId = offerResult.rows[0].id;
});

describe('Consumer Deal Claiming', () => {
  test('POST /api/deals/:id/claim - claims deal with QR and short code', async () => {
    const res = await request(app)
      .post(`/api/deals/${offerId}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });
    expect(res.status).toBe(201);
    expect(res.body.claim.qr_token).toBeDefined();
    expect(res.body.claim.short_code).toHaveLength(6);
    expect(res.body.claim.status).toBe('claimed');
  });

  test('POST /api/deals/:id/claim - enforces max 2 active claims', async () => {
    await request(app)
      .post(`/api/deals/${offerId}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });

    // Create second offer for second claim
    const pool = getPool();
    const o2 = await pool.query(
      `INSERT INTO offers (venue_id, title, discount_type, discount_value, status, offer_type, valid_until)
       VALUES ($1, '$5 off', 'fixed', 5, 'active', 'both', NOW() + INTERVAL '7 days') RETURNING id`,
      [venueId]
    );
    await request(app)
      .post(`/api/deals/${o2.rows[0].id}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });

    // Third claim should fail
    const o3 = await pool.query(
      `INSERT INTO offers (venue_id, title, discount_type, discount_value, status, offer_type, valid_until)
       VALUES ($1, '10% off', 'percent', 10, 'active', 'both', NOW() + INTERVAL '7 days') RETURNING id`,
      [venueId]
    );
    const res = await request(app)
      .post(`/api/deals/${o3.rows[0].id}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/maximum/i);
  });

  test('GET /api/my-deals - lists claimed deals', async () => {
    await request(app)
      .post(`/api/deals/${offerId}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });

    const res = await request(app)
      .get('/api/my-deals')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.claims).toHaveLength(1);
    expect(res.body.claims[0].offer_title).toBe('20% off');
  });

  test('DELETE /api/my-deals/:id/cancel - cancels a claim', async () => {
    const claim = await request(app)
      .post(`/api/deals/${offerId}/claim`)
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ offer_type: 'dine_in' });

    const res = await request(app)
      .delete(`/api/my-deals/${claim.body.claim.id}/cancel`)
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('cancelled');
  });

  test('POST /api/favourites/:venueId - adds favourite', async () => {
    const res = await request(app)
      .post(`/api/favourites/${venueId}`)
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(201);
  });

  test('DELETE /api/favourites/:venueId - removes favourite', async () => {
    await request(app)
      .post(`/api/favourites/${venueId}`)
      .set('Authorization', `Bearer ${consumerToken}`);
    const res = await request(app)
      .delete(`/api/favourites/${venueId}`)
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
  });

  test('GET /api/notifications - lists notifications', async () => {
    const res = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.notifications).toBeDefined();
  });

  test('GET /api/loyalty - returns loyalty points', async () => {
    const res = await request(app)
      .get('/api/loyalty')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.points_balance).toBe(0);
  });

  test('GET /api/referral - returns referral code', async () => {
    const res = await request(app)
      .get('/api/referral')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.code).toBeDefined();
    expect(res.body.uses_count).toBe(0);
  });
});
