# Inventory Robustness — Phase 1: Data Accuracy & Transactional Integrity

**Date:** 2026-04-08
**Status:** Draft
**Scope:** Foundation layer — make inventory data trustworthy before building operational workflows (Phase 2) and visibility/alerts (Phase 3)

---

## Problem Statement

The inventory system has mature features (BOM, par levels, demand forecasting, batch tracking) but lacks foundational data integrity guarantees:

1. **Concurrent overwrites** — two staff adjusting the same item simultaneously causes silent data loss
2. **Partial failures** — multi-step operations (sale deductions, prep production) have no transaction boundaries, leaving inconsistent state on crash
3. **Negative stock** — quantities can go negative without guards, corrupting downstream calculations (availability, reorder suggestions, days-of-stock)
4. **Duplicate operations** — network retries, double-taps, or webhook replays can double-deduct inventory
5. **Quantity drift** — no structured process to reconcile system vs physical quantities

These issues affect all connected modules: sales, purchase orders, recipes, and prep lists.

---

## Design

### 1. Optimistic Locking

**Add `version INTEGER NOT NULL DEFAULT 1` to `kitchen_items`.**

Every UPDATE that touches `quantity_on_hand` or `cost_per_unit`:
- Includes `WHERE version = :currentVersion`
- Increments `SET version = version + 1`
- Checks `changes === 0` — if true, row was modified concurrently

**Conflict handling:**
- API returns `409 Conflict` with current server state
- Web client (`api.js`) retries on 409: re-fetch item, re-apply adjustment against fresh version
- Web UI shows toast: "This item was updated by someone else. Refreshing..."

**Files affected:**
- `packages/database/src/pg-schema.sql` — add `version` column
- `apps/api/src/services/bomService.js` — versioned updates in all quantity-modifying functions
- `apps/api/src/routes/kitchenItems.js` — adjust/restock/prep endpoints pass and check version
- `apps/web/src/api.js` — 409 retry logic
- `apps/web/src/components/management/inventory/InventoryDetail.js` — conflict toast

---

### 2. Database Transactions

**Wrap multi-step operations in `BEGIN IMMEDIATE` / `COMMIT` with `ROLLBACK` on error.**

Operations requiring transactions:
- `deductForSale` — reads components, explodes BOM, deducts multiple items, writes transaction records
- `reverseForCancellation` — reverses multiple deductions
- `completePrepProduction` — deducts raw materials + adds produced quantity + creates batch
- `recalculateAllCosts` — updates all item costs

**Implementation:**
- Add `withTransaction(db, callback)` helper to `bomService.js`
- Uses `BEGIN IMMEDIATE` (SQLite) to acquire write lock upfront, preventing deadlocks
- Version check failures inside a transaction trigger automatic rollback

**Files affected:**
- `apps/api/src/services/bomService.js` — add helper, wrap four functions

---

### 3. Negative Stock Prevention

**Add `allow_negative_stock BOOLEAN DEFAULT 0` to `kitchen_items`.**

**For items where negative is NOT allowed (default):**
- Before any deduction, check `quantity_on_hand >= deductionAmount`
- If insufficient: return structured error `{ error: 'insufficient_stock', item, available, requested }`
- `deductForSale` does a dry-run BOM explosion first, collects all shortages, returns them before any changes — no partial deductions
- `completePrepProduction` checks raw material availability before beginning the transaction

**For items where negative IS allowed** (tracks "owed" quantities):
- Deduction proceeds
- Transaction record flagged with `went_negative = true`
- Feeds into alerts in Phase 2

**Reuses existing `checkAvailability` function** as the pre-flight check inside transactions.

**Files affected:**
- `packages/database/src/pg-schema.sql` — add `allow_negative_stock` column
- `apps/api/src/services/bomService.js` — pre-flight checks in `deductForSale`, `completePrepProduction`
- `apps/api/src/routes/kitchenItems.js` — adjust endpoint validation
- `apps/web/src/components/management/inventory/InventoryDetail.js` — insufficient stock error display

---

### 4. Idempotency Keys

**Add `idempotency_key VARCHAR` and `group_id VARCHAR` to `inventory_transactions` with a unique index on `idempotency_key`.**

Key format by operation:
- Sale deductions: `sale:{orderId}:{menuItemId}`
- Order cancellations: `cancel:{orderId}:{menuItemId}`
- Prep production: `prep:{kitchenItemId}:{timestamp}:{userId}`
- Manual adjustments: `adjust:{kitchenItemId}:{timestamp}:{userId}`

**Behavior:**
- At the start of each operation (inside the transaction), check if a transaction with that key exists
- If exists: return the original result, skip the operation (no error, no duplicate)
- If not: proceed normally, store the key
- For `deductForSale` (multiple transaction rows), the key goes on the first row; `group_id` links related rows

**Files affected:**
- `packages/database/src/pg-schema.sql` — add columns and unique index
- `apps/api/src/services/bomService.js` — accept and check keys in `deductForSale`, `reverseForCancellation`, `completePrepProduction`
- `apps/api/src/routes/kitchenItems.js` — generate and pass keys from endpoints

---

### 5. Inventory Reconciliation Workflow

#### New Tables

**`inventory_counts`**
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER PK | |
| status | TEXT | draft / in_progress / pending_review / approved / rejected |
| scope_type | TEXT | all / category / station |
| scope_value | TEXT | category name or station_id (nullable) |
| created_by | INTEGER | FK to users |
| approved_by | INTEGER | FK to users (nullable) |
| started_at | TIMESTAMP | |
| completed_at | TIMESTAMP | nullable |
| notes | TEXT | |
| tenant_id | INTEGER | |

