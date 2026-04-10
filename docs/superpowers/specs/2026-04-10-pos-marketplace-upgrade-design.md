# POS Marketplace Upgrade — Design Spec

**Date:** 2026-04-10
**Status:** Approved
**Scope:** Bring POS web and mobile apps to feature parity with the standalone marketplace-vendor dashboard

---

## Problem

The POS marketplace integration is a basic proof-of-concept (~3 endpoints, ~600 lines of UI) while the standalone marketplace system has 50+ endpoints and 13 full-featured pages. POS vendors must leave their POS to use the marketplace-vendor dashboard (port 5175) for advanced features like time-based offers, order management, analytics, reviews, and team management.

## Approach

**Option A (chosen):** POS Web calls marketplace-api (port 4100) directly for all marketplace features. No proxy through POS API except for auth token provisioning.

**Rationale:** Simplest path, avoids duplicating endpoints in POS API, and the marketplace-api already has all the endpoints proven by the vendor dashboard.

---

## Architecture

### Data Flow

```
POS Web (port 3000)
  |-- POS API (port 5001) ---- POS features (orders, menu, staff, etc.)
  |-- Marketplace API (port 4100) ---- All marketplace features
```

### Auth Flow (Seamless Auto-Link)

1. Staff logs into POS Web -> POS API validates credentials, returns POS JWT
2. POS API calls `POST marketplace-api/api/sync/vendor-token` with sync API key + tenant_id
3. Marketplace API looks up the venue linked to that tenant, generates a vendor JWT
4. POS API returns both tokens in the login response: `{ token, marketplace_token }`
5. POS Web stores both tokens
6. A new `useMarketplace()` hook provides an axios instance pre-configured with marketplace token + marketplace-api base URL

### New Marketplace API Endpoint

```
POST /api/sync/vendor-token
Headers: X-Sync-Key: <sync_api_key>
Body: { tenant_id: number }
Response: { token: string, venue_id: number }
```

Server-to-server only. Authenticated via sync API key. Returns a vendor JWT for the venue owner associated with the given POS tenant.

---

## Phase 1: Upgraded Marketplace Settings

**Replace** `MarketplaceSettings.js` with a tabbed management page.

### Components

**MarketplaceManager.js** — Container with tab navigation:
- Venue Profile | Offers | Menu

### Tab 1: Venue Profile

Fields:
- Name, phone, email
- Address, city, postcode
- Hours of operation (open/close per day of week)
- Cuisine categories (multi-select chips)
- Profile image URL, banner image URL
- Description / about text
- Published on marketplace toggle

API calls:
- `GET /api/vendor/profile` — load current profile
- `PUT /api/vendor/profile` — save updates

### Tab 2: Offers

Full offer management replacing the basic title/type/value form.

**Create/Edit offer fields:**
- Title, description
- Discount type: Percent off | Fixed amount | Time-based dynamic
- Offer type: Dine-in only | Takeaway only | Both
- Min spend (cents)
- Valid from / valid until (date pickers)
- Max redemptions cap
- Status: draft | active | paused | expired

**Time-slot builder** (when discount type = time-based dynamic):
- Add timeslots: day of week, start time, end time, discount value, max claims per slot
- Visual schedule grid

**Offer list view:**
- Status badges (active=green, paused=yellow, draft=gray, expired=red)
- Play/pause toggle per offer
- Edit/delete actions

API calls:
- `GET /api/vendor/offers` — list all offers
- `POST /api/vendor/offers` — create offer
- `PUT /api/vendor/offers/:id` — update offer
- `PUT /api/vendor/offers/:id/toggle` — activate/pause

### Tab 3: Menu Management

New feature — no existing POS marketplace equivalent.

**Categories:**
- Create/edit/delete menu categories
- Reorder categories

