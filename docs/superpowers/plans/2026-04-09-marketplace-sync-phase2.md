# Marketplace Sync Service (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bridge the existing POS API and the new Marketplace API so that menu data, 86'd status, orders, and redemptions flow between systems in real-time.

**Architecture:** Add a marketplace sync service module to the existing POS API (`apps/api`) that pushes events to the Marketplace API's sync endpoints (built in Phase 1). POS-side hooks fire on menu/order/item changes. Three communication tiers: WebSocket (real-time), HTTP webhooks (near-real-time), and periodic batch reconciliation.

**Tech Stack:** Express.js (existing POS API), axios (HTTP calls to marketplace-api), ws (WebSocket), node-cron (batch reconciliation)

**Spec:** `docs/superpowers/specs/2026-04-09-marketplace-design.md` — Sections: "Sync Service", "POS Integration Touchpoints"

---

## File Structure

```
apps/api/src/
├── services/
│   └── marketplaceSync.js          # Core sync service (HTTP + WebSocket client)
├── routes/
│   └── posMarketplace.js           # POS-side marketplace endpoints (redeem, inject-order, active-offers)
└── (existing routes modified to add sync hooks)
    ├── menu.js                     # Add: after menu item create/update/delete → sync
    ├── orders.js                   # Add: after order status change → sync if marketplace order
    └── kitchenItems.js             # Add: after 86 toggle → sync availability
```

---

### Task 1: Marketplace Sync Service Module

**Files:**
- Create: `apps/api/src/services/marketplaceSync.js`

- [ ] **Step 1: Create the sync service**

This is the core module that handles all communication from POS → Marketplace API. It provides methods that route handlers call after mutations.

```js
// apps/api/src/services/marketplaceSync.js
const axios = require('axios');

const MARKETPLACE_API = process.env.MARKETPLACE_API_URL || 'http://localhost:4100';
const SYNC_API_KEY = process.env.MARKETPLACE_SYNC_API_KEY || 'dev-sync-key';

const client = axios.create({
  baseURL: MARKETPLACE_API,
  timeout: 5000,
  headers: { 'X-Sync-Api-Key': SYNC_API_KEY, 'Content-Type': 'application/json' },
});

// Queue for retry on failure
const pendingEvents = [];
let retryTimer = null;

async function send(endpoint, data) {
  try {
    const res = await client.post(endpoint, data);
    return res.data;
  } catch (err) {
    console.error(`[MarketplaceSync] Failed to send to ${endpoint}:`, err.message);
    pendingEvents.push({ endpoint, data, attempts: 0, createdAt: Date.now() });
    scheduleRetry();
    return null;
  }
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    const batch = pendingEvents.splice(0, 10);
    for (const event of batch) {
      if (event.attempts >= 5) {
        console.error(`[MarketplaceSync] Dropping event after 5 attempts:`, event.endpoint);
        continue;
      }
      try {
        await client.post(event.endpoint, event.data);
      } catch {
        event.attempts++;
        pendingEvents.push(event);
      }
    }
    if (pendingEvents.length > 0) scheduleRetry();
  }, 10000); // retry every 10s
}

// --- Public API ---

async function syncMenuIncremental(tenantId, { categories, items, modifierGroups, modifiers }) {
  return send('/api/sync/menu', {
    tkawa_tenant_id: tenantId,
    categories: categories || undefined,
    items: items || undefined,
    modifier_groups: modifierGroups || undefined,
    modifiers: modifiers || undefined,
  });
}

async function syncMenuFull(tenantId) {
  return send('/api/sync/menu/full', { tkawa_tenant_id: tenantId });
}

async function syncItemAvailability(tenantId, posItemId, isAvailable) {
  return send('/api/sync/availability', {
    tkawa_tenant_id: tenantId,
    pos_item_id: posItemId,
    is_available: isAvailable,
  });
}

async function syncOrderStatus(posOrderId, status, tenantId) {
  return send('/api/sync/order-status', {
    pos_order_id: posOrderId,
    status,
    tkawa_tenant_id: tenantId,
  });
}

async function syncRedemption(qrToken, billAmountCents, posOrderId) {
  return send('/api/sync/redemption', {
    qr_token: qrToken,
    bill_amount_cents: billAmountCents,
    pos_order_id: posOrderId,
  });
}

async function syncSaleComplete(posOrderId, totalAmountCents) {
  return send('/api/sync/sale-complete', {
    pos_order_id: posOrderId,
    total_amount_cents: totalAmountCents,
  });
}

async function validateRedemptionCode(code) {
  try {
    const res = await client.post('/api/sync/redemption', { qr_token: code });
    return res.data;
  } catch (err) {
    return { error: err.response?.data?.error || err.message };
  }
}

async function getActiveOffers(tenantId) {
  try {
    // This calls the marketplace API public endpoint filtered by tenant
    const res = await client.get(`/api/venues?tkawa_tenant_id=${tenantId}`);
    return res.data;
  } catch {
    return { offers: [] };
  }
}

function getPendingCount() {
  return pendingEvents.length;
}

module.exports = {
  syncMenuIncremental,
  syncMenuFull,
  syncItemAvailability,
  syncOrderStatus,
  syncRedemption,
  syncSaleComplete,
  validateRedemptionCode,
  getActiveOffers,
  getPendingCount,
};
```