**`inventory_count_lines`**
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER PK | |
| count_id | INTEGER | FK to inventory_counts |
| kitchen_item_id | INTEGER | FK to kitchen_items |
| system_quantity | REAL | snapshot at count start |
| counted_quantity | REAL | staff-entered (nullable until counted) |
| adjustments_during_count | REAL | accumulated deltas from sales/PO/prep during count (default 0) |
| variance | REAL | computed: counted - (system + adjustments_during_count) |
| variance_pct | REAL | computed |
| notes | TEXT | |
| counted_by | INTEGER | FK to users |
| counted_at | TIMESTAMP | |

#### Workflow

1. **Start count** — manager creates session, optionally scoped to category/station. System snapshots `quantity_on_hand` into `system_quantity` for each in-scope item
2. **Staff counts** — enter physical counts per item (by list or barcode scan)
3. **Review variances** — manager sees variance report sorted by absolute variance. Items beyond configurable threshold (>10% or >$50 value) highlighted
4. **Approve** — updates `quantity_on_hand = counted_quantity`, creates `inventory_transactions` with type `reconciliation`, links to `count_id`
5. **Reject** — returns to staff for recount with notes

#### Cross-Module Awareness

- **Sales during count:** Sale deductions work normally on live `quantity_on_hand`. The count line's `adjustments_during_count` accumulates transaction deltas so variance stays accurate
- **PO receiving during count:** Restock adjusts `adjustments_during_count` upward on the relevant count line
- **Prep production during count:** Same as PO — adjustments tracked on count line
- **On approval:** System compares against *current* `quantity_on_hand` (not snapshot) to never overwrite a legitimate change from another module
- **After approval:** Re-check `checkAvailability` for active prep list items that depend on reconciled items
- **Recipes/BOM:** No direct impact, but availability re-check ensures prep lists reflect new reality

#### Notifications

- Emit WebSocket event `inventory:reconciliation-applied` with affected item IDs
- Prep list UI shows banner: "Stock levels updated — review prep quantities"
- Reorder suggestions auto-refresh

#### API Endpoints

- `POST /api/inventory-counts` — create count session
- `GET /api/inventory-counts` — list sessions (status filter)
- `GET /api/inventory-counts/:id` — get count with lines and variances
- `PUT /api/inventory-counts/:id/lines` — submit/update counted quantities
- `POST /api/inventory-counts/:id/approve` — approve and apply adjustments
- `POST /api/inventory-counts/:id/reject` — reject with notes

#### UI

- New "Reconciliation" tab in InventoryManager
- Count session list with status badges
- Variance report table: green (match), amber (minor), red (major)
- Approve/reject buttons for managers
- Mobile count entry screen deferred to Phase 2

**Files affected:**
- `packages/database/src/pg-schema.sql` — two new tables
- New: `apps/api/src/routes/inventoryCounts.js`
- `apps/api/src/services/bomService.js` — add `applyReconciliation` function. In the shared transaction-recording path (where `INSERT INTO inventory_transactions` happens), add a check: if an active count session includes this item, increment that count line's `adjustments_during_count` by the `quantity_change`. This keeps variance accurate without a separate background process
- `apps/web/src/components/management/inventory/InventoryManager.js` — add Reconciliation tab
- New: `apps/web/src/components/management/inventory/ReconciliationPanel.js`

---

## Out of Scope (Future Phases)

**Phase 2 — Operational Resilience:**
- Offline queue for mobile with conflict resolution
- Undo/correction flow with time window
- Automated alerts pipeline (negative stock, variance, cost spikes, expiry, waste threshold)
- Scheduled reconciliation reminders

**Phase 3 — Visibility & Analytics:**
- Waste analytics dashboard with trends by item/category/reason
- Cost change tracking and historical trends
- Automated daily end-of-day stock snapshots
- Dead stock detection

---

## Summary of Schema Changes

```sql
-- Optimistic locking
ALTER TABLE kitchen_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

-- Negative stock policy
ALTER TABLE kitchen_items ADD COLUMN allow_negative_stock BOOLEAN DEFAULT 0;

-- Idempotency
ALTER TABLE inventory_transactions ADD COLUMN idempotency_key VARCHAR;
ALTER TABLE inventory_transactions ADD COLUMN group_id VARCHAR;
CREATE UNIQUE INDEX idx_inventory_transactions_idempotency ON inventory_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Reconciliation
CREATE TABLE inventory_counts (...);
CREATE TABLE inventory_count_lines (...);
```

## Summary of New/Modified Files

| File | Change |
|------|--------|
| `packages/database/src/pg-schema.sql` | Add columns, new tables, index |
| `apps/api/src/services/bomService.js` | withTransaction helper, versioned updates, pre-flight checks, idempotency, applyReconciliation |
| `apps/api/src/routes/kitchenItems.js` | 409 conflict handling, idempotency key generation, negative stock errors |
| `apps/api/src/routes/inventoryCounts.js` | **New** — reconciliation CRUD + approve/reject |
| `apps/web/src/api.js` | 409 retry logic, inventoryCountsAPI client |
| `apps/web/src/components/management/inventory/InventoryManager.js` | Reconciliation tab |
| `apps/web/src/components/management/inventory/InventoryDetail.js` | Conflict toast, insufficient stock error |
| `apps/web/src/components/management/inventory/ReconciliationPanel.js` | **New** — count session UI |
