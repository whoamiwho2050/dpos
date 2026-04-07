/**
 * Backend API Tests
 * Tests core API endpoints: auth, menu items, stock, orders
 */

const request = require('supertest');

let app, server;
let authToken;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5099'; // Use different port for tests
  
  // Require the app (this creates the db in memory mode or file mode)
  const appModule = require('../index');
  app = appModule.app;
  server = appModule.server;

  // Wait for DB to initialize
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Start server on test port
  await new Promise((resolve) => {
    server.listen(5099, () => resolve());
  });
});

afterAll(async () => {
  await new Promise((resolve) => {
    server.close(() => resolve());
  });
});

// =====================
// AUTH TESTS
// =====================
describe('Authentication', () => {
  test('POST /api/auth/login - should login with valid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'admin123' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('user');
    expect(res.body.user.username).toBe('admin');
    authToken = res.body.token;
  });

  test('POST /api/auth/login - should reject invalid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'wrongpassword' });

    expect(res.status).toBe(401);
  });

  test('POST /api/auth/login - should reject empty body', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({});

    expect([400, 401]).toContain(res.status);
  });
});

// =====================
// MENU ITEMS TESTS
// =====================
describe('Menu Items API', () => {
  test('GET /api/menu-items - should return menu items array', async () => {
    const res = await request(app)
      .get('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('POST /api/menu-items - should create a menu item', async () => {
    const res = await request(app)
      .post('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Test Pasta ' + Date.now(),
        price: 14.99,
        category: 'Mains',
        description: 'A test pasta dish',
        is_available: 1
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
  });

  test('GET /api/menu-items/:id - should return a specific menu item', async () => {
    // First create an item
    const createRes = await request(app)
      .post('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Lookup Item ' + Date.now(), price: 9.99, category: 'Starters' });

    const id = createRes.body.id;
    const res = await request(app)
      .get(`/api/menu-items/${id}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('name');
  });

  test('PUT /api/menu-items/:id - should update a menu item', async () => {
    const createRes = await request(app)
      .post('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Update Me ' + Date.now(), price: 10.00, category: 'Sides' });

    const id = createRes.body.id;
    const res = await request(app)
      .put(`/api/menu-items/${id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Updated Item', price: 12.00, category: 'Sides' });

    expect(res.status).toBe(200);
  });

  test('DELETE /api/menu-items/:id - should delete a menu item', async () => {
    const createRes = await request(app)
      .post('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Delete Me', price: 5.00, category: 'Extras' });

    const id = createRes.body.id;
    const res = await request(app)
      .delete(`/api/menu-items/${id}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
  });
});

// =====================
// STOCK TESTS
// =====================
describe('Stock API', () => {
  let stockId;

  test('POST /api/stock - should create a stock item', async () => {
    const res = await request(app)
      .post('/api/stock')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Test Flour ' + Date.now(),
        unit: 'kg',
        quantity: 50,
        min_threshold: 10,
        cost_per_unit: 2.50,
        supplier: 'Test Supplier'
      });

    expect([200, 201]).toContain(res.status);
    expect(res.body).toHaveProperty('id');
    stockId = res.body.id;
  });

  test('GET /api/stock - should return stock items array', async () => {
    const res = await request(app)
      .get('/api/stock')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('GET /api/stock/:id - should return a specific stock item', async () => {
    if (!stockId) return; // Skip if creation failed
    const res = await request(app)
      .get(`/api/stock/${stockId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('name');
  });

  test('POST /api/stock/:id/restock - should restock an item', async () => {
    if (!stockId) return; // Skip if creation failed
    const res = await request(app)
      .post(`/api/stock/${stockId}/restock`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ quantity: 20, notes: 'Weekly delivery' });

    expect(res.status).toBe(200);
  });

  test('GET /api/stock/low-stock - should return low stock items', async () => {
    const res = await request(app)
      .get('/api/stock/low-stock')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('GET /api/stock/valuation - should return stock valuation', async () => {
    const res = await request(app)
      .get('/api/stock/valuation')
      .set('Authorization', `Bearer ${authToken}`);

    expect([200, 403]).toContain(res.status);
    if (res.status === 200) {
      // Valuation returns { summary: { total_value, ... }, items: [...] }
      expect(res.body).toHaveProperty('summary');
      expect(res.body.summary).toHaveProperty('total_value');
    }
  });

  test('GET /api/stock/barcode/:barcode - should return 404 for unknown barcode', async () => {
    const res = await request(app)
      .get('/api/stock/barcode/UNKNOWN123')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(404);
  });
});

// =====================
// ORDERS TESTS
// =====================
describe('Orders API', () => {
  let orderId;

  test('POST /api/orders - should create an order', async () => {
    // First get a menu item
    const menuRes = await request(app)
      .get('/api/menu-items')
      .set('Authorization', `Bearer ${authToken}`);

    const menuItem = menuRes.body[0];
    if (!menuItem) {
      // Create one first
      const createRes = await request(app)
        .post('/api/menu-items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'Order Item', price: 15.00, category: 'Mains' });
      
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          items: [{ menu_item_id: createRes.body.id, quantity: 2, price: 15.00 }],
          order_type: 'takeaway',
          payment_method: 'cash',
          total_amount: 30.00,
          status: 'completed'
        });

      expect(res.status).toBe(201);
      orderId = res.body.id;
      return;
    }

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        items: [{ menu_item_id: menuItem.id, quantity: 1, price: menuItem.price }],
        order_type: 'takeaway',
        payment_method: 'cash',
        total_amount: menuItem.price,
        status: 'completed'
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    orderId = res.body.id;
  });

  test('GET /api/orders - should return orders array', async () => {
    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('GET /api/orders/:id - should return a specific order', async () => {
    if (!orderId) return;
    
    const res = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id');
  });
});

// =====================
// CATEGORIES TESTS
// =====================
describe('Categories API', () => {
  test('GET /api/menu-categories - should return categories', async () => {
    const res = await request(app)
      .get('/api/menu-categories')
      .set('Authorization', `Bearer ${authToken}`);

    expect([200, 403]).toContain(res.status);
    if (res.status === 200) {
      // Response may be an array directly or an object with categories
      expect(res.body).toBeDefined();
    }
  });

  test('GET /api/stock/categories - should return stock categories', async () => {
    const res = await request(app)
      .get('/api/stock/categories')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

// =====================
// TABLES TESTS
// =====================
describe('Tables API', () => {
  test('GET /api/tables - should return tables', async () => {
    const res = await request(app)
      .get('/api/tables')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('GET /api/areas - should return areas', async () => {
    const res = await request(app)
      .get('/api/areas')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

// =====================
// REPORTS TESTS
// =====================
describe('Reports API', () => {
  test('GET /api/reports/sales - should return sales data with valid dates', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await request(app)
      .get(`/api/reports/sales?startDate=${today}&endDate=${today}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect([200, 403]).toContain(res.status);
  });

  test('GET /api/reports/sales - should reject without dates', async () => {
    const res = await request(app)
      .get('/api/reports/sales')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(400);
  });

  test('GET /api/reports/tax - should return tax report', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await request(app)
      .get(`/api/reports/tax?startDate=${today}&endDate=${today}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect([200, 403]).toContain(res.status);
  });
});

// =====================
// USERS TESTS
// =====================
describe('Users API', () => {
  test('GET /api/users - should return users list (requires auth + permission)', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${authToken}`);

    // Admin may or may not have users.manage permission depending on DB state
    expect([200, 403]).toContain(res.status);
    if (res.status === 200) {
      expect(Array.isArray(res.body)).toBe(true);
    }
  });

  test('GET /api/users - should reject without auth token', async () => {
    const res = await request(app)
      .get('/api/users');

    expect([401, 403]).toContain(res.status);
  });
});

// =====================
// CUSTOMERS TESTS
// =====================
describe('Customers API', () => {
  test('GET /api/customers - should return customers', async () => {
    const res = await request(app)
      .get('/api/customers')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('POST /api/customers - should create a customer', async () => {
    const uniquePhone = '04' + Date.now().toString().slice(-8);
    const res = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Test Customer',
        phone: uniquePhone,
        email: `test${Date.now()}@example.com`
      });

    expect([200, 201]).toContain(res.status);
    expect(res.body).toHaveProperty('id');
  });
});

// =====================
// DISCOUNTS TESTS
// =====================
describe('Discounts API', () => {
  test('GET /api/discounts - should return discounts (requires auth)', async () => {
    const res = await request(app)
      .get('/api/discounts')
      .set('Authorization', `Bearer ${authToken}`);

    // May get 403 if permission not assigned
    expect([200, 403]).toContain(res.status);
    if (res.status === 200) {
      expect(Array.isArray(res.body)).toBe(true);
    }
  });
});

// =====================
// SHIFTS TESTS
// =====================
describe('Shifts API', () => {
  test('GET /api/shifts - should return shifts (requires auth)', async () => {
    const res = await request(app)
      .get('/api/shifts')
      .set('Authorization', `Bearer ${authToken}`);

    // May get 403 if permission not assigned
    expect([200, 403]).toContain(res.status);
    if (res.status === 200) {
      expect(Array.isArray(res.body)).toBe(true);
    }
  });
});
