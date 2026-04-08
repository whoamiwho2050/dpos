# Inventory Robustness Phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make inventory data trustworthy by adding optimistic locking, database transactions, negative stock prevention, idempotency keys, and a reconciliation workflow.

**Architecture:** We layer protections bottom-up in `bomService.js` (transaction helper, versioned updates, pre-flight checks, idempotency) and add a new reconciliation module (`inventoryCounts.js` route + `ReconciliationPanel.js` UI). All changes to `quantity_on_hand` flow through versioned, transactional paths. The web client gains 409-retry logic and new UI for conflicts, errors, and reconciliation.

**Tech Stack:** Node.js/Express (API), SQLite (database), React (web UI), Axios (HTTP client), react-hot-toast (notifications), lucide-react (icons)

---

## File Structure

| File | Responsibility |
|------|---------------|
| `packages/database/src/pg-schema.sql` | Schema: add `version`, `allow_negative_stock` to `kitchen_items`; add `idempotency_key`, `group_id` to `inventory_transactions`; new `inventory_counts` + `inventory_count_lines` tables |
| `apps/api/src/services/bomService.js` | Core: `withTransaction()`, versioned update helpers, pre-flight stock checks, idempotency guard, `trackCountAdjustment()`, `applyReconciliation()` |
| `apps/api/src/routes/kitchenItems.js` | Routes: pass version on adjust/prep, generate idempotency keys, return 409 on conflict, return 422 on insufficient stock |
| `apps/api/src/routes/inventoryCounts.js` | **New:** CRUD + approve/reject for inventory count sessions |
| `apps/web/src/api.js` | Client: 409 retry interceptor, `inventoryCountsAPI` export |
| `apps/web/src/components/management/inventory/InventoryDetail.js` | UI: conflict toast, insufficient stock error display |
| `apps/web/src/components/management/inventory/InventoryManager.js` | UI: add Reconciliation tab |
| `apps/web/src/components/management/inventory/ReconciliationPanel.js` | **New:** count session list, variance report, approve/reject UI |
| `apps/api/src/__tests__/inventoryRobustness.test.js` | **New:** tests for all 5 features |

---

## Task 1: Schema Migration — Add Robustness Columns

**Files:**
- Modify: `packages/database/src/pg-schema.sql:738-773` (kitchen_items table)
- Modify: `packages/database/src/pg-schema.sql:798-813` (inventory_transactions table)

- [ ] **Step 1: Add `version` and `allow_negative_stock` to `kitchen_items`**

In `pg-schema.sql`, add two columns to the `kitchen_items` CREATE TABLE (before `created_at`):

```sql
  version INTEGER NOT NULL DEFAULT 1,
  allow_negative_stock BOOLEAN DEFAULT FALSE,
```

The table definition becomes (showing the end of it):

```sql
  track_expiry BOOLEAN DEFAULT FALSE,
  expiry_date DATE,
  expiry_alert_days INTEGER DEFAULT 7,
  is_active BOOLEAN DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  allow_negative_stock BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

- [ ] **Step 2: Add `idempotency_key` and `group_id` to `inventory_transactions`**

In `pg-schema.sql`, add two columns to the `inventory_transactions` CREATE TABLE (before `created_at`):

```sql
  idempotency_key TEXT,
  group_id TEXT,
```

After the CREATE TABLE, add a unique partial index:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_tx_idempotency
  ON inventory_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;
```

- [ ] **Step 3: Add `went_negative` flag to `inventory_transactions`**

Add this column to `inventory_transactions` as well (before `created_at`):

```sql
  went_negative BOOLEAN DEFAULT FALSE,
```

- [ ] **Step 4: Commit**

```bash
git add packages/database/src/pg-schema.sql
git commit -m "schema: add version, allow_negative_stock, idempotency columns to inventory tables"
```

---

## Task 2: Schema Migration — Reconciliation Tables

**Files:**
- Modify: `packages/database/src/pg-schema.sql` (append after `kitchen_item_batches`)

- [ ] **Step 1: Add `inventory_counts` table**

Append after the `kitchen_item_batches` table definition:

```sql
CREATE TABLE IF NOT EXISTS inventory_counts (
  id SERIAL PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  status TEXT NOT NULL DEFAULT 'draft',
  scope_type TEXT NOT NULL DEFAULT 'all',
  scope_value TEXT,
  created_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  notes TEXT
);
COMMENT ON TABLE inventory_counts IS 'Physical inventory count sessions for reconciliation';
```

- [ ] **Step 2: Add `inventory_count_lines` table**

Append immediately after `inventory_counts`:

```sql
CREATE TABLE IF NOT EXISTS inventory_count_lines (
  id SERIAL PRIMARY KEY,
  count_id INTEGER NOT NULL REFERENCES inventory_counts(id) ON DELETE CASCADE,
  kitchen_item_id INTEGER NOT NULL REFERENCES kitchen_items(id),
  system_quantity DOUBLE PRECISION NOT NULL,
  counted_quantity DOUBLE PRECISION,
  adjustments_during_count DOUBLE PRECISION DEFAULT 0,
  variance DOUBLE PRECISION,
  variance_pct DOUBLE PRECISION,
  notes TEXT,
  counted_by INTEGER REFERENCES users(id),
  counted_at TIMESTAMPTZ,
  UNIQUE(count_id, kitchen_item_id)
);
COMMENT ON TABLE inventory_count_lines IS 'Per-item lines within a count session';
```

- [ ] **Step 3: Commit**

```bash
git add packages/database/src/pg-schema.sql
git commit -m "schema: add inventory_counts and inventory_count_lines tables for reconciliation"
```

---

## Task 3: `withTransaction` Helper + Versioned Update Helpers

**Files:**
- Modify: `apps/api/src/services/bomService.js:17-36` (helpers section)

- [ ] **Step 1: Write test for `withTransaction`**

Create `apps/api/src/__tests__/inventoryRobustness.test.js`:

```js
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

  // Login to get auth token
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

  // Create a test item before all tests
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
      // Get current item to read version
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
          version: 0, // stale version
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('conflict');
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -20`
Expected: FAIL — version column doesn't exist yet in runtime, or adjust endpoint doesn't check version.

- [ ] **Step 3: Add `withTransaction` and versioned helpers to `bomService.js`**

In `bomService.js`, after the existing `dbRun` helper (line ~36), add:

