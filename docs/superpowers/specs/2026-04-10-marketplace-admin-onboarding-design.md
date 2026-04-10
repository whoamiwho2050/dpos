# Marketplace Admin & Vendor Onboarding — Design Spec

**Date:** 2026-04-10
**Status:** Approved
**Scope:** SuperAdmin marketplace management, vendor onboarding flows, POS upgrade path, impersonation, and menu import

---

## Problem

There is no way to link a POS tenant to a marketplace venue. The `venues.tkawa_tenant_id` column exists but no UI or API sets it. Standalone vendors have no upgrade path to POS. SuperAdmin has no visibility or control over the marketplace ecosystem.

## Approach

**Tiered access control (chosen):** SuperAdmin has full read access and admin actions (approve, suspend, link, billing). Content editing requires impersonation mode with audit trail. Hybrid UI — marketplace tab on TenantDetail for POS-integrated vendors, separate marketplace venues page for the master view including standalone vendors.

**Merge strategy for upgrades (chosen):** When a standalone vendor upgrades to POS, the venue keeps its identity, reviews, ratings, and history. A new POS tenant is created and linked. Menu data imports from marketplace into POS. Guided setup with SuperAdmin review.

---

## Architecture

### New Marketplace API Endpoints

**Admin venue management (requireAdmin):**
- `GET /api/admin/venues/:id` — full venue detail with linked tenant info, offer count, stats
- `PUT /api/admin/venues/:id/link-tenant` — body: `{ tkawa_tenant_id }`. Sets `tkawa_tenant_id` on venue, sets `is_tkawa_pos = true`. Audit logged.
- `PUT /api/admin/venues/:id/unlink-tenant` — clears `tkawa_tenant_id`, sets `is_tkawa_pos = false`. Audit logged.
- `PUT /api/admin/venues/:id/profile` — admin edit venue profile. Audit logged with `actor_type: 'admin_impersonation'`.
- `PUT /api/admin/venues/:id/offers/:offerId` — admin edit/pause offer. Audit logged.
- `POST /api/admin/venues/:id/impersonate` — returns a vendor JWT for admin impersonation. Audit logged with `impersonation_started`.

**Sync-key authenticated (server-to-server):**
- `POST /api/sync/provision-venue` — body: `{ tkawa_tenant_id, name, address, city }`. Creates a new venue with tenant linked. Returns `{ venue_id }`.
- `POST /api/sync/export-menu` — body: `{ tkawa_tenant_id }`. Returns `{ categories: [...], items: [...] }` in POS-compatible format.
- `POST /api/sync/admin-token` — body: `{ superadmin_id, email }`. Sync-key auth. Creates or finds an admin user, returns marketplace admin JWT for SuperAdmin portal.

### POS API Additions

- `POST /api/saas/tenants/:id/enable-marketplace` — calls marketplace-api `provision-venue`. Creates linked venue.
- `POST /api/saas/tenants/:id/import-marketplace-menu` — calls marketplace-api `export-menu`, imports items into POS tenant's menu.
- `POST /api/saas/marketplace/upgrade-vendor` — guided upgrade flow: creates POS tenant, creates admin user, imports menu, links venue.

---

## Vendor Lifecycle Flows

### Flow A: POS Tenant Enables Marketplace (POS-first)

1. SuperAdmin opens TenantDetail → "Marketplace" tab
2. Tab shows "Marketplace not enabled" with "Enable Marketplace" button
3. SuperAdmin clicks → POS API calls `POST /api/saas/tenants/:id/enable-marketplace`
4. POS API calls marketplace-api `POST /api/sync/provision-venue` with tenant_id, name, address
5. Marketplace-api creates venue: `tkawa_tenant_id` set, `is_tkawa_pos = true`, `is_published = false`
6. Tab refreshes showing venue status card with "Publish" toggle
7. Menu syncs from POS automatically via existing sync routes

### Flow B: Standalone Vendor Joins Marketplace (marketplace-first)

