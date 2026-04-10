import { setupTestServer, teardownTestServer, cleanDatabase, getVendorToken, app, request } from './helpers';
import { getPool } from '../db/pool';

let venueId: number;

beforeAll(async () => { await setupTestServer(); });
afterAll(async () => { await teardownTestServer(); });

beforeEach(async () => {
  await cleanDatabase();
  const v = await getVendorToken('v@test.com', 'pass123', 'Sushi Bar');
  venueId = v.venueId;

  const pool = getPool();
  await pool.query(`UPDATE venues SET is_published = TRUE, city = 'Melbourne', lat = -37.81, lng = 144.96 WHERE id = $1`, [venueId]);

  // Create active offer
  await pool.query(
    `INSERT INTO offers (venue_id, title, discount_type, discount_value, status, offer_type, valid_until)
     VALUES ($1, '20% off lunch', 'percent', 20, 'active', 'both', NOW() + INTERVAL '7 days')`,
    [venueId]
  );
});

describe('Public Deals Endpoints', () => {
  test('GET /api/deals - lists active deals', async () => {
    const res = await request(app).get('/api/deals');
    expect(res.status).toBe(200);
    expect(res.body.deals).toHaveLength(1);
    expect(res.body.deals[0].title).toBe('20% off lunch');
    expect(res.body.deals[0].venue_name).toBe('Sushi Bar');
  });

  test('GET /api/deals - excludes expired deals', async () => {
    const pool = getPool();
    await pool.query(`UPDATE offers SET valid_until = NOW() - INTERVAL '1 day' WHERE venue_id = $1`, [venueId]);
    const res = await request(app).get('/api/deals');
    expect(res.body.deals).toHaveLength(0);
  });

  test('GET /api/deals - excludes paused deals', async () => {
    const pool = getPool();
    await pool.query(`UPDATE offers SET status = 'paused' WHERE venue_id = $1`, [venueId]);
    const res = await request(app).get('/api/deals');
    expect(res.body.deals).toHaveLength(0);
  });

  test('GET /api/deals/nearby - filters by location', async () => {
    const res = await request(app).get('/api/deals/nearby?lat=-37.81&lng=144.96&radius=10');
    expect(res.status).toBe(200);
    expect(res.body.deals.length).toBeGreaterThanOrEqual(1);
  });

  test('GET /api/deals/nearby - returns empty for far location', async () => {
    const res = await request(app).get('/api/deals/nearby?lat=-33.87&lng=151.21&radius=5');
    expect(res.body.deals).toHaveLength(0);
  });
});