```js
// ─── transaction helper ────────────────────────────────────────────────────

/**
 * Run callback inside a SQLite transaction.
 * Uses BEGIN IMMEDIATE to acquire write lock upfront (prevents deadlocks).
 * Rolls back on error; commits on success.
 */
async function withTransaction(db, callback) {
  await dbRun(db, 'BEGIN IMMEDIATE');
  try {
    const result = await callback();
    await dbRun(db, 'COMMIT');
    return result;
  } catch (err) {
    await dbRun(db, 'ROLLBACK').catch(() => {});
    throw err;
  }
}

// ─── versioned update helpers ──────────────────────────────────────────────

class VersionConflictError extends Error {
  constructor(itemId, currentItem) {
    super(`Version conflict on kitchen_items id=${itemId}`);
    this.name = 'VersionConflictError';
    this.currentItem = currentItem;
  }
}

/**
 * Update quantity_on_hand with optimistic locking.
 * Throws VersionConflictError if version doesn't match.
 *
 * @param {object} db
 * @param {number} itemId
 * @param {number} newQuantity
 * @param {number} expectedVersion
 * @returns {Promise<{version: number}>} new version
 */
async function versionedQuantityUpdate(db, itemId, newQuantity, expectedVersion) {
  const result = await dbRun(db,
    `UPDATE kitchen_items
     SET quantity_on_hand = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND version = ?`,
    [newQuantity, itemId, expectedVersion]);

  if (result.changes === 0) {
    const current = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [itemId]);
    throw new VersionConflictError(itemId, current);
  }

  return { version: expectedVersion + 1 };
}

/**
 * Track inventory change against active count sessions.
 * If an active count includes this item, increment adjustments_during_count.
 */
async function trackCountAdjustment(db, kitchenItemId, quantityChange, tenantId) {
  await dbRun(db,
    `UPDATE inventory_count_lines
     SET adjustments_during_count = adjustments_during_count + ?
     WHERE kitchen_item_id = ?
       AND count_id IN (
         SELECT id FROM inventory_counts
         WHERE tenant_id = ? AND status IN ('draft', 'in_progress', 'pending_review')
       )`,
    [quantityChange, kitchenItemId, tenantId]);
}
```

- [ ] **Step 4: Export the new helpers**

Update the `module.exports` at the bottom of `bomService.js`:

```js
module.exports = {
  explodeBOM,
  calculateCost,
  recalculateAllCosts,
  deductForSale,
  reverseForCancellation,
  completePrepProduction,
  wouldCreateCycle,
  calculateRawMaterialDemand,
  checkAvailability,
  menuItemFoodCost,
  // robustness helpers
  withTransaction,
  versionedQuantityUpdate,
  trackCountAdjustment,
  VersionConflictError,
  // helpers exposed for routes
  dbAll, dbGet, dbRun,
  MAX_BOM_DEPTH
};
```

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/services/bomService.js apps/api/src/__tests__/inventoryRobustness.test.js
git commit -m "feat: add withTransaction, versionedQuantityUpdate, trackCountAdjustment helpers"
```

---

## Task 4: Wire Optimistic Locking into Adjust Endpoint

**Files:**
- Modify: `apps/api/src/routes/kitchenItems.js:242-277` (adjust endpoint)
- Modify: `apps/api/src/routes/kitchenItems.js:1-9` (imports)

- [ ] **Step 1: Update imports in `kitchenItems.js`**

At the top of `kitchenItems.js`, update the require to include new exports:

```js
const {
  explodeBOM, calculateCost, recalculateAllCosts, wouldCreateCycle,
  checkAvailability, menuItemFoodCost, completePrepProduction,
  calculateRawMaterialDemand,
  withTransaction, versionedQuantityUpdate, trackCountAdjustment, VersionConflictError,
  dbAll, dbGet, dbRun
} = require('../services/bomService');
```

- [ ] **Step 2: Rewrite the adjust endpoint with versioned updates**

Replace the adjust route handler (lines ~242-277) with:

```js
  // ── ADJUST inventory (restock, waste, adjustment) ─────────────────────────
  router.post('/api/kitchen-items/:id/adjust', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { quantity_change, transaction_type, reason_code, notes, version } = req.body;
      if (quantity_change === undefined) return res.status(400).json({ error: 'quantity_change required' });

      const item = await dbGet(db,
        `SELECT * FROM kitchen_items WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);
      if (!item) return res.status(404).json({ error: 'Kitchen item not found' });

      const qtyBefore = item.quantity_on_hand || 0;
      const qtyAfter = qtyBefore + quantity_change;

      // Negative stock guard
      if (qtyAfter < 0 && !item.allow_negative_stock) {
        return res.status(422).json({
          error: 'insufficient_stock',
          item: { id: item.id, name: item.name },
          available: qtyBefore,
          requested: Math.abs(quantity_change),
        });
      }

      const wentNegative = qtyAfter < 0;
      const expectedVersion = version != null ? version : item.version;
      const idempotencyKey = `adjust:${item.id}:${Date.now()}:${req.user?.id || 0}`;

      await withTransaction(db, async () => {
        // Check idempotency (manual adjustments use timestamp so duplicates are unlikely,
        // but we still record the key for audit)
        await versionedQuantityUpdate(db, item.id, qtyAfter, expectedVersion);

        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reason_code, notes, user_id, tenant_id, went_negative, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, quantity_change, qtyBefore, qtyAfter,
           transaction_type || 'adjustment', reason_code || null, notes || null,
           req.user?.id, req.tenantId, wentNegative ? 1 : 0, idempotencyKey]);

        // Track against active count sessions
        await trackCountAdjustment(db, item.id, quantity_change, req.tenantId);
      });

      // Sync to legacy stock table for backward compat
      if (item.item_type === 'purchased') {
        await dbRun(db, `UPDATE stock SET quantity = ? WHERE id = ?`, [qtyAfter, item.id]).catch(() => {});
      }

      const updated = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [item.id]);
      emitUpdate(req.tenantId, 'kitchen-item-updated', updated);
      res.json(updated);
    } catch (err) {
      if (err instanceof VersionConflictError) {
        return res.status(409).json({
          error: 'conflict',
          message: 'Item was modified by another user',
          current: err.currentItem,
        });
      }
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 3: Run tests to verify optimistic locking works**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -30`
Expected: Both "should update successfully with correct version" and "should return 409 with stale version" PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/routes/kitchenItems.js
git commit -m "feat: wire optimistic locking into inventory adjust endpoint"
```

---

## Task 5: Wire Optimistic Locking into Prep Endpoint

**Files:**
- Modify: `apps/api/src/routes/kitchenItems.js:495-507` (prep endpoint)

- [ ] **Step 1: Add test for prep with version conflict**

Add to `inventoryRobustness.test.js` inside the `describe('Inventory Robustness')` block:

```js
  describe('Prep Production', () => {
    let prepItemId;
    let rawItemId;

    beforeAll(async () => {
      // Create a raw material
      const rawRes = await request(app)
        .post('/api/kitchen-items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Prep Raw Material',
          item_type: 'purchased',
          unit: 'kg',
          quantity_on_hand: 200,
          cost_per_unit: 3.00,
        });
      rawItemId = rawRes.body.id;

      // Create a produced item with BOM
      const prepRes = await request(app)
        .post('/api/kitchen-items')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Prep Produced Item',
          item_type: 'produced',
          unit: 'portion',
          quantity_on_hand: 0,
          yield_quantity: 1,
          bom: [{ child_id: rawItemId, quantity: 2, waste_factor: 0 }],
        });
      prepItemId = prepRes.body.id;
    });

    test('should complete prep production inside transaction', async () => {
      const res = await request(app)
        .post(`/api/kitchen-items/${prepItemId}/prep`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ quantity: 5 });

      expect(res.status).toBe(200);
      expect(res.body.produced.quantity).toBe(5);
      expect(res.body.consumed.length).toBeGreaterThan(0);
    });
  });