1. Vendor registers via marketplace-vendor portal (`/register`)
2. Venue created with `tkawa_tenant_id = NULL`, `is_tkawa_pos = false`
3. Vendor manages through marketplace-vendor dashboard
4. SuperAdmin sees them in `/super-admin/marketplace/venues`
5. SuperAdmin can approve/suspend/view analytics

### Flow C: Standalone Vendor Upgrades to POS (upgrade)

1. SuperAdmin opens venue in marketplace venues page → clicks "Upgrade to POS"
2. Guided wizard:
   - **Step 1: Review** — vendor name, email, menu item count, offer count, review count, rating
   - **Step 2: POS Tenant Setup** — business name (pre-filled), plan selection, admin email (pre-filled from vendor owner), timezone
   - **Step 3: Menu Import** — preview marketplace menu items, select/deselect, price mapping
3. SuperAdmin clicks "Create & Link"
4. System creates POS tenant → creates POS admin user (same email, temp password) → imports selected menu items → sets `tkawa_tenant_id` on venue → sets `is_tkawa_pos = true`
5. Vendor receives email notification
6. Going forward, POS menu syncs to marketplace automatically

### Flow D: Unlinking / Disabling

- **Unlink:** Clears `tkawa_tenant_id`, sets `is_tkawa_pos = false`. Venue reverts to standalone.
- **Suspend:** Hides venue from marketplace, pauses all active offers. Audit logged.
- **Disable marketplace for POS tenant:** Unlinks + optionally archives the venue.

---

## SuperAdmin UI

### Marketplace Tab on TenantDetail

Added as a new tab in `apps/web/src/components/SuperAdmin/TenantDetail.js`.

**State: Not enabled:**
- Single card: "Marketplace not enabled" with "Enable Marketplace" button
- Brief explanation of what enabling does

**State: Enabled:**
- Venue status card: name, slug, published/unpublished badge, venue ID, created date
- Quick stats: active offers, total redemptions, avg rating, review count
- Action buttons: "View on Marketplace", "Impersonate Vendor", "Unlink", "Suspend"
- Recent offers list (top 5) with pause/resume toggle
- "Re-import Menu from Marketplace" button (for venues that had menu before POS link)
- "Disable Marketplace" danger button at bottom

### Marketplace Venues Page (new)

New page at `/super-admin/marketplace/venues`.

**List view:**
- Table columns: Venue Name, City, Status (published/unpublished/suspended), Type (POS-linked / Standalone), Plan, Rating, Offers, Redemptions, Created
- Filters: All | POS-Linked | Standalone | Suspended
- Search by name/city
- Click row → venue detail

**Venue detail panel:**
- Full venue profile (read-only, "Edit via Impersonation" button)
- Offers list with admin pause/resume
- Analytics summary
- Reviews (read-only)
- Team members list
- Billing/subscription
- Linked POS tenant (if any) with link to TenantDetail
- "Upgrade to POS" button (standalone vendors only)
- Admin actions: Approve, Suspend, Impersonate, Link/Unlink Tenant

### SuperAdmin Nav Update

Add to existing nav config in `apps/web/src/components/SuperAdmin/navConfig.js`:
```
{ name: 'Marketplace', path: '/super-admin/marketplace/venues', icon: Store }
```

### Impersonation Mode

1. SuperAdmin clicks "Impersonate Vendor" on venue
2. Calls `POST /api/admin/venues/:id/impersonate` → gets vendor JWT
3. Opens marketplace-vendor dashboard in new tab with `?admin_token=<jwt>`
4. Marketplace-vendor detects admin token, stores it, shows yellow banner: "Admin mode — acting as [venue name]. All changes are audited."
5. Every API call from this session logged with `actor_type: 'admin_impersonation'`

---

## Menu Import (Marketplace → POS)

### Data Mapping

