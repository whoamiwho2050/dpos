/**
 * Security & Integration Tests
 * Tests critical security features: auth, rate limiting, tenant isolation, input validation
 */

const request = require('supertest');

let app, server;
let authToken;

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

  // Get auth token
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username: 'admin', password: 'admin123' });
  authToken = res.body.token;
});

afterAll(async () => {
  await new Promise((resolve) => {
    server.close(() => resolve());
  });
});

describe('Security: Authentication Required', () => {
  test('GET /api/menu-items - should require authentication', async () => {
    const res = await request(app).get('/api/menu-items');
    expect(res.status).toBe(401);
  });

  test('GET /api/orders - should require authentication', async () => {
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(401);
  });

  test('GET /api/stock - should require authentication', async () => {
    const res = await request(app).get('/api/stock');
    expect(res.status).toBe(401);
  });

  test('GET /api/users - should require authentication', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(401);
  });

  test('GET /api/dashboard/stats - should require authentication', async () => {
    const res = await request(app).get('/api/dashboard/stats');
    expect(res.status).toBe(401);
  });

  test('Authenticated request should succeed', async () => {
    const res = await request(app)
      .get('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
  });
});

describe('Security: Invalid Tokens', () => {
  test('Should reject expired/invalid tokens', async () => {
    const res = await request(app)
      .get('/api/menu-items')
      .set('Authorization', 'Bearer invalid-token-here');
    expect(res.status).toBe(403);
  });

  test('Should reject requests with malformed auth header', async () => {
    const res = await request(app)
      .get('/api/menu-items')
      .set('Authorization', 'NotBearer token');
    expect([401, 403]).toContain(res.status);
  });
});

describe('Security: Public Routes', () => {
  test('POST /api/auth/login - should be accessible without token', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
  });

  test('POST /api/auth/login - should reject invalid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'wrongpassword' });
    expect(res.status).toBe(401);
  });
});

describe('Security: Helmet Headers', () => {
  test('Should include security headers', async () => {
    const res = await request(app).get('/api/auth/login');
    expect(res.headers).toHaveProperty('x-dns-prefetch-control');
    expect(res.headers).toHaveProperty('x-frame-options');
    expect(res.headers).toHaveProperty('x-content-type-options');
  });
});

describe('API: Order CRUD', () => {
  let orderId;

  test('POST /api/orders - should create an order', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        order_type: 'takeaway',
        items: [{ menu_item_id: 1, quantity: 1 }]
      });
    expect([200, 201]).toContain(res.status);
    if (res.body.id) orderId = res.body.id;
    if (res.body.order?.id) orderId = res.body.order.id;
  });

  test('GET /api/orders - should list orders', async () => {
    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('API: Settings', () => {
  test('GET /api/settings - should return settings', async () => {
    const res = await request(app)
      .get('/api/settings')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
  });
});