- [ ] **Step 2: Commit**

```bash
git add apps/api/src/services/marketplaceSync.js
git commit -m "feat(api): add marketplace sync service module with retry queue"
```

---

### Task 2: POS-Side Marketplace Routes

**Files:**
- Create: `apps/api/src/routes/posMarketplace.js`

- [ ] **Step 1: Create POS marketplace routes**

These are the endpoints that POS UI calls for marketplace integration: redeem a code, inject a marketplace order, get active offers.

```js
// apps/api/src/routes/posMarketplace.js
const express = require('express');
const marketplaceSync = require('../services/marketplaceSync');

module.exports = function posMarketplaceRoutes(db, { authenticateToken }) {
  const router = express.Router();

  function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
  }
  function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) reject(err); else resolve(this);
      });
    });
  }
  function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
  }

  // --- Validate + apply marketplace discount at POS checkout ---
  router.post('/api/pos/marketplace/redeem', authenticateToken, async (req, res) => {
    const { code, order_id, bill_amount_cents } = req.body;
    if (!code) return res.status(400).json({ error: 'code is required' });

    try {
      // Call marketplace API to process the redemption
      const result = await marketplaceSync.syncRedemption(code, bill_amount_cents || 0, order_id || null);
      if (!result || result.error) {
        return res.status(400).json({ error: result?.error || 'Redemption failed' });
      }

      // Apply discount to POS order if order_id provided
      if (order_id && result.discount_applied_cents) {
        await dbRun(
          `UPDATE orders SET discount_amount = COALESCE(discount_amount, 0) + ?,
           marketplace_redemption_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [result.discount_applied_cents / 100, result.redemption_id || null, order_id]
        );
      }

      res.json({
        success: true,
        discount_applied_cents: result.discount_applied_cents,
        redemption_id: result.redemption_id,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Receive marketplace takeaway order and inject into POS ---
  router.post('/api/pos/marketplace/inject-order', async (req, res) => {
    const syncKey = req.headers['x-sync-api-key'];
    if (syncKey !== (process.env.MARKETPLACE_SYNC_API_KEY || 'dev-sync-key')) {
      return res.status(401).json({ error: 'Invalid sync API key' });
    }

    const { marketplace_order_id, items, customer_name, customer_phone, pickup_time, special_instructions, discount_cents, total_cents } = req.body;

    try {
      const tenantId = req.tenantId || req.body.tenant_id;
      // Create order in POS
      const orderNumber = `MKT-${marketplace_order_id}`;
      const result = await dbRun(
        `INSERT INTO orders (order_number, order_type, status, customer_name, customer_phone,
         notes, source, total_amount, discount_amount, tenant_id, created_at)
         VALUES (?, 'takeaway', 'pending', ?, ?, ?, 'marketplace', ?, ?, ?, CURRENT_TIMESTAMP)`,
        [orderNumber, customer_name || 'Marketplace Customer', customer_phone || null,
         special_instructions || null, (total_cents || 0) / 100, (discount_cents || 0) / 100, tenantId]
      );
      const posOrderId = result.lastID;

      // Add order items
      if (items && items.length > 0) {
        for (const item of items) {
          await dbRun(
            `INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price, notes, tenant_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [posOrderId, item.pos_item_id || null, item.name, item.quantity || 1,
             (item.unit_price_cents || 0) / 100, item.notes || null, tenantId]
          );
        }
      }

      // Notify marketplace of the POS order ID
      await marketplaceSync.syncOrderStatus(posOrderId, 'confirmed', tenantId);

      res.status(201).json({
        success: true,
        pos_order_id: posOrderId,
        order_number: orderNumber,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Get active marketplace offers for this venue ---
  router.get('/api/pos/marketplace/active-offers', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id;
      const result = await marketplaceSync.getActiveOffers(tenantId);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Sync health status ---
  router.get('/api/pos/marketplace/sync-status', authenticateToken, async (req, res) => {
    res.json({
      pending_events: marketplaceSync.getPendingCount(),
      marketplace_api_url: process.env.MARKETPLACE_API_URL || 'http://localhost:4100',
      connected: true,
    });
  });

  return router;
};
```

- [ ] **Step 2: Mount in POS API index.js**

Add to `apps/api/src/index.js` near the other route mounts:

```js
const posMarketplaceRoutes = require('./routes/posMarketplace')(db, { authenticateToken });
app.use('/', posMarketplaceRoutes);
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/routes/posMarketplace.js apps/api/src/index.js
git commit -m "feat(api): add POS-side marketplace endpoints (redeem, inject-order, active-offers)"
```

---

### Task 3: Menu Sync Hooks

**Files:**
- Modify: `apps/api/src/routes/menu.js` — Add sync triggers after menu item CRUD

- [ ] **Step 1: Add sync hooks to menu routes**

Add marketplace sync calls after menu item create, update, and delete operations. The sync service handles failures silently (queues for retry), so this won't break existing POS functionality.

At the top of `menu.js`, require the sync service:
```js
const marketplaceSync = require('../services/marketplaceSync');
```

After each menu item mutation (create/update/delete), add:
```js
// After successful menu item create/update:
const tenantId = req.tenantId ?? req.tenant?.id;
if (tenantId) {
  marketplaceSync.syncMenuIncremental(tenantId, {
    items: [{
      pos_id: itemId,
      pos_category_id: categoryId,
      name: itemName,
      description: description,
      price_cents: Math.round(price * 100),
      dietary_tags: dietaryTags || [],
      is_available: isAvailable !== false,
    }],
  }).catch(() => {}); // fire-and-forget
}
```

After 86 toggle (item availability change):
```js
if (tenantId) {
  marketplaceSync.syncItemAvailability(tenantId, itemId, newAvailability).catch(() => {});
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/api/src/routes/menu.js
git commit -m "feat(api): add marketplace sync hooks to menu item CRUD operations"
```

---

### Task 4: Order Status Sync Hooks

**Files:**
- Modify: `apps/api/src/routes/orders.js` — Add sync triggers after order status changes for marketplace orders

- [ ] **Step 1: Add sync hooks to order routes**

At the top of `orders.js`, require the sync service:
```js
const marketplaceSync = require('../services/marketplaceSync');
```

After order status update (e.g., confirmed → preparing → ready → collected), check if it's a marketplace order and sync:
```js
// After order status change:
if (order.source === 'marketplace' || order.order_number?.startsWith('MKT-')) {
  const tenantId = req.tenantId ?? req.tenant?.id;
  marketplaceSync.syncOrderStatus(order.id, newStatus, tenantId).catch(() => {});

  // If order is completed/collected, sync sale completion
  if (newStatus === 'completed' || newStatus === 'collected') {
    const totalCents = Math.round((order.total_amount || 0) * 100);
    marketplaceSync.syncSaleComplete(order.id, totalCents).catch(() => {});
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/api/src/routes/orders.js
git commit -m "feat(api): add marketplace sync hooks to order status transitions"
```

---

### Task 5: Periodic Batch Reconciliation

**Files:**
- Create: `apps/api/src/services/marketplaceSyncScheduler.js`

- [ ] **Step 1: Create reconciliation scheduler**

```js
// apps/api/src/services/marketplaceSyncScheduler.js
const marketplaceSync = require('./marketplaceSync');

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

async function fullMenuReconciliation(db, tenantId) {
  try {
    // Fetch all menu categories
    const categories = await dbAll(db,
      'SELECT id as pos_id, name, sort_order FROM menu_categories WHERE tenant_id = ?',
      [tenantId]
    );

    // Fetch all active menu items
    const items = await dbAll(db,
      `SELECT id as pos_id, category_id as pos_category_id, name, description,
              CAST(price * 100 AS INTEGER) as price_cents, available as is_available
       FROM menu_items WHERE tenant_id = ? AND active = 1`,
      [tenantId]
    );

    if (categories.length > 0 || items.length > 0) {
      await marketplaceSync.syncMenuIncremental(tenantId, { categories, items });
      console.log(`[SyncScheduler] Full menu reconciliation for tenant ${tenantId}: ${categories.length} categories, ${items.length} items`);
    }
  } catch (err) {
    console.error(`[SyncScheduler] Reconciliation failed for tenant ${tenantId}:`, err.message);
  }
}

function startScheduler(db) {
  // Run every 6 hours
  const INTERVAL = 6 * 60 * 60 * 1000;

  async function reconcileAll() {
    try {
      const tenants = await dbAll(db,
        `SELECT DISTINCT t.id FROM tenants t
         JOIN venues v ON v.tkawa_tenant_id = t.id
         WHERE v.tkawa_tenant_id IS NOT NULL`
      );
      // If the venues table doesn't exist in POS DB, check tenants that have marketplace enabled
      // Fallback: reconcile all tenants
      const allTenants = tenants.length > 0
        ? tenants
        : await dbAll(db, 'SELECT id FROM tenants WHERE subscription_status = ?', ['active']);

      for (const tenant of allTenants) {
        await fullMenuReconciliation(db, tenant.id);
      }
    } catch (err) {
      console.error('[SyncScheduler] Batch reconciliation error:', err.message);
    }
  }

  // Initial run after 30 seconds
  setTimeout(reconcileAll, 30000);

  // Then every 6 hours
  setInterval(reconcileAll, INTERVAL);

  console.log('[SyncScheduler] Marketplace batch reconciliation scheduled every 6 hours');
}

module.exports = { startScheduler, fullMenuReconciliation };
```

- [ ] **Step 2: Start scheduler in POS API index.js**

Add near the server startup in `apps/api/src/index.js`:

```js
// Start marketplace sync scheduler (non-blocking)
if (process.env.MARKETPLACE_SYNC_ENABLED !== 'false') {
  const { startScheduler } = require('./services/marketplaceSyncScheduler');
  startScheduler(db);
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/services/marketplaceSyncScheduler.js apps/api/src/index.js
git commit -m "feat(api): add periodic marketplace menu reconciliation scheduler (every 6h)"
```

---

### Task 6: Add marketplace_redemption_id column to POS orders table

**Files:**
- Create: `apps/api/src/database/migrations/011_marketplace_pos_sync.js`

- [ ] **Step 1: Create migration**

```js
// apps/api/src/database/migrations/011_marketplace_pos_sync.js
module.exports = async function (db) {
  const run = (sql) => new Promise((resolve, reject) => {
    db.run(sql, (err) => (err ? reject(err) : resolve()));
  });

  // Add marketplace fields to orders table
  await run(`ALTER TABLE orders ADD COLUMN marketplace_redemption_id INTEGER`).catch(() => {});
  await run(`ALTER TABLE orders ADD COLUMN source TEXT DEFAULT 'pos'`).catch(() => {});

  // Index for quick lookup of marketplace orders
  await run(`CREATE INDEX IF NOT EXISTS idx_orders_source ON orders(source)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_orders_marketplace_redemption ON orders(marketplace_redemption_id) WHERE marketplace_redemption_id IS NOT NULL`);
};
```

- [ ] **Step 2: Register migration in POS API startup**

In `apps/api/src/index.js`, add after existing migration runs:

```js
await migrator.run('011', 'marketplace_pos_sync', require('./database/migrations/011_marketplace_pos_sync'));
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/database/migrations/011_marketplace_pos_sync.js apps/api/src/index.js
git commit -m "feat(api): add marketplace columns to POS orders table via migration"
```
