# Marketplace ↔ POS Order Integration Design

**Date:** 2026-04-10
**Status:** Approved

## Problem

When a marketplace takeaway order is confirmed by a POS-linked vendor, it does not flow into the POS system. This means:
- No kitchen display ticket is created
- No inventory/stock deduction occurs
- No purchasing impact is tracked
- 86'd items in POS still appear on the marketplace
- POS order status changes don't sync back to marketplace

The infrastructure endpoints exist on both sides but are not wired together.

## Design

### Flow 1: Marketplace Order → POS (on confirmed)

```
Customer places order → takeaway_orders (status: pending)
       ↓
Vendor confirms → status: confirmed
       ↓ (TRIGGER)
marketplace-api calls POS: POST /api/pos/marketplace/inject-order
  → POS creates order (order_number: MKT-{marketplace_order_id})
  → order_type: takeaway, source: marketplace
  → stock deducted via BOM/legacy ingredient model
  → KDS ticket created for kitchen display
  → WebSocket emits order:created
  → Returns pos_order_id
       ↓
marketplace-api saves pos_order_id to takeaway_orders
       ↓
POS status changes (preparing → ready → collected)
       ↓ (TRIGGER)
POS calls marketplace: POST /api/sync/order-status
  → Updates takeaway_orders.status
```

### Flow 2: 86'd Item Sync (real-time push)

```
POS staff toggles is_86d on menu_item
       ↓ (TRIGGER)
POS calls marketplace: POST /api/sync/availability
  → body: { tkawa_tenant_id, pos_item_id, is_available: !is_86d }
       ↓
Marketplace sets menu_items.is_available = false
       ↓
Item hidden from consumer marketplace app
       ↓
Un-86 reverses the flow (is_available = true)
```

### Flow 3: Menu Sync includes 86'd status

When POS → marketplace menu sync runs, each item includes current `is_available` based on `is_86d` flag. This acts as a periodic backup to the real-time push.

## Changes Required

### 1. marketplace-api: vendorOrders.ts — Inject order to POS on confirm

When `PUT /api/vendor/orders/:id/status` transitions to `confirmed`:
- Look up the venue's `tkawa_tenant_id`
- If venue `is_tkawa_pos = true`, call POS API `POST /api/pos/marketplace/inject-order`
- Payload maps marketplace items to POS items via `menu_items.pos_item_id`
- Save returned `pos_order_id` to `takeaway_orders`
- If POS inject fails, log error but still confirm the order (don't block vendor)

### 2. POS API: orders.js — Sync status back to marketplace

When a `source: 'marketplace'` order status changes via `PUT /api/orders/:id/status`:
- Extract the marketplace order ID from `order_number` (strip `MKT-` prefix)
- Call marketplace-api `POST /api/sync/order-status` with `{ pos_order_id, status }`
- Map POS statuses to marketplace statuses: preparing→preparing, ready→ready, completed→collected
- Fire-and-forget (don't block POS flow on marketplace sync failure)

### 3. POS API: menu.js — Push 86'd changes to marketplace

When `PUT /api/menu-items/:id` or the dedicated 86 toggle endpoint updates `is_86d`:
- Look up the tenant's marketplace venue
- Call marketplace-api `POST /api/sync/availability` with `{ tkawa_tenant_id, pos_item_id, is_available }`
- Fire-and-forget

### 4. POS API: menu sync — Include 86'd in sync payload

When the POS → marketplace menu sync runs (`POST /api/super-admin/marketplace/tenants/:tenantId/import-menu`):
- Each item payload includes `is_available: !is_86d` so marketplace reflects current 86 state

### 5. Marketplace-API: orders.ts — Block 86'd items at order time

The order creation endpoint already checks `is_available` and `is_visible_marketplace`. No change needed — once 86'd sync sets `is_available = false`, orders for that item are blocked.

## Item Mapping

- Marketplace `menu_items.pos_item_id` → POS `menu_items.id`
- When injecting to POS, each marketplace order item resolves to its POS menu_item_id
- Items without a `pos_item_id` mapping are included by name (fallback)

## POS Order Display

- Marketplace orders appear in the normal order flow with a "Marketplace" badge
- `order_number` prefixed with `MKT-` for easy identification
- `order_type = 'takeaway'`, `source = 'marketplace'`
- Customer name and phone from marketplace consumer record
- The existing "Mkt Orders" sidebar shows a filtered view of marketplace-sourced orders

## Error Handling

| Scenario | Behavior |
|----------|----------|
| POS inject-order fails | Marketplace order stays confirmed, error logged, staff can retry or manually enter |
| Marketplace sync fails | POS order proceeds normally, sync retries on next status change |
| Item has no pos_item_id mapping | Item included by name in POS order, no stock deduction for that item |
| POS is offline | Marketplace order confirmed but not injected, manual reconciliation needed |

## Not In Scope

- Automatic order confirmation (vendor must manually confirm)
- Payment reconciliation between marketplace wallet and POS payment
- Modifier mapping between marketplace and POS (passed as text notes)
- Real-time stock level sync (only 86'd on/off flag)
