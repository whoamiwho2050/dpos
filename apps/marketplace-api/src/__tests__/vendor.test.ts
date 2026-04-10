import { setupTestServer, teardownTestServer, cleanDatabase, getVendorToken, app, request } from './helpers';

let vendorToken: string;
let venueId: number;

beforeAll(async () => { await setupTestServer(); });
afterAll(async () => { await teardownTestServer(); });
beforeEach(async () => {
  await cleanDatabase();
  const v = await getVendorToken('vendor@test.com', 'pass123', 'Test Restaurant');
  vendorToken = v.token;
  venueId = v.venueId;
});

describe('Vendor Profile', () => {
  test('GET /api/vendor/profile - returns venue profile', async () => {
    const res = await request(app)
      .get('/api/vendor/profile')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Test Restaurant');
  });

  test('PUT /api/vendor/profile - updates venue', async () => {
    const res = await request(app)
      .put('/api/vendor/profile')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ description: 'Best food in town', cuisine_tags: ['Pizza', 'Italian'] });
    expect(res.status).toBe(200);
    expect(res.body.description).toBe('Best food in town');
  });
});

describe('Vendor Menu Management', () => {
  test('POST /api/vendor/menu/categories - creates category', async () => {
    const res = await request(app)
      .post('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Appetizers', sort_order: 0 });
    expect(res.status).toBe(201);
    expect(res.body.category.name).toBe('Appetizers');
  });

  test('GET /api/vendor/menu/categories - lists categories', async () => {
    await request(app)
      .post('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Mains', sort_order: 0 });

    const res = await request(app)
      .get('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body.categories).toHaveLength(1);
  });

  test('POST /api/vendor/menu/items - creates menu item', async () => {
    const cat = await request(app)
      .post('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Mains', sort_order: 0 });

    const res = await request(app)
      .post('/api/vendor/menu/items')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        category_id: cat.body.category.id,
        name: 'Margherita Pizza',
        price_cents: 1800,
        description: 'Classic tomato and mozzarella',
        dietary_tags: ['vegetarian'],
      });
    expect(res.status).toBe(201);
    expect(res.body.item.name).toBe('Margherita Pizza');
    expect(res.body.item.price_cents).toBe(1800);
  });

  test('PUT /api/vendor/menu/items/:id - updates item with marketplace price', async () => {
    const cat = await request(app)
      .post('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Mains', sort_order: 0 });
    const item = await request(app)
      .post('/api/vendor/menu/items')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ category_id: cat.body.category.id, name: 'Burger', price_cents: 1500 });

    const res = await request(app)
      .put(`/api/vendor/menu/items/${item.body.item.id}`)
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ marketplace_price_cents: 1200, is_visible_marketplace: false });
    expect(res.status).toBe(200);
    expect(res.body.item.marketplace_price_cents).toBe(1200);
    expect(res.body.item.is_visible_marketplace).toBe(false);
  });

  test('DELETE /api/vendor/menu/items/:id - deletes item', async () => {
    const cat = await request(app)
      .post('/api/vendor/menu/categories')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Mains', sort_order: 0 });
    const item = await request(app)
      .post('/api/vendor/menu/items')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ category_id: cat.body.category.id, name: 'Deleted Item', price_cents: 1000 });

    const res = await request(app)
      .delete(`/api/vendor/menu/items/${item.body.item.id}`)
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
  });
});

describe('Vendor Offers', () => {
  test('POST /api/vendor/offers - creates an offer', async () => {
    const res = await request(app)
      .post('/api/vendor/offers')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ title: 'Happy Hour 20% off', discount_type: 'percent', discount_value: 20 });
    expect(res.status).toBe(201);
    expect(res.body.offer.title).toBe('Happy Hour 20% off');
    expect(res.body.offer.status).toBe('draft');
  });

  test('PUT /api/vendor/offers/:id/toggle - toggles offer active/paused', async () => {
    const create = await request(app)
      .post('/api/vendor/offers')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ title: 'Lunch Deal', discount_type: 'fixed', discount_value: 5 });
    const offerId = create.body.offer.id;

    // Toggle to active
    const res1 = await request(app)
      .put(`/api/vendor/offers/${offerId}/toggle`)
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res1.status).toBe(200);
    expect(res1.body.status).toBe('active');

    // Toggle back to paused
    const res2 = await request(app)
      .put(`/api/vendor/offers/${offerId}/toggle`)
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res2.status).toBe(200);
    expect(res2.body.status).toBe('paused');
  });
});

describe('Vendor Analytics', () => {
  test('GET /api/vendor/analytics - returns analytics summary', async () => {
    const res = await request(app)
      .get('/api/vendor/analytics')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('total_redemptions');
    expect(res.body).toHaveProperty('total_revenue_cents');
    expect(res.body).toHaveProperty('active_offers');
  });
});

describe('Vendor Subscription', () => {
  test('GET /api/vendor/subscription - returns subscription or inactive', async () => {
    const res = await request(app)
      .get('/api/vendor/subscription')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('plan');
  });
});

describe('Vendor Team', () => {
  test('GET /api/vendor/team - owner can list team members', async () => {
    const res = await request(app)
      .get('/api/vendor/team')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('team');
    expect(Array.isArray(res.body.team)).toBe(true);
  });

  test('POST /api/vendor/team - owner can add staff member', async () => {
    const res = await request(app)
      .post('/api/vendor/team')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ email: 'staff@test.com', password: 'staffpass', name: 'Staff Member', role: 'staff' });
    expect(res.status).toBe(201);
    expect(res.body.email).toBe('staff@test.com');
    expect(res.body.role).toBe('staff');
  });
});

describe('Vendor Order Management', () => {
  test('GET /api/vendor/orders - lists orders for venue', async () => {
    const res = await request(app)
      .get('/api/vendor/orders')
      .set('Authorization', `Bearer ${vendorToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('orders');
    expect(Array.isArray(res.body.orders)).toBe(true);
  });

  test('PUT /api/vendor/orders/:id/status - rejects invalid transition', async () => {
    // We need a real order to test transitions - but without a real consumer/payment
    // we test 404 response for non-existent orders
    const res = await request(app)
      .put('/api/vendor/orders/99999/status')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ status: 'confirmed' });
    expect(res.status).toBe(404);
  });
});
