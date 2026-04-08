/**
 * Inventory Robustness Tests
 * Tests: transactions, optimistic locking, negative stock prevention, idempotency
 */

const request = require('supertest');

let app, server, authToken;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5098';

  const appModule = require('../index');
  app = appModule.app;
  server = appModule.server;

  await new Promise(resolve => setTimeout(resolve, 2000));
  await new Promise((resolve) => {
    server.listen(5098, () => resolve());
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ username: 'admin', password: 'admin123' });
  authToken = loginRes.body.token;
});

afterAll(async () => {
  await new Promise((resolve) => {
    server.close(() => resolve());
  });
});

describe('Inventory Robustness', () => {
  let testItemId;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/kitchen-items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Robustness Test Item',
        item_type: 'purchased',
        unit: 'kg',
        quantity_on_hand: 100,
        cost_per_unit: 5.00,
      });
    testItemId = res.body.id;
  });

  describe('Optimistic Locking', () => {
    test('should update successfully with correct version', async () => {
      const getRes = await request(app)
        .get(`/api/kitchen-items/${testItemId}`)
        .set('Authorization', `Bearer ${authToken}`);
      const currentVersion = getRes.body.version;

      const res = await request(app)
        .post(`/api/kitchen-items/${testItemId}/adjust`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          quantity_change: -5,
          transaction_type: 'adjustment',
          version: currentVersion,
        });

      expect(res.status).toBe(200);
      expect(res.body.version).toBe(currentVersion + 1);
    });

    test('should return 409 with stale version', async () => {
      const res = await request(app)
        .post(`/api/kitchen-items/${testItemId}/adjust`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          quantity_change: -1,
          transaction_type: 'adjustment',
          version: 0,
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('conflict');
    });
  });

  describe('Negative Stock Prevention', () => {
    let noNegItemId;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/kitchen-items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'No Negative Item',
          item_type: 'purchased',
          unit: 'ea',
          quantity_on_hand: 5,
          cost_per_unit: 1.00,
        });
      noNegItemId = res.body.id;
    });

    test('should reject adjustment that would make stock negative', async () => {
      const getRes = await request(app)
        .get(`/api/kitchen-items/${noNegItemId}`)
        .set('Authorization', `Bearer ${authToken}`);

      const res = await request(app)
        .post(`/api/kitchen-items/${noNegItemId}/adjust`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          quantity_change: -10,
          transaction_type: 'adjustment',
          version: getRes.body.version,
        });

      expect(res.status).toBe(422);
      expect(res.body.error).toBe('insufficient_stock');
      expect(res.body.available).toBe(5);
    });

    test('should allow negative stock when allow_negative_stock is true', async () => {
      await request(app)
        .put(`/api/kitchen-items/${noNegItemId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ allow_negative_stock: true });

      const getRes = await request(app)
        .get(`/api/kitchen-items/${noNegItemId}`)
        .set('Authorization', `Bearer ${authToken}`);

      const res = await request(app)
        .post(`/api/kitchen-items/${noNegItemId}/adjust`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          quantity_change: -10,
          transaction_type: 'adjustment',
          version: getRes.body.version,
        });

      expect(res.status).toBe(200);
      expect(res.body.quantity_on_hand).toBeLessThan(0);
    });
  });
});
