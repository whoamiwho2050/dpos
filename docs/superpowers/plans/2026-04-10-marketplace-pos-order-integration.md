# Marketplace ↔ POS Order Integration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire marketplace takeaway orders into the POS system on vendor confirm, sync 86'd items in real-time, and sync POS order status back to marketplace.

**Architecture:** Three integration points: (1) marketplace-api calls POS inject-order when vendor confirms, (2) POS 86/un86 endpoints push availability to marketplace-api, (3) POS order status changes already sync back (existing code). Also include 86'd status in menu sync payload.

**Tech Stack:** Node.js/Express (POS API), TypeScript/Express (marketplace-api), axios for cross-service calls, SQLite (POS), PostgreSQL (marketplace)

---

### File Map

| Action | File | Responsibility |
|--------|------|----------------|
| Modify | `apps/marketplace-api/src/routes/vendorOrders.ts` | On confirm → call POS inject-order, save pos_order_id |
| Modify | `apps/api/src/index.js` (lines 10200-10235) | 86/un86 endpoints → push to marketplace |
| Modify | `apps/api/src/routes/marketplaceAdmin.js` | Menu sync includes is_available from is_86d |
| Modify | `apps/api/src/routes/posMarketplace.js` | Fix inject-order: add stock deduction + KDS |

---

### Task 1: Marketplace — Inject order to POS on vendor confirm

**Files:**
- Modify: `apps/marketplace-api/src/routes/vendorOrders.ts:55-87`

- [ ] **Step 1: Add axios import and POS API config**

At the top of `vendorOrders.ts`, add:

```typescript
import axios from 'axios';
import { config } from '../config';
```

- [ ] **Step 2: Add POS inject helper function**

Inside `vendorOrderRoutes()`, before the routes, add:

```typescript
  async function injectOrderToPOS(order: any, items: any[], venue: any) {
    if (!venue.tkawa_tenant_id || !venue.is_tkawa_pos) return null;

    const posItems = items.map(item => ({
      pos_item_id: item.pos_item_id || null,
      name: item.name,
      quantity: item.quantity,
      unit_price_cents: item.unit_price_cents,
      notes: item.notes || null,
    }));

    try {
      const { data } = await axios.post(
        `${config.posApiBaseUrl}/api/pos/marketplace/inject-order`,
        {
          marketplace_order_id: order.id,
          tenant_id: venue.tkawa_tenant_id,
          items: posItems,
          customer_name: order.consumer_name || 'Marketplace Customer',
          customer_phone: order.consumer_phone || null,
          pickup_time: order.pickup_time || null,
          special_instructions: order.special_instructions || null,
          discount_cents: order.discount_cents || 0,
          total_cents: order.total_cents || 0,
        },
        {
          headers: { 'X-Sync-Api-Key': config.syncApiKey },
          timeout: 8000,
        }
      );
      return data.pos_order_id || null;
    } catch (err: any) {
      console.error('[VendorOrders] Failed to inject order to POS:', err.message);
      return null;
    }
  }
```

- [ ] **Step 3: Update the status change handler to trigger inject on confirm**

Replace the existing `PUT /api/vendor/orders/:id/status` handler (lines 55-87) with:

```typescript
  router.put('/api/vendor/orders/:id/status', requireVendor, async (req: Request, res: Response) => {
    const { status } = req.body;
    const validTransitions: Record<string, string[]> = {
      pending: ['confirmed', 'cancelled'],
      confirmed: ['preparing', 'cancelled'],
      preparing: ['ready'],
      ready: ['collected'],
    };
    try {
      const order = await dbGet(pool,
        `SELECT o.*, c.name as consumer_name, c.phone as consumer_phone
         FROM takeaway_orders o
         JOIN consumers c ON o.consumer_id = c.id
         WHERE o.id = $1 AND o.venue_id = $2`,
        [req.params.id, req.vendorUser!.venue_id]
      );
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const allowed = validTransitions[order.status];
      if (!allowed || !allowed.includes(status)) {
        res.status(400).json({ error: `Cannot transition from ${order.status} to ${status}` });
        return;
      }

      await dbRun(pool,
        'UPDATE takeaway_orders SET status = $1, updated_at = NOW() WHERE id = $2',
        [status, req.params.id]
      );

      // On confirm: inject order into POS for POS-linked venues
      if (status === 'confirmed') {
        const venue = await dbGet(pool,
          'SELECT id, tkawa_tenant_id, is_tkawa_pos FROM venues WHERE id = $1',
          [req.vendorUser!.venue_id]
        );
        if (venue?.is_tkawa_pos && venue.tkawa_tenant_id) {
          const items = await dbAll(pool,
            `SELECT oi.*, mi.pos_item_id
             FROM takeaway_order_items oi
             LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
             WHERE oi.order_id = $1`,
            [order.id]
          );
          const posOrderId = await injectOrderToPOS(order, items, venue);
          if (posOrderId) {
            await dbRun(pool,
              'UPDATE takeaway_orders SET pos_order_id = $1 WHERE id = $2',
              [posOrderId, order.id]
            );
          }
        }
      }

      res.json({ status });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 4: Test the integration**

```bash
# Get vendor token
VENDOR_TOKEN=$(curl -s -X POST "http://localhost:4100/api/sync/vendor-token" \
  -H "X-Sync-Api-Key: dev-sync-key" -H "Content-Type: application/json" \
  -d '{"tkawa_tenant_id":1}' | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

# Create a test order (need a consumer token too — use existing test data)
# Then confirm it and check POS received the order
curl -s -X PUT "http://localhost:4100/api/vendor/orders/1/status" \
  -H "Authorization: Bearer $VENDOR_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"confirmed"}'

# Verify POS received it
curl -s "http://localhost:5001/api/orders" -H "Authorization: Bearer $POS_TOKEN" -H "x-tenant-id: 1" | grep MKT
```

- [ ] **Step 5: Commit**

```bash
git add apps/marketplace-api/src/routes/vendorOrders.ts
git commit -m "feat: inject marketplace order into POS on vendor confirm"
```

---

### Task 2: POS — Fix inject-order to deduct stock and create KDS ticket

**Files:**
- Modify: `apps/api/src/routes/posMarketplace.js:58-102`

- [ ] **Step 1: Update inject-order to use the same stock deduction as normal orders**

Replace the `POST /api/pos/marketplace/inject-order` handler (lines 58-102) with:

```javascript
  // --- Receive marketplace takeaway order and inject into POS ---
  router.post('/api/pos/marketplace/inject-order', async (req, res) => {
    const syncKey = req.headers['x-sync-api-key'];
    if (syncKey !== (process.env.MARKETPLACE_SYNC_API_KEY || 'dev-sync-key')) {
      return res.status(401).json({ error: 'Invalid sync API key' });
    }

    const { marketplace_order_id, items, customer_name, customer_phone, pickup_time,
            special_instructions, discount_cents, total_cents, tenant_id } = req.body;

    if (!tenant_id) return res.status(400).json({ error: 'tenant_id is required' });

    try {
      const orderNumber = `MKT-${marketplace_order_id}`;

      // Check for duplicate injection
      const existing = await dbGet(
        'SELECT id FROM orders WHERE order_number = ? AND tenant_id = ?',
        [orderNumber, tenant_id]
      );
      if (existing) {
        return res.json({ success: true, pos_order_id: existing.id, order_number: orderNumber, already_existed: true });
      }

      // Calculate subtotal from items
      let subtotal = 0;
      for (const item of (items || [])) {
        subtotal += ((item.unit_price_cents || 0) / 100) * (item.quantity || 1);
      }
      const discount = (discount_cents || 0) / 100;
      const total = total_cents ? total_cents / 100 : subtotal - discount;

      // Create POS order
      const result = await dbRun(
        `INSERT INTO orders (order_number, order_type, status, customer_name, customer_phone,
         notes, source, subtotal, total_amount, discount_amount, tenant_id, created_at, updated_at)
         VALUES (?, 'takeaway', 'pending', ?, ?, ?, 'marketplace', ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [orderNumber, customer_name || 'Marketplace Customer', customer_phone || null,
         special_instructions || null, subtotal, total, discount, tenant_id]
      );
      const posOrderId = result.lastID;

      // Add order items and deduct stock
      for (const item of (items || [])) {
        const posItemId = item.pos_item_id || null;
        const unitPrice = (item.unit_price_cents || 0) / 100;
        const qty = item.quantity || 1;

        await dbRun(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price, price, notes, tenant_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [posOrderId, posItemId, item.name, qty, unitPrice, unitPrice * qty, item.notes || null, tenant_id]
        );

        // Stock deduction: try BOM first, then legacy ingredients
        if (posItemId) {
          try {
            const bomService = require('../services/bomService');
            if (bomService && bomService.deductForSale) {
              await bomService.deductForSale(db, posItemId, qty, posOrderId, tenant_id, null);
            }
          } catch {
            // Fallback: legacy menu_item_ingredients
            const ingredients = await dbAll(
              'SELECT stock_id, quantity_required FROM menu_item_ingredients WHERE menu_item_id = ?',
              [posItemId]
            );
            for (const ing of ingredients) {
              const deductQty = ing.quantity_required * qty;
              await dbRun(
                'UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?',
                [deductQty, ing.stock_id, tenant_id]
              );
            }
          }
        }
      }

      // Emit WebSocket events for kitchen display and order list
      const emitUpdate = req.app?.get?.('emitUpdate');
      if (emitUpdate) {
        const order = await dbGet('SELECT * FROM orders WHERE id = ?', [posOrderId]);
        emitUpdate('order:created', { ...order, tenant_id }, { tenantId: tenant_id });
        emitUpdate('orders:updated', null, { tenantId: tenant_id });
      }

      res.status(201).json({
        success: true,
        pos_order_id: posOrderId,
        order_number: orderNumber,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 2: Make emitUpdate available on the app object**

In `apps/api/src/index.js`, after the `emitUpdate` function is defined, add:

```javascript
app.set('emitUpdate', emitUpdate);
```

Search for `function emitUpdate` in index.js and add this line right after the function definition.

- [ ] **Step 3: Test inject with stock deduction**

```bash
curl -s -X POST "http://localhost:5001/api/pos/marketplace/inject-order" \
  -H "X-Sync-Api-Key: dev-sync-key" -H "Content-Type: application/json" \
  -d '{
    "marketplace_order_id": 999,
    "tenant_id": 1,
    "items": [{"pos_item_id": 1, "name": "Garlic Bread", "quantity": 2, "unit_price_cents": 1200}],
    "customer_name": "Test Mkt Customer",
    "total_cents": 2400
  }'
```

Expected: `{ "success": true, "pos_order_id": <number>, "order_number": "MKT-999" }`

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/routes/posMarketplace.js apps/api/src/index.js
git commit -m "feat: POS inject-order with stock deduction and KDS notification"
```

---

### Task 3: POS — Push 86'd status to marketplace on toggle

**Files:**
- Modify: `apps/api/src/index.js` (lines 10200-10235, the 86/un86 endpoints)

- [ ] **Step 1: Add marketplace sync call to the 86 endpoint**

Find the `POST /api/menu-items/:id/86` handler (line 10200) and add the marketplace sync after the successful update. Replace lines 10200-10216 with:

```javascript
app.post('/api/menu-items/:id/86', authenticateToken, requirePermission('menu.86_item'), (req, res) => {
  const itemId = req.params.id;
  const userId = req.user?.id;

  db.run(`UPDATE menu_items SET is_86d = 1, 86d_at = CURRENT_TIMESTAMP, 86d_by = ? WHERE id = ? AND tenant_id = ?`,
    [userId, itemId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Menu item not found' });

      db.get(`SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?`, [itemId, req.tenantId], (err, item) => {
        if (err) return res.status(500).json({ error: err.message });
        emitUpdate('menu-item:86d', item);
        emitUpdate('menu-items:updated', null);

        // Push 86'd status to marketplace (fire-and-forget)
        const marketplaceSync = require('./services/marketplaceSync');
        marketplaceSync.syncItemAvailability(req.tenantId, parseInt(itemId), false).catch(() => {});

        res.json({ message: 'Item marked as 86\'d', item });
      });
    }
  );
});
```

- [ ] **Step 2: Add marketplace sync call to the un86 endpoint**

Replace lines 10219-10235 with:

```javascript
app.post('/api/menu-items/:id/un86', authenticateToken, requirePermission('menu.86_item'), (req, res) => {
  const itemId = req.params.id;

  db.run(`UPDATE menu_items SET is_86d = 0, 86d_at = NULL, 86d_by = NULL WHERE id = ? AND tenant_id = ?`,
    [itemId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Menu item not found' });

      db.get(`SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?`, [itemId, req.tenantId], (err, item) => {
        if (err) return res.status(500).json({ error: err.message });
        emitUpdate('menu-item:restored', item);
        emitUpdate('menu-items:updated', null);

        // Push un-86'd status to marketplace (fire-and-forget)
        const marketplaceSync = require('./services/marketplaceSync');
        marketplaceSync.syncItemAvailability(req.tenantId, parseInt(itemId), true).catch(() => {});

        res.json({ message: 'Item restored', item });
      });
    }
  );
});
```

- [ ] **Step 3: Test 86 sync**

```bash
POS_TOKEN="<get from login>"
# 86 an item
curl -s -X POST "http://localhost:5001/api/menu-items/1/86" \
  -H "Authorization: Bearer $POS_TOKEN" -H "x-tenant-id: 1"

# Check marketplace — item should be unavailable
curl -s "http://localhost:4100/api/sync/export-menu" \
  -H "X-Sync-Api-Key: dev-sync-key" -H "Content-Type: application/json" \
  -d '{"tkawa_tenant_id":1}' | python3 -c "
import sys,json
items = json.load(sys.stdin).get('items',[])
for i in items[:3]: print(f'{i[\"name\"]}: available={i[\"is_available\"]}')
"

# Un-86 it
curl -s -X POST "http://localhost:5001/api/menu-items/1/un86" \
  -H "Authorization: Bearer $POS_TOKEN" -H "x-tenant-id: 1"
```

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/index.js
git commit -m "feat: push 86'd item status to marketplace in real-time"
```

---

### Task 4: Menu sync — Include 86'd status in POS → marketplace sync

**Files:**
- Modify: `apps/api/src/routes/marketplaceAdmin.js` (the import-menu endpoint)

- [ ] **Step 1: Add is_86d to the items query and sync payload**

In the `POST /api/super-admin/marketplace/tenants/:tenantId/import-menu` handler, update the posItems query to include `is_86d`:

Find:
```javascript
      const posItems = await dbAll(db,
        `SELECT mi.id, mi.name, mi.description, mi.price, mi.category_id,
                mi.image_url, mi.is_available, mi.allergens,
                mc.name as category_name
         FROM menu_items mi
         LEFT JOIN menu_categories mc ON mc.id = mi.category_id AND mc.tenant_id = mi.tenant_id
         WHERE mi.tenant_id = ?
         ORDER BY mc.display_order, mi.display_order, mi.name`,
        [tenantId]
      );
```

Replace with:
```javascript
      const posItems = await dbAll(db,
        `SELECT mi.id, mi.name, mi.description, mi.price, mi.category_id,
                mi.image_url, mi.is_available, mi.is_86d, mi.allergens,
                mc.name as category_name
         FROM menu_items mi
         LEFT JOIN menu_categories mc ON mc.id = mi.category_id AND mc.tenant_id = mi.tenant_id
         WHERE mi.tenant_id = ?
         ORDER BY mc.display_order, mi.display_order, mi.name`,
        [tenantId]
      );
```

Then update the item mapping to use 86'd status:

Find:
```javascript
          is_available: !!item.is_available,
```

Replace with:
```javascript
          is_available: !!item.is_available && !item.is_86d,
```

- [ ] **Step 2: Commit**

```bash
git add apps/api/src/routes/marketplaceAdmin.js
git commit -m "feat: include 86'd status in POS→marketplace menu sync"
```

---

### Task 5: Verify end-to-end flow

- [ ] **Step 1: Restart both APIs**

```bash
lsof -ti :5001,4100 | xargs kill -9
cd apps/marketplace-api && npx tsx src/index.ts &
cd apps/api && node src/index.js &
```

- [ ] **Step 2: Test full order flow**

1. Create a marketplace order (via consumer endpoint or test data)
2. Confirm it via vendor dashboard
3. Verify POS received `MKT-{id}` order with stock deductions
4. Change POS order status to `preparing` → verify marketplace syncs
5. Complete POS order → verify marketplace shows `collected`

- [ ] **Step 3: Test 86'd flow**

1. 86 an item in POS
2. Verify marketplace hides it
3. Un-86 the item
4. Verify marketplace shows it again

- [ ] **Step 4: Test menu sync includes 86'd**

1. 86 a few items in POS
2. Run menu sync from SuperAdmin
3. Verify synced items have `is_available: false` for 86'd items

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: complete marketplace ↔ POS order and 86'd integration"
```