**Menu Items:**
- Create/edit items: name, description, price, category, dietary tags, image URL
- Toggle marketplace visibility per item
- Set marketplace-specific pricing (different from POS price)
- Availability toggle (86'd items)

API calls:
- `GET/POST/PUT/DELETE /api/vendor/menu/categories`
- `GET/POST/PUT/DELETE /api/vendor/menu/items`

---

## Phase 2: Order Management

**New component:** `MarketplaceOrders.js`
**Sidebar location:** Operations section, after existing "Orders" link, labeled "Marketplace Orders"

### Features

**Status tabs with counts:**
All | Pending | Confirmed | Preparing | Ready | Collected | Cancelled

**Order cards display:**
- Order number, customer name
- Items list with quantities
- Special instructions
- Pickup time
- Total amount, deal discount applied
- Time since order placed

**Status progression:**
One-click primary action button per order:
- Pending -> "Confirm"
- Confirmed -> "Start Preparing"
- Preparing -> "Mark Ready"
- Ready -> "Mark Collected"
- Cancel button with confirmation dialog on all non-terminal states

**Auto-refresh:** Poll every 30 seconds. Sound notification on new order (toggleable).

**Dashboard integration:**
- `MarketplaceWidget` on Dashboard gets a "Pending Orders" count badge
- Clicking badge navigates to MarketplaceOrders filtered to pending

API calls:
- `GET /api/vendor/orders` — list orders, optional `?status=` filter
- `PUT /api/vendor/orders/:id/status` — update order status

---

## Phase 3: Analytics Dashboard

**New component:** `MarketplaceAnalytics.js`
**Sidebar location:** Management section, labeled "Marketplace Analytics"

### Features

**6 stat cards:**
- Total Redemptions
- Revenue from Deals
- Active Offers
- Average Rating (stars)
- Unique Customers
- Average Bill

**Charts** (using Recharts, already a POS web dependency):
- Bar chart: daily redemptions vs revenue (last 30 days)
- Popular items: top 5 menu items by redemption count
- Peak times: best performing hours/days

**Date range filter:** Last 7 days | 30 days | 90 days | Custom

**Dashboard widget upgrade:**
- Show actual active offer count
- Add mini sparkline for redemptions trend (last 7 days)
- Add "View Analytics" link

API calls:
- `GET /api/vendor/analytics` — single endpoint, returns all data

---

## Phase 4: Reviews, Team & Billing

Added as additional tabs on the Marketplace Settings (MarketplaceManager) page.

### Tab 4: Reviews

- Review feed: star rating, comment, date, customer name
- Inline reply to each review
- Average rating display with star breakdown (5/4/3/2/1)
- Sort: Recent first | Lowest first | Unanswered only

API calls:
- `GET /api/vendor/reviews`
- `POST /api/vendor/reviews/:id/reply`

### Tab 5: Team

- Team member list: name, email, role (owner/manager), joined date
- Invite member: email + role selector
- Remove member with confirmation
- Role badge indicators

API calls:
- `GET /api/vendor/team`
- `POST /api/vendor/team` — invite
- `DELETE /api/vendor/team/:id` — remove

### Tab 6: Billing

Read-only subscription info:
- Current plan name and price (Basic $49/mo, Pro $99/mo, Premium $149/mo)
- Plan features comparison
- Next billing date
- Payment method on file

API calls:
- `GET /api/vendor/subscription`

---

## Phase 5: POS Mobile

Replace "Coming soon" placeholder in `apps/mobile/app/(staff)/marketplace-settings.tsx`.

### Screens

**Marketplace Home:**
- Quick stats: active offers, pending orders, redemptions today
- Navigation tiles to other screens

**Quick Redemption:**
- QR scanner (expo-camera) + manual code entry
- Bill amount confirmation
- Discount result display
- Priority screen for staff on the floor

**Orders List:**
- Pending/active marketplace orders
- Swipe-to-advance status (or tap)
- Pull-to-refresh

**Offers Overview:**
- List of offers with play/pause toggle
- View-only (creation stays on web)

### Auth

POS mobile login returns `marketplace_token` alongside POS token. Stored via platform-safe storage wrapper (already implemented in commit 44d6580).

### API Client

New `lib/marketplaceApi.ts` in mobile app:
- Base URL from `@tkawa/config` services.marketplaceApi
- Marketplace token attached via interceptor

### Excluded from mobile (complexity/UX reasons):

- Venue profile editing
- Menu management
- Analytics (charts on small screens)
- Team management
- Billing

---

## Files Changed Summary

### New files:
- `apps/web/src/components/marketplace/MarketplaceManager.js` — tabbed container
- `apps/web/src/components/marketplace/VenueProfileTab.js`
- `apps/web/src/components/marketplace/OffersTab.js`
- `apps/web/src/components/marketplace/MenuTab.js`
- `apps/web/src/components/marketplace/ReviewsTab.js`
- `apps/web/src/components/marketplace/TeamTab.js`
- `apps/web/src/components/marketplace/BillingTab.js`
- `apps/web/src/components/MarketplaceOrders.js`
- `apps/web/src/components/MarketplaceAnalytics.js`
- `apps/web/src/hooks/useMarketplace.js` — marketplace axios instance + token management
- `apps/marketplace-api/src/routes/sync.ts` — add vendor-token endpoint
- `apps/mobile/lib/marketplaceApi.ts`
- `apps/mobile/app/(staff)/marketplace-home.tsx`
- `apps/mobile/app/(staff)/marketplace-redemption.tsx`
- `apps/mobile/app/(staff)/marketplace-orders.tsx`
- `apps/mobile/app/(staff)/marketplace-offers.tsx`

### Routes (apps/web/src/App.js):
- `/marketplace-settings` — MarketplaceManager (replaces MarketplaceSettings)
- `/marketplace-redemption` — MarketplaceRedemption (existing, upgraded)
- `/marketplace-orders` — MarketplaceOrders (new)
- `/marketplace-analytics` — MarketplaceAnalytics (new)

### Modified files:
- `apps/api/src/index.js` — add marketplace_token to login response
- `apps/web/src/App.js` — add routes for MarketplaceOrders, MarketplaceAnalytics, replace MarketplaceSettings import
- `apps/web/src/components/MarketplaceWidget.js` — upgrade with pending orders badge, sparkline, analytics link
- `apps/web/src/components/MarketplaceRedemption.js` — switch to marketplace-api calls
- `apps/mobile/app/(staff)/marketplace-settings.tsx` — replace "coming soon" with navigation

### Removed files:
- `apps/web/src/components/MarketplaceSettings.js` — replaced by MarketplaceManager

---

## Testing Strategy

- Each phase is independently testable
- Phase 1 can be verified by creating offers/menu items via POS and confirming they appear in marketplace consumer app
- Phase 2 verified by placing takeaway orders in consumer app and managing them in POS
- Phase 3 verified by checking analytics data matches redemption history
- Phase 4 verified by posting reviews from consumer app and replying from POS
- Phase 5 verified on iOS/Android simulators

## Dependencies

- `@tkawa/config` package (already created this session)
- Recharts (already in POS web dependencies)
- marketplace-api must be running (port 4100)
- Sync API key must be configured in POS API env
