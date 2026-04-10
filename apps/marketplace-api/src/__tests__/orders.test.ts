import { setupTestServer, teardownTestServer, cleanDatabase, getConsumerToken, getVendorToken, app, request } from './helpers';
import { getPool } from '../db/pool';

let consumerToken: string;
let venueId: number;
let menuItemId: number;

beforeAll(async () => { await setupTestServer(); });
afterAll(async () => { await teardownTestServer(); });

beforeEach(async () => {
  await cleanDatabase();
  consumerToken = await getConsumerToken('order@test.com', 'pass123');
  const v = await getVendorToken('vendor@test.com', 'pass123', 'Order Venue');
  venueId = v.venueId;

  const pool = getPool();
  await pool.query('UPDATE venues SET is_published = TRUE WHERE id = $1', [venueId]);

  const catResult = await pool.query(
    `INSERT INTO menu_categories (venue_id, name, sort_order) VALUES ($1, 'Mains', 0) RETURNING id`,
    [venueId]
  );
  const itemResult = await pool.query(
    `INSERT INTO menu_items (venue_id, category_id, name, price_cents, is_available, is_visible_marketplace)
     VALUES ($1, $2, 'Burger', 1500, TRUE, TRUE) RETURNING id`,
    [venueId, catResult.rows[0].id]
  );
  menuItemId = itemResult.rows[0].id;
});

describe('Takeaway Order Endpoints', () => {
  test('POST /api/orders - creates takeaway order', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        venue_id: venueId,
        payment_method: 'stripe',
        pickup_time: new Date(Date.now() + 3600000).toISOString(),
        items: [{ menu_item_id: menuItemId, quantity: 2, modifiers: [] }],
      });
    expect(res.status).toBe(201);
    expect(res.body.order.status).toBe('pending');
    expect(res.body.order.total_cents).toBe(3000);
    expect(res.body.order.items).toHaveLength(1);
  });

  test('POST /api/orders - rejects empty items', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ venue_id: venueId, payment_method: 'stripe', items: [] });
    expect(res.status).toBe(400);
  });

  test('GET /api/orders/:id - returns order detail', async () => {
    const create = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        venue_id: venueId,
        payment_method: 'stripe',
        items: [{ menu_item_id: menuItemId, quantity: 1, modifiers: [] }],
      });

    const res = await request(app)
      .get(`/api/orders/${create.body.order.id}`)
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.order.venue_name).toBe('Order Venue');
  });

  test('GET /api/orders - lists consumer orders', async () => {
    await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        venue_id: venueId,
        payment_method: 'stripe',
        items: [{ menu_item_id: menuItemId, quantity: 1, modifiers: [] }],
      });

    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${consumerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.orders).toHaveLength(1);
  });
});
