import { setupTestServer, teardownTestServer, cleanDatabase, getVendorToken, app, request } from './helpers';

let vendorToken: string;
let venueId: number;

beforeAll(async () => {
  await setupTestServer();
});
afterAll(async () => { await teardownTestServer(); });

beforeEach(async () => {
  await cleanDatabase();
  const v = await getVendorToken('v@test.com', 'pass123', 'Pizza Palace');
  vendorToken = v.token;
  venueId = v.venueId;

  // Publish the venue and add details
  const { getPool } = require('../db/pool');
  const pool = getPool();
  await pool.query(
    `UPDATE venues SET is_published = TRUE, description = 'Great pizza', city = 'Melbourne',
     cuisine_tags = $1, lat = -37.8136, lng = 144.9631 WHERE id = $2`,
    [['Pizza', 'Italian'], venueId]
  );

  // Add a menu category and item
  await pool.query(
    `INSERT INTO menu_categories (venue_id, name, sort_order) VALUES ($1, 'Mains', 0)`,
    [venueId]
  );
  const catResult = await pool.query('SELECT id FROM menu_categories WHERE venue_id = $1', [venueId]);
  const catId = catResult.rows[0].id;
  await pool.query(
    `INSERT INTO menu_items (venue_id, category_id, name, price_cents, is_available, is_visible_marketplace)
     VALUES ($1, $2, 'Margherita', 1800, TRUE, TRUE)`,
    [venueId, catId]
  );
});

describe('Public Venue Endpoints', () => {
  test('GET /api/venues - lists published venues', async () => {
    const res = await request(app).get('/api/venues');
    expect(res.status).toBe(200);
    expect(res.body.venues).toHaveLength(1);
    expect(res.body.venues[0].name).toBe('Pizza Palace');
  });

  test('GET /api/venues - filters by city', async () => {
    const res = await request(app).get('/api/venues?city=Melbourne');
    expect(res.status).toBe(200);
    expect(res.body.venues).toHaveLength(1);

    const res2 = await request(app).get('/api/venues?city=Sydney');
    expect(res2.body.venues).toHaveLength(0);
  });

  test('GET /api/venues - filters by cuisine', async () => {
    const res = await request(app).get('/api/venues?cuisine=Pizza');
    expect(res.status).toBe(200);
    expect(res.body.venues).toHaveLength(1);
  });

  test('GET /api/venues - does not list unpublished venues', async () => {
    const { getPool } = require('../db/pool');
    await getPool().query('UPDATE venues SET is_published = FALSE WHERE id = $1', [venueId]);
    const res = await request(app).get('/api/venues');
    expect(res.body.venues).toHaveLength(0);
  });

  test('GET /api/venues/:slug - returns venue detail', async () => {
    const res = await request(app).get('/api/venues/pizza-palace');
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Pizza Palace');
    expect(res.body.description).toBe('Great pizza');
  });

  test('GET /api/venues/:slug - returns 404 for unknown slug', async () => {
    const res = await request(app).get('/api/venues/nonexistent');
    expect(res.status).toBe(404);
  });

  test('GET /api/venues/:slug/menu - returns visible menu items', async () => {
    const res = await request(app).get('/api/venues/pizza-palace/menu');
    expect(res.status).toBe(200);
    expect(res.body.categories).toHaveLength(1);
    expect(res.body.categories[0].items).toHaveLength(1);
    expect(res.body.categories[0].items[0].name).toBe('Margherita');
  });

  test('GET /api/venues/:slug/reviews - returns empty reviews', async () => {
    const res = await request(app).get('/api/venues/pizza-palace/reviews');
    expect(res.status).toBe(200);
    expect(res.body.reviews).toHaveLength(0);
  });
});