| Marketplace Field | POS Field | Notes |
|---|---|---|
| `menu_categories.name` | `categories.name` | Direct map |
| `menu_items.name` | `menu_items.name` | Direct map |
| `menu_items.description` | `menu_items.description` | Direct map |
| `menu_items.price_cents` | `menu_items.price` | Cents → dollars (divide by 100) |
| `menu_items.dietary_tags` | `menu_items.tags` | Array preserved |
| `menu_items.image_url` | `menu_items.image_url` | Direct map |
| `menu_items.is_available` | `menu_items.is_active` | Boolean map |
| `menu_items.category_id` | `menu_items.category_id` | Mapped via category name match |

### Import Process

1. POS API calls marketplace-api `POST /api/sync/export-menu` with `tkawa_tenant_id`
2. Returns `{ categories: [...], items: [...] }`
3. POS API creates categories (match by name, skip existing)
4. POS API creates menu items (match by name + category, skip existing)
5. Returns summary: `{ categories_created, items_created, items_skipped }`

### When it runs

- **Upgrade flow:** Automatically in Step 3 of wizard
- **Manual trigger:** "Re-import Menu from Marketplace" button on TenantDetail
- **One-directional:** After import, POS is source of truth. POS → marketplace sync continues. Marketplace → POS import is one-time.

---

## Access Control & Auth

### SuperAdmin → Marketplace API Auth

1. SuperAdmin logs into POS SuperAdmin portal
2. POS API calls `POST /api/sync/admin-token` → marketplace-api returns admin JWT
3. SuperAdmin portal stores `marketplace_admin_token` in sessionStorage
4. `useMarketplaceAdmin()` hook provides axios instance with admin token

### Permission Boundaries

| Actor | Can do | Cannot do |
|---|---|---|
| **SuperAdmin** | View all venues/vendors, approve/suspend, link/unlink tenants, view analytics/billing, impersonate, trigger menu import, upgrade vendor to POS | Directly edit venue content (must impersonate) |
| **SuperAdmin (impersonating)** | Everything vendor can do — edit profile, offers, menu, reply to reviews | All actions audited with `admin_impersonation` |
| **POS Vendor (via POS marketplace tab)** | Edit own venue profile/offers/menu/reviews/team | Cannot see other vendors |
| **Standalone Vendor** | Same as POS vendor via marketplace-vendor portal | No POS features |

### Audit Log

Every admin action logs to marketplace-api `audit_log`:
```json
{
  "actor_type": "admin | admin_impersonation",
  "actor_id": 1,
  "action": "venue_linked | venue_unlinked | venue_suspended | venue_approved | vendor_upgraded_to_pos | menu_imported | offer_paused_by_admin | profile_edited_by_admin | impersonation_started",
  "resource_type": "venue",
  "resource_id": 1,
  "metadata": { "changes": {}, "reason": "" }
}
```

---

## Files Changed Summary

### New files:
- `apps/web/src/components/SuperAdmin/MarketplaceTab.js` — marketplace tab for TenantDetail
- `apps/web/src/components/SuperAdmin/MarketplaceVenues.js` — venue list page
- `apps/web/src/components/SuperAdmin/MarketplaceVenueDetail.js` — venue detail with admin actions
- `apps/web/src/components/SuperAdmin/UpgradeWizard.js` — 3-step upgrade flow
- `apps/web/src/hooks/useMarketplaceAdmin.js` — admin marketplace axios instance

### Modified files:
- `apps/marketplace-api/src/routes/admin.ts` — add venue detail, link/unlink, impersonate endpoints
- `apps/marketplace-api/src/routes/sync.ts` — add provision-venue, export-menu, admin-token endpoints
- `apps/api/src/index.js` or routes — add enable-marketplace, import-menu, upgrade-vendor endpoints
- `apps/web/src/components/SuperAdmin/TenantDetail.js` — add Marketplace tab
- `apps/web/src/components/SuperAdmin/navConfig.js` — add Marketplace nav item
- `apps/web/src/App.js` — add SuperAdmin marketplace routes
- `apps/marketplace-vendor/src/App.jsx` — detect `?admin_token=` for impersonation mode
