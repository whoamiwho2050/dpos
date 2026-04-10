import { setupTestServer, teardownTestServer, cleanDatabase, app, request } from './helpers';

beforeAll(async () => { await setupTestServer(); });
afterAll(async () => { await teardownTestServer(); });
beforeEach(async () => { await cleanDatabase(); });

describe('Consumer Auth', () => {
  test('POST /api/auth/consumer/register - creates consumer with wallet', async () => {
    const res = await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com', password: 'password123', phone: '0400111222' });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('alice@test.com');
    expect(res.body.user.id).toBeDefined();
  });

  test('POST /api/auth/consumer/register - rejects duplicate email', async () => {
    await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com', password: 'password123' });
    const res = await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com', password: 'other123' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already registered/i);
  });

  test('POST /api/auth/consumer/register - rejects missing fields', async () => {
    const res = await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com' });
    expect(res.status).toBe(400);
  });

  test('POST /api/auth/consumer/login - returns token', async () => {
    await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com', password: 'password123' });
    const res = await request(app)
      .post('/api/auth/consumer/login')
      .send({ email: 'alice@test.com', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  test('POST /api/auth/consumer/login - rejects wrong password', async () => {
    await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com', password: 'password123' });
    const res = await request(app)
      .post('/api/auth/consumer/login')
      .send({ email: 'alice@test.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  test('GET /api/me - returns consumer profile', async () => {
    const reg = await request(app)
      .post('/api/auth/consumer/register')
      .send({ email: 'alice@test.com', password: 'password123' });
    const res = await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${reg.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe('alice@test.com');
  });
});

describe('Vendor Auth', () => {
  test('POST /api/auth/vendor/register - creates vendor + venue', async () => {
    const res = await request(app)
      .post('/api/auth/vendor/register')
      .send({
        email: 'owner@restaurant.com',
        password: 'vendor123',
        name: 'John Owner',
        venue_name: 'Johns Pizza',
        venue_slug: 'johns-pizza',
        city: 'Melbourne',
        address: '100 Collins St',
      });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.venue.slug).toBe('johns-pizza');
    expect(res.body.vendor.role).toBe('owner');
  });

  test('POST /api/auth/vendor/login - returns token with venue_id', async () => {
    await request(app)
      .post('/api/auth/vendor/register')
      .send({
        email: 'owner@restaurant.com',
        password: 'vendor123',
        name: 'John',
        venue_name: 'Johns Pizza',
        venue_slug: 'johns-pizza',
        city: 'Melbourne',
        address: '100 Collins St',
      });
    const res = await request(app)
      .post('/api/auth/vendor/login')
      .send({ email: 'owner@restaurant.com', password: 'vendor123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.vendor.venue_id).toBeDefined();
  });
});