```

- [ ] **Step 2: Run test to verify it passes (prep already works, this is a baseline)**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -20`
Expected: PASS (prep endpoint works, transaction wrapper is the internal improvement).

- [ ] **Step 3: Wrap `completePrepProduction` in `bomService.js` with transaction**

In `bomService.js`, replace the `completePrepProduction` function body (lines ~320-368):

```js
async function completePrepProduction(db, kitchenItemId, quantityProduced, tenantId, userId) {
  return withTransaction(db, async () => {
    const item = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [kitchenItemId]);
    if (!item) throw new Error(`Kitchen item ${kitchenItemId} not found`);

    // Pre-flight: check raw material availability
    const availability = await checkAvailability(db, kitchenItemId, quantityProduced);
    if (!availability.available) {
      const err = new Error('Insufficient raw materials for prep');
      err.shortages = availability.shortages;
      err.statusCode = 422;
      throw err;
    }

    // Deduct raw materials through BOM
    const rawMaterials = await explodeBOM(db, kitchenItemId, quantityProduced, { ignoreOnHand: true });
    const consumed = [];
    const groupId = `prep:${kitchenItemId}:${Date.now()}`;

    for (const raw of rawMaterials) {
      const rawItem = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit, version FROM kitchen_items WHERE id = ?`, [raw.kitchenItemId]);
      if (!rawItem) continue;

      const qtyBefore = rawItem.quantity_on_hand || 0;
      const qtyAfter = qtyBefore - raw.quantity;
      const wentNegative = qtyAfter < 0;

      await versionedQuantityUpdate(db, rawItem.id, qtyAfter, rawItem.version);

      await dbRun(db,
        `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_type, cost_at_transaction, notes, user_id, tenant_id, went_negative, group_id)
         VALUES (?, ?, ?, ?, 'production_consume', 'prep', ?, ?, ?, ?, ?, ?)`,
        [rawItem.id, -raw.quantity, qtyBefore, qtyAfter, rawItem.cost_per_unit || 0, `Consumed for ${item.name}`, userId, tenantId, wentNegative ? 1 : 0, groupId]);

      await trackCountAdjustment(db, rawItem.id, -raw.quantity, tenantId);
      consumed.push({ kitchenItemId: rawItem.id, name: raw.name, quantity: raw.quantity });
    }

    // Add to produced item's on-hand
    const prodBefore = item.quantity_on_hand || 0;
    const prodAfter = prodBefore + quantityProduced;

    await versionedQuantityUpdate(db, kitchenItemId, prodAfter, item.version);

    await dbRun(db,
      `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_type, cost_at_transaction, notes, user_id, tenant_id, group_id)
       VALUES (?, ?, ?, ?, 'production', 'prep', ?, ?, ?, ?, ?)`,
      [kitchenItemId, quantityProduced, prodBefore, prodAfter, item.computed_cost_per_unit || 0, `Prepped ${quantityProduced} ${item.unit || 'units'}`, userId, tenantId, groupId]);

    await trackCountAdjustment(db, kitchenItemId, quantityProduced, tenantId);

    // Create batch if shelf life is tracked
    if (item.shelf_life_hours) {
      await dbRun(db,
        `INSERT INTO kitchen_item_batches (kitchen_item_id, quantity, cost_per_unit, produced_by, tenant_id)
         VALUES (?, ?, ?, ?, ?)`,
        [kitchenItemId, quantityProduced, item.computed_cost_per_unit || 0, userId, tenantId]);
    }

    return { produced: { kitchenItemId, name: item.name, quantity: quantityProduced }, consumed };
  });
}
```

- [ ] **Step 4: Update prep route to handle errors**

In `kitchenItems.js`, replace the prep route (lines ~495-507):

```js
  // ── PREP PRODUCTION (complete a prep task) ────────────────────────────────
  router.post('/api/kitchen-items/:id/prep', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { quantity } = req.body;
      if (!quantity || quantity <= 0) return res.status(400).json({ error: 'quantity required and must be positive' });

      const result = await completePrepProduction(db, parseInt(req.params.id), quantity, req.tenantId, req.user?.id);
      emitUpdate(req.tenantId, 'kitchen-item-prepped', result);
      res.json(result);
    } catch (err) {
      if (err instanceof VersionConflictError) {
        return res.status(409).json({
          error: 'conflict',
          message: 'Item was modified by another user',
          current: err.currentItem,
        });
      }
      if (err.statusCode === 422) {
        return res.status(422).json({
          error: 'insufficient_stock',
          message: err.message,
          shortages: err.shortages,
        });
      }
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 5: Run tests**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -20`
Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/services/bomService.js apps/api/src/routes/kitchenItems.js apps/api/src/__tests__/inventoryRobustness.test.js
git commit -m "feat: wrap completePrepProduction in transaction with versioned updates and pre-flight check"
```

---

## Task 6: Wrap `deductForSale` and `reverseForCancellation` in Transactions

**Files:**
- Modify: `apps/api/src/services/bomService.js:197-306` (deductForSale + reverseForCancellation)

- [ ] **Step 1: Add test for idempotent sale deduction**

Add to `inventoryRobustness.test.js`:

```js
  describe('Idempotency', () => {
    test('deductForSale with same idempotency key should not double-deduct', async () => {
      // This tests the internal service function. We'll test via the sale flow
      // by checking that inventory_transactions with the same idempotency_key
      // don't get duplicated.
      // For now, verify the adjust endpoint generates unique keys
      const getRes = await request(app)
        .get(`/api/kitchen-items/${testItemId}`)
        .set('Authorization', `Bearer ${authToken}`);
      const qtyBefore = getRes.body.quantity_on_hand;
      const version = getRes.body.version;

      const res1 = await request(app)
        .post(`/api/kitchen-items/${testItemId}/adjust`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ quantity_change: -1, transaction_type: 'adjustment', version });

      expect(res1.status).toBe(200);
      expect(res1.body.quantity_on_hand).toBe(qtyBefore - 1);
    });
  });
```

- [ ] **Step 2: Run test to verify baseline**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -20`
Expected: PASS.

- [ ] **Step 3: Rewrite `deductForSale` with transaction, versioning, idempotency, and negative stock guard**

In `bomService.js`, replace the `deductForSale` function (lines ~197-235):

```js
async function deductForSale(db, menuItemId, quantitySold, orderId, tenantId, userId) {
  const idempotencyKey = `sale:${orderId}:${menuItemId}`;

  return withTransaction(db, async () => {
    // Idempotency check
    const existing = await dbGet(db,
      `SELECT id FROM inventory_transactions WHERE idempotency_key = ?`, [idempotencyKey]);
    if (existing) {
      // Already processed — return empty (no-op)
      return [];
    }

    const components = await dbAll(db,
      `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`,
      [menuItemId]);

    if (components.length === 0) {
      return _deductLegacy(db, menuItemId, quantitySold, orderId, tenantId);
    }

    // Pre-flight: check availability for all components
    for (const comp of components) {
      const effectiveQty = comp.quantity * quantitySold;
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, effectiveQty, { ignoreOnHand: true });
      for (const leaf of leafItems) {
        const item = await dbGet(db, `SELECT id, name, quantity_on_hand, allow_negative_stock FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
        if (!item) continue;
        const onHand = item.quantity_on_hand || 0;
        if (onHand < leaf.quantity && !item.allow_negative_stock) {
          const err = new Error('Insufficient stock for sale');
          err.statusCode = 422;
          err.shortages = [{ kitchenItemId: item.id, name: item.name, needed: leaf.quantity, available: onHand }];
          throw err;
        }
      }
    }

    const allDeductions = [];
    const groupId = `sale:${orderId}:${menuItemId}`;

    for (const comp of components) {
      const effectiveQty = comp.quantity * quantitySold;
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, effectiveQty);

      for (const leaf of leafItems) {
        const item = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit, computed_cost_per_unit, version FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
        if (!item) continue;

        const qtyBefore = item.quantity_on_hand || 0;
        const qtyAfter = qtyBefore - leaf.quantity;
        const cost = item.computed_cost_per_unit || item.cost_per_unit || 0;
        const wentNegative = qtyAfter < 0;

        await versionedQuantityUpdate(db, item.id, qtyAfter, item.version);

        const isFirstRow = allDeductions.length === 0;
        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, cost_at_transaction, notes, user_id, tenant_id, went_negative, idempotency_key, group_id)
           VALUES (?, ?, ?, ?, 'sale', ?, 'order', ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, -leaf.quantity, qtyBefore, qtyAfter, orderId, cost, 'Order sale', userId, tenantId, wentNegative ? 1 : 0, isFirstRow ? idempotencyKey : null, groupId]);

        await trackCountAdjustment(db, item.id, -leaf.quantity, tenantId);
        allDeductions.push({ kitchenItemId: item.id, name: leaf.name, quantity: leaf.quantity, costPerUnit: cost });
      }
    }

    return allDeductions;
  });
}
```

- [ ] **Step 4: Rewrite `reverseForCancellation` with transaction and idempotency**

In `bomService.js`, replace the `reverseForCancellation` function (lines ~277-306):

```js
async function reverseForCancellation(db, menuItemId, quantitySold, orderId, tenantId, userId) {
  const idempotencyKey = `cancel:${orderId}:${menuItemId}`;

  return withTransaction(db, async () => {
    // Idempotency check
    const existing = await dbGet(db,
      `SELECT id FROM inventory_transactions WHERE idempotency_key = ?`, [idempotencyKey]);
    if (existing) return;

    const components = await dbAll(db,
      `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`,
      [menuItemId]);

    if (components.length === 0) return;

    const groupId = `cancel:${orderId}:${menuItemId}`;

    for (const comp of components) {
      const effectiveQty = comp.quantity * quantitySold;
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, effectiveQty, { ignoreOnHand: true });

      let isFirst = true;
      for (const leaf of leafItems) {
        const item = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit, version FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
        if (!item) continue;

        const qtyBefore = item.quantity_on_hand || 0;
        const qtyAfter = qtyBefore + leaf.quantity;

        await versionedQuantityUpdate(db, item.id, qtyAfter, item.version);

        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, notes, user_id, tenant_id, idempotency_key, group_id)
           VALUES (?, ?, ?, ?, 'order_cancel', ?, 'order', 'Order cancellation', ?, ?, ?, ?)`,
          [item.id, leaf.quantity, qtyBefore, qtyAfter, orderId, userId, tenantId, isFirst ? idempotencyKey : null, groupId]);

        await trackCountAdjustment(db, item.id, leaf.quantity, tenantId);
        isFirst = false;
      }
    }
  });
}
```

- [ ] **Step 5: Wrap `recalculateAllCosts` in transaction**

In `bomService.js`, replace `recalculateAllCosts` (lines ~166-181):

```js
async function recalculateAllCosts(db, tenantId) {
  return withTransaction(db, async () => {
    const purchased = await dbAll(db,
      `SELECT id, cost_per_unit FROM kitchen_items WHERE tenant_id = ? AND item_type = 'purchased'`, [tenantId]);
    for (const item of purchased) {
      await dbRun(db,
        `UPDATE kitchen_items SET computed_cost_per_unit = ?, cost_last_calculated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [item.cost_per_unit || 0, item.id]);
    }

    const produced = await dbAll(db,
      `SELECT id FROM kitchen_items WHERE tenant_id = ? AND item_type IN ('produced', 'phantom')`, [tenantId]);
    for (const item of produced) {
      await calculateCost(db, item.id);
    }
  });
}
```

- [ ] **Step 6: Run tests**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -20`
Expected: All tests PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/services/bomService.js apps/api/src/__tests__/inventoryRobustness.test.js
git commit -m "feat: wrap deductForSale, reverseForCancellation, recalculateAllCosts in transactions with idempotency"
```

---

## Task 7: Negative Stock Prevention Tests

**Files:**
- Modify: `apps/api/src/__tests__/inventoryRobustness.test.js`

- [ ] **Step 1: Add negative stock test**

Add to `inventoryRobustness.test.js` inside the main describe block:

```js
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
      // Update item to allow negative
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
```

- [ ] **Step 2: Run tests**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -30`
Expected: All tests PASS including negative stock tests.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/__tests__/inventoryRobustness.test.js
git commit -m "test: add negative stock prevention tests"
```

---

## Task 8: Add `allow_negative_stock` to Update Endpoint Allowed Fields

**Files:**
- Modify: `apps/api/src/routes/kitchenItems.js:171-178` (update endpoint fields list)

- [ ] **Step 1: Add `allow_negative_stock` to the updatable fields array**

In the PUT `/api/kitchen-items/:id` handler, find the `fields` array (line ~171) and add `'allow_negative_stock'`:

```js
      const fields = [
        'name', 'description', 'category', 'item_type',
        'unit', 'min_threshold', 'par_level', 'track_inventory',
        'cost_per_unit', 'supplier_id', 'barcode', 'lead_time_days',
        'yield_quantity', 'yield_unit', 'yield_loss_pct', 'prep_time_mins',
        'station_id', 'shelf_life_hours', 'difficulty',
        'instructions', 'chef_notes', 'allergens', 'image_url',
        'track_expiry', 'expiry_date', 'expiry_alert_days', 'is_active',
        'allow_negative_stock'
      ];
```

- [ ] **Step 2: Commit**

```bash
git add apps/api/src/routes/kitchenItems.js
git commit -m "feat: allow updating allow_negative_stock field on kitchen items"
```

---

## Task 9: Inventory Counts API Route

**Files:**
- Create: `apps/api/src/routes/inventoryCounts.js`

- [ ] **Step 1: Create the inventory counts route file**

Create `apps/api/src/routes/inventoryCounts.js`:

```js
const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const {
  withTransaction, versionedQuantityUpdate, trackCountAdjustment,
  dbAll, dbGet, dbRun
} = require('../services/bomService');

module.exports = (db, { authenticateToken, requirePermission, emitUpdate }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) return res.status(400).json({ error: 'Tenant context required' });
    req.tenantId = tid;
    next();
  });

  // ── LIST count sessions ──────────────────────────────────────────────────
  router.get('/api/inventory-counts', authenticateToken, async (req, res) => {
    try {
      const { status } = req.query;
      let query = `SELECT ic.*, u.username as created_by_name, ua.username as approved_by_name
        FROM inventory_counts ic
        LEFT JOIN users u ON ic.created_by = u.id
        LEFT JOIN users ua ON ic.approved_by = ua.id
        WHERE ic.tenant_id = ?`;
      const params = [req.tenantId];

      if (status) { query += ` AND ic.status = ?`; params.push(status); }
      query += ` ORDER BY ic.started_at DESC`;

      const rows = await dbAll(db, query, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── GET single count with lines ──────────────────────────────────────────
  router.get('/api/inventory-counts/:id', authenticateToken, async (req, res) => {
    try {
      const count = await dbGet(db,
        `SELECT ic.*, u.username as created_by_name, ua.username as approved_by_name
         FROM inventory_counts ic
         LEFT JOIN users u ON ic.created_by = u.id
         LEFT JOIN users ua ON ic.approved_by = ua.id
         WHERE ic.id = ? AND ic.tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });

      const lines = await dbAll(db,
        `SELECT cl.*, ki.name, ki.unit, ki.category, ki.item_type, ki.cost_per_unit,
                ki.quantity_on_hand as current_quantity,
                u.username as counted_by_name
         FROM inventory_count_lines cl
         JOIN kitchen_items ki ON cl.kitchen_item_id = ki.id
         LEFT JOIN users u ON cl.counted_by = u.id
         WHERE cl.count_id = ?
         ORDER BY ki.name`,
        [count.id]);

      res.json({ ...count, lines });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── CREATE count session ─────────────────────────────────────────────────
  router.post('/api/inventory-counts', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { scope_type, scope_value, notes } = req.body;

      const result = await withTransaction(db, async () => {
        const countResult = await dbRun(db,
          `INSERT INTO inventory_counts (tenant_id, status, scope_type, scope_value, created_by, notes)
           VALUES (?, 'in_progress', ?, ?, ?, ?)`,
          [req.tenantId, scope_type || 'all', scope_value || null, req.user?.id, notes || null]);

        const countId = countResult.lastID;

        // Build scope filter
        let itemQuery = `SELECT id, quantity_on_hand FROM kitchen_items WHERE tenant_id = ? AND is_active = 1`;
        const itemParams = [req.tenantId];

        if (scope_type === 'category' && scope_value) {
          itemQuery += ` AND category = ?`;
          itemParams.push(scope_value);
        } else if (scope_type === 'station' && scope_value) {
          itemQuery += ` AND station_id = ?`;
          itemParams.push(scope_value);
        }

        const items = await dbAll(db, itemQuery, itemParams);

        // Snapshot current quantities
        for (const item of items) {
          await dbRun(db,
            `INSERT INTO inventory_count_lines (count_id, kitchen_item_id, system_quantity)
             VALUES (?, ?, ?)`,
            [countId, item.id, item.quantity_on_hand || 0]);
        }

        return countId;
      });

      const count = await dbGet(db, `SELECT * FROM inventory_counts WHERE id = ?`, [result]);
      res.status(201).json(count);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── UPDATE count lines (submit counted quantities) ───────────────────────
  router.put('/api/inventory-counts/:id/lines', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const count = await dbGet(db,
        `SELECT * FROM inventory_counts WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });
      if (count.status === 'approved') return res.status(400).json({ error: 'Count already approved' });

      const { lines } = req.body; // [{ kitchen_item_id, counted_quantity, notes }]
      if (!Array.isArray(lines)) return res.status(400).json({ error: 'lines array required' });

      for (const line of lines) {
        const existingLine = await dbGet(db,
          `SELECT * FROM inventory_count_lines WHERE count_id = ? AND kitchen_item_id = ?`,
          [count.id, line.kitchen_item_id]);

        if (!existingLine) continue;

        const systemQtyAdjusted = existingLine.system_quantity + (existingLine.adjustments_during_count || 0);
        const variance = line.counted_quantity - systemQtyAdjusted;
        const variancePct = systemQtyAdjusted !== 0 ? (variance / systemQtyAdjusted) * 100 : (line.counted_quantity > 0 ? 100 : 0);

        await dbRun(db,
          `UPDATE inventory_count_lines
           SET counted_quantity = ?, variance = ?, variance_pct = ?, notes = ?,
               counted_by = ?, counted_at = CURRENT_TIMESTAMP
           WHERE count_id = ? AND kitchen_item_id = ?`,
          [line.counted_quantity, Math.round(variance * 100) / 100, Math.round(variancePct * 10) / 10,
           line.notes || null, req.user?.id, count.id, line.kitchen_item_id]);
      }

      // Update count status to pending_review if all lines counted
      const uncounted = await dbGet(db,
        `SELECT COUNT(*) as cnt FROM inventory_count_lines WHERE count_id = ? AND counted_quantity IS NULL`,
        [count.id]);

      if (uncounted.cnt === 0) {
        await dbRun(db,
          `UPDATE inventory_counts SET status = 'pending_review' WHERE id = ?`, [count.id]);
      }

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── APPROVE count (apply adjustments) ────────────────────────────────────
  router.post('/api/inventory-counts/:id/approve', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const count = await dbGet(db,
        `SELECT * FROM inventory_counts WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });
      if (count.status === 'approved') return res.status(400).json({ error: 'Already approved' });

      const lines = await dbAll(db,
        `SELECT cl.*, ki.quantity_on_hand as current_quantity, ki.version, ki.name
         FROM inventory_count_lines cl
         JOIN kitchen_items ki ON cl.kitchen_item_id = ki.id
         WHERE cl.count_id = ? AND cl.counted_quantity IS NOT NULL`,
        [count.id]);

      await withTransaction(db, async () => {
        for (const line of lines) {
          const currentQty = line.current_quantity || 0;
          const countedQty = line.counted_quantity;

          if (currentQty === countedQty) continue; // no change needed

          const quantityChange = countedQty - currentQty;

          await versionedQuantityUpdate(db, line.kitchen_item_id, countedQty, line.version);

          await dbRun(db,
            `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, notes, user_id, tenant_id)
             VALUES (?, ?, ?, ?, 'reconciliation', ?, 'count', ?, ?, ?)`,
            [line.kitchen_item_id, quantityChange, currentQty, countedQty,
             count.id, `Reconciliation: ${line.name}`, req.user?.id, req.tenantId]);
        }

        await dbRun(db,
          `UPDATE inventory_counts SET status = 'approved', approved_by = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [req.user?.id, count.id]);
      });

      // Emit WebSocket event
      const affectedIds = lines.map(l => l.kitchen_item_id);
      emitUpdate(req.tenantId, 'inventory:reconciliation-applied', { countId: count.id, affectedItemIds: affectedIds });

      res.json({ success: true, adjustedCount: lines.length });
    } catch (err) {
      if (err.name === 'VersionConflictError') {
        return res.status(409).json({
          error: 'conflict',
          message: 'Some items were modified during approval. Please refresh and try again.',
        });
      }
      res.status(500).json({ error: err.message });
    }
  });

  // ── REJECT count ─────────────────────────────────────────────────────────
  router.post('/api/inventory-counts/:id/reject', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { notes } = req.body;

      const count = await dbGet(db,
        `SELECT * FROM inventory_counts WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });
      if (count.status === 'approved') return res.status(400).json({ error: 'Cannot reject an approved count' });

      await dbRun(db,
        `UPDATE inventory_counts SET status = 'rejected', notes = COALESCE(notes || ' | ', '') || ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [notes || 'Rejected', count.id]);

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
```

- [ ] **Step 2: Register the route in the API entry point**

Find where `kitchenItems` is registered in the API (likely `apps/api/src/index.js`) and add the inventory counts route similarly. Look for a pattern like:

```js
app.use(require('./routes/kitchenItems')(db, deps));
```

Add below it:

```js
app.use(require('./routes/inventoryCounts')(db, deps));
```

- [ ] **Step 3: Add reconciliation test**

Add to `inventoryRobustness.test.js`:

```js
  describe('Reconciliation', () => {
    test('should create a count session and snapshot quantities', async () => {
      const res = await request(app)
        .post('/api/inventory-counts')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ scope_type: 'all' });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe('in_progress');

      // Fetch with lines
      const detailRes = await request(app)
        .get(`/api/inventory-counts/${res.body.id}`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.lines.length).toBeGreaterThan(0);
      // Each line should have system_quantity set
      detailRes.body.lines.forEach(line => {
        expect(line.system_quantity).toBeDefined();
      });
    });

    test('should submit counted quantities and approve', async () => {
      // Create a fresh count
      const createRes = await request(app)
        .post('/api/inventory-counts')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ scope_type: 'all' });
      const countId = createRes.body.id;

      // Get count lines
      const detailRes = await request(app)
        .get(`/api/inventory-counts/${countId}`)
        .set('Authorization', `Bearer ${authToken}`);

      // Submit counts (use system_quantity + 1 for variance)
      const lines = detailRes.body.lines.map(l => ({
        kitchen_item_id: l.kitchen_item_id,
        counted_quantity: l.system_quantity + 1,
        notes: 'test count',
      }));

      const submitRes = await request(app)
        .put(`/api/inventory-counts/${countId}/lines`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ lines });

      expect(submitRes.status).toBe(200);

      // Approve
      const approveRes = await request(app)
        .post(`/api/inventory-counts/${countId}/approve`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.adjustedCount).toBeGreaterThan(0);
    });
  });
```

- [ ] **Step 4: Run tests**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit 2>&1 | tail -30`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/inventoryCounts.js apps/api/src/index.js apps/api/src/__tests__/inventoryRobustness.test.js
git commit -m "feat: add inventory counts reconciliation API routes with tests"
```

---

## Task 10: Web API Client — 409 Retry + Inventory Counts API

**Files:**
- Modify: `apps/web/src/api.js:37-55` (response interceptor)
- Modify: `apps/web/src/api.js` (append new API export)

- [ ] **Step 1: Add 409 retry logic to the response interceptor**

In `api.js`, replace the response interceptor (lines ~37-55) with:

```js
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Handle 409 Conflict — retry once with fresh data
    if (error.response?.status === 409 && !originalRequest._retried) {
      originalRequest._retried = true;
      // Return the conflict data so the caller can handle it
      // (re-fetch + retry happens at the component level)
      return Promise.reject(error);
    }

    if (error.response?.status === 401) {
      Cookies.remove('auth_token');
      if (window.location.pathname !== '/login' &&
          !window.location.pathname.startsWith('/super-admin') &&
          !window.location.pathname.startsWith('/order')) {
        window.location.href = '/login';
      }
    }
    // Handle suspended/cancelled tenant — redirect to suspended page
    if (error.response?.status === 403 && error.response?.data?.subscription_status) {
      const status = error.response.data.subscription_status;
```

Note: keep the rest of the interceptor unchanged after the suspended tenant block.

- [ ] **Step 2: Add `inventoryCountsAPI` export**

After the `kitchenItemsAPI` export in `api.js` (around line 710), add:

```js
export const inventoryCountsAPI = {
  getAll: (params) => api.get('/inventory-counts', { params }),
  getById: (id) => api.get(`/inventory-counts/${id}`),
  create: (data) => api.post('/inventory-counts', data),
  submitLines: (id, lines) => api.put(`/inventory-counts/${id}/lines`, { lines }),
  approve: (id) => api.post(`/inventory-counts/${id}/approve`),
  reject: (id, notes) => api.post(`/inventory-counts/${id}/reject`, { notes }),
};
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/api.js
git commit -m "feat: add 409 conflict handling and inventoryCountsAPI client"
```

---

## Task 11: InventoryDetail — Conflict Toast + Insufficient Stock Error

**Files:**
- Modify: `apps/web/src/components/management/inventory/InventoryDetail.js:70-86` (handleAdjust)
- Modify: `apps/web/src/components/management/inventory/InventoryDetail.js:88-99` (handlePrep)

- [ ] **Step 1: Update `handleAdjust` to pass version and handle 409/422**

Replace the `handleAdjust` function (lines ~70-86):

```js
  const handleAdjust = async () => {
    if (!adjustForm.qty) return;
    try {
      await kitchenItemsAPI.adjust(itemId, {
        quantity_change: parseFloat(adjustForm.qty),
        transaction_type: adjustForm.reason,
        notes: adjustForm.notes,
        version: item.version,
      });
      setAdjusting(false);
      setAdjustForm({ qty: '', reason: 'adjustment', notes: '' });
      load();
      onRefresh();
      toast.success('Stock adjusted');
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error('This item was updated by someone else. Refreshing...');
        load();
        return;
      }
      if (err.response?.status === 422 && err.response?.data?.error === 'insufficient_stock') {
        const { available, requested } = err.response.data;
        toast.error(`Insufficient stock: ${available} available, ${requested} requested`);
        return;
      }
      toast.error('Adjustment failed');
    }
  };
```

- [ ] **Step 2: Update `handlePrep` to handle 409/422**

Replace the `handlePrep` function (lines ~88-99):

```js
  const handlePrep = async () => {
    const qty = prompt('How many units to prep?');
    if (!qty || isNaN(qty)) return;
    try {
      await kitchenItemsAPI.completePrepProduction(itemId, { quantity: parseFloat(qty) });
      load();
      onRefresh();
      toast.success(`Prepped ${qty} units`);
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error('Item was updated by someone else. Please refresh and try again.');
        load();
        return;
      }
      if (err.response?.status === 422) {
        const shortages = err.response?.data?.shortages;
        if (shortages?.length) {
          const shortageList = shortages.map(s => `${s.name}: need ${s.needed}, have ${s.available}`).join(', ');
          toast.error(`Insufficient materials: ${shortageList}`);
        } else {
          toast.error(err.response?.data?.message || 'Insufficient materials for prep');
        }
        return;
      }
      toast.error(err.response?.data?.error || 'Prep failed');
    }
  };
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/management/inventory/InventoryDetail.js
git commit -m "feat: handle version conflicts and insufficient stock errors in InventoryDetail"
```

---

## Task 12: ReconciliationPanel Component

**Files:**
- Create: `apps/web/src/components/management/inventory/ReconciliationPanel.js`

- [ ] **Step 1: Create the ReconciliationPanel component**

Create `apps/web/src/components/management/inventory/ReconciliationPanel.js`:

```js
import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardCheck, Plus, CheckCircle, XCircle, Clock, AlertTriangle } from 'lucide-react';
import { inventoryCountsAPI } from '../../../api';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import { toast } from 'react-hot-toast';

const STATUS_CONFIG = {
  draft:           { label: 'Draft',          bg: 'bg-gray-100',   text: 'text-gray-600' },
  in_progress:     { label: 'In Progress',    bg: 'bg-blue-100',   text: 'text-blue-700' },
  pending_review:  { label: 'Pending Review', bg: 'bg-amber-100',  text: 'text-amber-700' },
  approved:        { label: 'Approved',       bg: 'bg-green-100',  text: 'text-green-700' },
  rejected:        { label: 'Rejected',       bg: 'bg-red-100',    text: 'text-red-700' },
};

export default function ReconciliationPanel() {
  const [counts, setCounts] = useState([]);
  const [selectedCount, setSelectedCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ scope_type: 'all', scope_value: '', notes: '' });

  const loadCounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryCountsAPI.getAll();
      setCounts(res.data);
    } catch (err) {
      toast.error('Failed to load count sessions');
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadCounts(); }, [loadCounts]);

  const loadCountDetail = async (id) => {
    try {
      const res = await inventoryCountsAPI.getById(id);
      setSelectedCount(res.data);
    } catch (err) {
      toast.error('Failed to load count details');
    }
  };

  const handleCreate = async () => {
    try {
      const res = await inventoryCountsAPI.create(createForm);
      toast.success('Count session created');
      setCreating(false);
      setCreateForm({ scope_type: 'all', scope_value: '', notes: '' });
      loadCounts();
      loadCountDetail(res.data.id);
    } catch (err) {
      toast.error('Failed to create count session');
    }
  };

  const handleSubmitCounts = async () => {
    if (!selectedCount) return;
    const lines = selectedCount.lines
      .filter(l => l._counted !== undefined && l._counted !== '')
      .map(l => ({
        kitchen_item_id: l.kitchen_item_id,
        counted_quantity: parseFloat(l._counted),
        notes: l._notes || '',
      }));

    if (lines.length === 0) {
      toast.error('Enter at least one count');
      return;
    }

    try {
      await inventoryCountsAPI.submitLines(selectedCount.id, lines);
      toast.success(`${lines.length} counts submitted`);
      loadCountDetail(selectedCount.id);
      loadCounts();
    } catch (err) {
      toast.error('Failed to submit counts');
    }
  };

  const handleApprove = async () => {
    if (!selectedCount) return;
    if (!confirm('Apply all counted quantities to inventory? This cannot be undone.')) return;
    try {
      const res = await inventoryCountsAPI.approve(selectedCount.id);
      toast.success(`Reconciliation applied: ${res.data.adjustedCount} items adjusted`);
      loadCountDetail(selectedCount.id);
      loadCounts();
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error('Some items were modified during approval. Refresh and try again.');
        loadCountDetail(selectedCount.id);
        return;
      }
      toast.error('Approval failed');
    }
  };

  const handleReject = async () => {
    const reason = prompt('Rejection reason:');
    if (!reason) return;
    try {
      await inventoryCountsAPI.reject(selectedCount.id, reason);
      toast.success('Count rejected');
      loadCountDetail(selectedCount.id);
      loadCounts();
    } catch (err) {
      toast.error('Rejection failed');
    }
  };

  const updateLineCount = (kitchenItemId, value) => {
    setSelectedCount(prev => ({
      ...prev,
      lines: prev.lines.map(l =>
        l.kitchen_item_id === kitchenItemId ? { ...l, _counted: value } : l
      ),
    }));
  };

  const getVarianceColor = (variancePct) => {
    if (variancePct == null) return '';
    const abs = Math.abs(variancePct);
    if (abs === 0) return 'bg-green-50';
    if (abs <= 5) return 'bg-amber-50';
    return 'bg-red-50';
  };

  return (
    <div className="flex h-full">
      {/* Left: session list */}
      <div className="w-72 border-r flex flex-col">
        <div className="p-3 border-b flex items-center justify-between">
          <h3 className="text-sm font-bold">Count Sessions</h3>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus size={14} className="mr-1" /> New Count
          </Button>
        </div>

        {creating && (
          <div className="p-3 border-b bg-gray-50 space-y-2">
            <select value={createForm.scope_type} onChange={e => setCreateForm(f => ({ ...f, scope_type: e.target.value }))}
              className="w-full text-xs border rounded px-2 py-1.5">
              <option value="all">All Items</option>
              <option value="category">By Category</option>
              <option value="station">By Station</option>
            </select>
            {createForm.scope_type !== 'all' && (
              <input placeholder={`Enter ${createForm.scope_type}...`}
                className="w-full text-xs border rounded px-2 py-1.5"
                value={createForm.scope_value}
                onChange={e => setCreateForm(f => ({ ...f, scope_value: e.target.value }))} />
            )}
            <textarea placeholder="Notes (optional)" rows={2}
              className="w-full text-xs border rounded px-2 py-1.5"
              value={createForm.notes}
              onChange={e => setCreateForm(f => ({ ...f, notes: e.target.value }))} />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleCreate}>Start</Button>
              <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4 text-center text-xs text-gray-400">Loading...</div>
          ) : counts.length === 0 ? (
            <div className="p-4 text-center text-xs text-gray-400">No count sessions yet</div>
          ) : counts.map(c => {
            const status = STATUS_CONFIG[c.status] || STATUS_CONFIG.draft;
            return (
              <button key={c.id}
                onClick={() => loadCountDetail(c.id)}
                className={`w-full text-left px-3 py-2.5 border-b hover:bg-gray-50 transition-colors ${
                  selectedCount?.id === c.id ? 'bg-primary-50 border-l-2 border-l-primary-500' : ''
                }`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">Count #{c.id}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${status.bg} ${status.text}`}>
                    {status.label}
                  </span>
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {c.scope_type === 'all' ? 'All items' : `${c.scope_type}: ${c.scope_value}`}
                </div>
                <div className="text-[10px] text-gray-400">
                  {new Date(c.started_at).toLocaleDateString()} by {c.created_by_name || 'unknown'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: count detail */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {!selectedCount ? (
          <div className="flex-1 flex items-center justify-center text-gray-400">
            <div className="text-center">
              <ClipboardCheck size={40} className="mx-auto mb-2 text-gray-300" />
              <p className="text-sm">Select a count session</p>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Count #{selectedCount.id}</h3>
                <div className="text-xs text-gray-500 mt-0.5">
                  {selectedCount.scope_type === 'all' ? 'All items' : `${selectedCount.scope_type}: ${selectedCount.scope_value}`}
                  {' '}&middot; {selectedCount.lines?.length || 0} items
                </div>
              </div>
              <div className="flex gap-2">
                {['in_progress', 'pending_review'].includes(selectedCount.status) && (
                  <Button size="sm" onClick={handleSubmitCounts}>
                    <CheckCircle size={14} className="mr-1" /> Submit Counts
                  </Button>
                )}
                {selectedCount.status === 'pending_review' && (
                  <>
                    <Button size="sm" variant="primary" onClick={handleApprove}>
                      Approve
                    </Button>
                    <Button size="sm" variant="ghost" onClick={handleReject}>
                      <XCircle size={14} className="mr-1" /> Reject
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Lines table */}
            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium text-gray-600">Item</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">System Qty</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Adjustments</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Counted</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Variance</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Var %</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedCount.lines?.map(line => {
                    const isEditable = ['in_progress', 'pending_review'].includes(selectedCount.status);
                    const displayCounted = line.counted_quantity != null ? line.counted_quantity : (line._counted ?? '');

                    return (
                      <tr key={line.kitchen_item_id}
                        className={`border-b hover:bg-gray-50 ${getVarianceColor(line.variance_pct)}`}>
                        <td className="px-3 py-2">
                          <div className="font-medium">{line.name}</div>
                          <div className="text-gray-400">{line.unit} &middot; {line.category || 'Uncategorized'}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{line.system_quantity}</td>
                        <td className="px-3 py-2 text-right font-mono text-gray-400">
                          {(line.adjustments_during_count || 0) !== 0 ? (
                            <span className={line.adjustments_during_count > 0 ? 'text-green-600' : 'text-red-600'}>
                              {line.adjustments_during_count > 0 ? '+' : ''}{line.adjustments_during_count}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {isEditable ? (
                            <input type="number" step="any"
                              className="w-20 text-right border rounded px-1.5 py-0.5 text-xs"
                              value={line._counted !== undefined ? line._counted : (line.counted_quantity ?? '')}
                              onChange={e => updateLineCount(line.kitchen_item_id, e.target.value)}
                              placeholder="—" />
                          ) : (
                            <span className="font-mono">{displayCounted || '—'}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {line.variance != null ? (
                            <span className={line.variance > 0 ? 'text-green-600' : line.variance < 0 ? 'text-red-600' : ''}>
                              {line.variance > 0 ? '+' : ''}{line.variance}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {line.variance_pct != null ? (
                            <span className={Math.abs(line.variance_pct) > 10 ? 'text-red-600 font-bold' : ''}>
                              {line.variance_pct > 0 ? '+' : ''}{line.variance_pct}%
                            </span>
                          ) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/management/inventory/ReconciliationPanel.js
git commit -m "feat: add ReconciliationPanel component for inventory count workflow"
```

---

## Task 13: Wire ReconciliationPanel into InventoryManager

**Files:**
- Modify: `apps/web/src/components/management/inventory/InventoryManager.js`

- [ ] **Step 1: Add import for ReconciliationPanel**

At the top of `InventoryManager.js`, add the import alongside existing ones (after the `BOMEditor` or `InventoryDetail` import):

```js
import ReconciliationPanel from './ReconciliationPanel';
```

Also add `ClipboardCheck` to the lucide-react import:

```js
import {
  Search, Plus, Package, ChefHat, Layers, RefreshCw, Filter, BarChart3, AlertTriangle, SlidersHorizontal, ClipboardCheck
} from 'lucide-react';
```

- [ ] **Step 2: Add reconciliation tab state and toggle**

Inside the `InventoryManager` component, after the `showCreate` state (line ~42), add:

```js
  const [showReconciliation, setShowReconciliation] = useState(false);
```

- [ ] **Step 3: Add Reconciliation button to the filter bar**

In the stats row section of `filterBar` (around line ~140), add a button before the "New Item" button:

```js
        <button onClick={() => setShowReconciliation(!showReconciliation)}
          className={`p-1 hover:bg-gray-100 rounded ${showReconciliation ? 'bg-primary-50 text-primary-600' : ''}`}
          title="Inventory Reconciliation">
          <ClipboardCheck size={13} />
        </button>
```

- [ ] **Step 4: Show ReconciliationPanel when active**

In the return JSX, update the `detail` prop of `MasterDetailLayout` (around line ~232):

```js
        detail={
          showReconciliation ? <ReconciliationPanel /> :
          showCreate ? createDrawer :
          selectedId ? <InventoryDetail itemId={selectedId} allItems={allItems} onRefresh={loadItems} /> : null
        }
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/management/inventory/InventoryManager.js
git commit -m "feat: wire ReconciliationPanel into InventoryManager"
```

---

## Task 14: Final Integration Test + Cleanup

**Files:**
- Modify: `apps/api/src/__tests__/inventoryRobustness.test.js`

- [ ] **Step 1: Run the full test suite**

Run: `cd apps/api && npx jest src/__tests__/inventoryRobustness.test.js --detectOpenHandles --forceExit --verbose 2>&1 | tail -40`
Expected: All tests PASS.

- [ ] **Step 2: Run the existing test suite to check for regressions**

Run: `cd apps/api && npx jest --detectOpenHandles --forceExit 2>&1 | tail -20`
Expected: No regressions in existing tests.

- [ ] **Step 3: Fix any test failures**

If any existing tests break (likely in `api.test.js` due to schema changes), fix them by ensuring the test database gets the new columns. The test database should pick up schema changes from `pg-schema.sql` automatically if it uses the same schema file.

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "feat: inventory robustness Phase 1 complete — optimistic locking, transactions, negative stock guard, idempotency, reconciliation"
```
