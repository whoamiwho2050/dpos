# TKawa Marketplace — Design Specification

## Overview

An EatClub-style dine-in and takeaway deals marketplace with deep POS integration. Customers discover venues, claim discount offers (percentage, fixed amount, or time-based dynamic pricing), and redeem them via QR code or short code — either dining in at the venue or pre-ordering takeaway. The marketplace operates as a multi-tenant platform where TKawa POS customers get listing access based on their plan tier, and non-TKawa venues can subscribe independently with a standalone vendor dashboard.

### Core Differentiator

Built-in POS integration. TKawa POS venues get automatic menu sync, one-tap redemption at POS checkout, takeaway order injection into the kitchen display, and real-time 86'd item availability. Non-TKawa vendors operate via a manual dashboard with a one-click upgrade path to full POS — their menu data migrates seamlessly because it's stored in the same schema structure.

### Business Model

Subscription-based. TKawa POS customers receive marketplace access based on their POS plan tier. Non-TKawa venues pay a separate marketplace subscription (basic/pro/premium).

---

## System Architecture

### Isolation Principle

POS and Marketplace are fully isolated systems. Marketplace traffic (high volume, consumer-facing) cannot affect POS operations (mission-critical, revenue-dependent). They communicate only through a sync service.

### Apps

| App | Path | Platform | Purpose |
|-----|------|----------|---------|
| `marketplace` | `apps/marketplace` | Vite + React (web) | Consumer-facing marketplace |
| `marketplace-mobile` | `apps/marketplace-mobile` | Expo React Native (iOS/Android) | Consumer native app |
| `marketplace-vendor` | `apps/marketplace-vendor` | Vite + React (web) | Vendor dashboard (full management) |
| `marketplace-vendor-mobile` | `apps/marketplace-vendor-mobile` | Expo React Native (iOS/Android) | Vendor companion (QR scan, notifications, quick controls) |
| `marketplace-api` | `apps/marketplace-api` | Express + PostgreSQL | Dedicated marketplace backend |
| `api` (existing) | `apps/api` | Express + SQLite | POS backend — unchanged |
| `web` (existing) | `apps/web` | Vite + React | POS web — marketplace integration touchpoints added |
| `mobile` (existing) | `apps/mobile` | Expo React Native | POS mobile — marketplace integration touchpoints added |

### Databases

- **Marketplace:** PostgreSQL (cloud-hosted) — consumers, venues, deals, wallet, orders, reviews, subscriptions
- **POS:** SQLite (per-venue, local) — unchanged, retains offline capability

### Shared Monorepo Packages

`shared-types`, `ui-kit`, `api-client`, `shared-utils`, `sync-engine`, `database` — reused across marketplace and POS apps.

### Technology Stack

- **marketplace-api:** Express.js, PostgreSQL, Prisma ORM, Stripe SDK, WebSocket (ws), Expo Push Notifications, Redis (job queue + caching)
- **Consumer web:** Vite, React 18, React Router, TailwindCSS, Stripe.js, Leaflet (maps), Axios
- **Consumer mobile:** Expo SDK, React Native, Expo Router, Expo Notifications, react-native-maps, Stripe RN SDK
- **Vendor web:** Vite, React 18, React Router, TailwindCSS, Recharts (analytics), QR scanner
- **Vendor mobile:** Expo SDK, React Native, Expo Camera (QR scan), Expo Notifications
- **Shared infra:** Turbo (monorepo), Docker, Redis (caching + queue), Stripe Connect (payments)

---

## Data Model (PostgreSQL)

### Consumer Domain

**consumers**
- id (PK), email (unique), password_hash, name, phone, avatar_url
- referral_code (unique), referred_by → consumers.id
- push_token, created_at, updated_at

**wallet_accounts**
- id (PK), consumer_id → consumers.id, balance_cents, currency (default AUD), created_at

**wallet_transactions**
- id (PK), wallet_id → wallet_accounts.id, type (topup|payment|refund)
- amount_cents, stripe_payment_id, reference, note, created_at

**favourites**
- consumer_id → consumers.id, venue_id → venues.id, created_at

**reviews**
- id (PK), consumer_id → consumers.id, venue_id → venues.id, redemption_id → redemptions.id
- rating (1-5), comment, created_at

### Venue Domain

**venues**
- id (PK), slug (unique), name, description, cuisine_tags[] (array)
- address, city, state, postcode, lat, lng, phone, email
- image_url, logo_url, opening_hours (jsonb)
- is_published (bool), is_tkawa_pos (bool), tkawa_tenant_id (nullable)
- subscription_tier, avg_rating, review_count
- created_at, updated_at

**vendor_users**
- id (PK), venue_id → venues.id, email (unique), password_hash
- name, role (owner|manager|staff), push_token, created_at

**venue_subscriptions**
- id (PK), venue_id → venues.id, plan (basic|pro|premium)
- status (active|past_due|cancelled), stripe_subscription_id
- current_period_start, current_period_end, created_at

### Menu Domain (mirrors POS schema for seamless migration)

**menu_categories**
- id (PK), venue_id → venues.id, name, sort_order, is_visible (bool)
- pos_category_id (nullable — links to POS category for synced venues)

**menu_items**
- id (PK), venue_id → venues.id, category_id → menu_categories.id
- name, description, price_cents
- marketplace_price_cents (nullable — override for marketplace-specific pricing)
- image_url, dietary_tags[] (array)
- is_available (bool), is_visible_marketplace (bool)
- pos_item_id (nullable — links to POS item for synced venues)
- sort_order, created_at, updated_at

**modifier_groups**
- id (PK), venue_id → venues.id, name, required (bool), max_selections
- pos_group_id (nullable)

**modifiers**
- id (PK), group_id → modifier_groups.id, name, price_cents
- pos_modifier_id (nullable)

### Deals & Redemptions

**offers**
- id (PK), venue_id → venues.id, title, description
- discount_type (percent|fixed|time_based), discount_value (for percent/fixed)
- min_spend_cents (nullable), status (draft|active|paused|expired)
- valid_from, valid_until, max_redemptions (nullable), redemption_count
- offer_type (dine_in|takeaway|both)
- created_at, updated_at

**offer_timeslots** (for time_based offers)
- id (PK), offer_id → offers.id, day_of_week (0-6)
- start_time, end_time, discount_value (override per slot)
- max_claims (capacity per slot)

**claimed_offers**
- id (PK), offer_id → offers.id, consumer_id → consumers.id
- timeslot_id (nullable), qr_token (unique), short_code (unique, 6-char)
- status (claimed|redeemed|expired|cancelled)
- claimed_at, expires_at, redeemed_at

**redemptions**
- id (PK), claimed_offer_id → claimed_offers.id
- venue_id → venues.id, consumer_id → consumers.id
- redeemed_by → vendor_users.id
- bill_amount_cents, discount_applied_cents
- redemption_type (dine_in|takeaway)
- pos_order_id (nullable — links to POS order for integrated venues)
- created_at

### Takeaway Orders

**takeaway_orders**
- id (PK), venue_id → venues.id, consumer_id → consumers.id
- claimed_offer_id (nullable)
- status (pending|confirmed|preparing|ready|collected|cancelled)
- subtotal_cents, discount_cents, total_cents
- payment_method (wallet|stripe), stripe_payment_id (nullable)
- pickup_time, special_instructions
- pos_order_id (nullable — links to injected POS order)
- created_at, updated_at

**takeaway_order_items**
- id (PK), order_id → takeaway_orders.id, menu_item_id → menu_items.id
- name (snapshot), quantity, unit_price_cents
- modifiers (jsonb, snapshot), notes

### Loyalty, Referrals & Notifications

**loyalty_points**
- id (PK), consumer_id → consumers.id, points_balance, lifetime_points

**loyalty_transactions**
- id (PK), loyalty_id → loyalty_points.id, type (earn|redeem)
- points, source (redemption|referral|bonus), reference_id, created_at

**referral_codes**
- id (PK), consumer_id → consumers.id, code (unique), uses_count, reward_points_per_use

**push_notifications**
- id (PK), consumer_id (nullable)
- type (deal_nearby|deal_expiring|order_status|promo)
- title, body, data (jsonb), sent_at, read_at

---

## Consumer App Flows

### Flow 1: Discover & Claim a Deal

Home Feed (trending deals, nearby venues, cuisine filters) → Browse/Search (list view, map view, filter by cuisine/distance/discount) → Venue Detail (photos, menu, reviews, active offers, hours) → Claim Deal (select timeslot if time-based, choose dine-in or takeaway) → QR Code Ready (QR code + fallback short code, countdown timer)

### Flow 2: Dine-In Redemption

Arrive at venue → Open "My Deals" → Show QR / short code to staff → Staff scans at POS (or enters code) → Discount auto-applied at checkout → Loyalty points earned, review prompt, receipt in app

### Flow 3: Takeaway Pre-Order (POS-integrated venues)

Browse synced menu → Add items to cart with modifiers → Deal auto-applied to total → Pay via wallet or Stripe, select pickup time → Track order in real-time (confirmed → preparing → ready). POS integration: order auto-injects into kitchen display, status updates sync back to consumer app.

### Flow 4: Takeaway (non-POS venues)

Same consumer flow, but venue receives order on vendor dashboard/mobile app instead of POS. Staff manages status manually.

### Flow 5: Wallet

View balance → Top up via Stripe → Use for takeaway order payments. Wallet is optional — not forced for dine-in.

### Consumer App Screens

- **Auth:** Login, Register, Forgot Password
- **Home:** Feed with trending deals, cuisine tiles, nearby venues
- **Explore:** Search, filters, list + map toggle
- **Venue Detail:** Photos, menu, reviews, offers, opening hours
- **Deal Claim:** Timeslot picker, dine-in/takeaway toggle
- **QR Screen:** QR code display, short code, countdown timer
- **Takeaway:** Menu browser, cart, checkout, order tracking
- **My Deals:** Active, redeemed, expired claims
- **Wallet:** Balance, top-up, transaction history
- **Favourites:** Saved venues
- **Profile:** Settings, referral code, loyalty points
- **Notifications:** Deal alerts, order updates, promos

---

## Vendor Flows

### Two Vendor Types

**TKawa POS Vendor:**
- Menu auto-synced from POS
- Redemptions auto-apply discount at POS checkout
- Takeaway orders inject into kitchen display
- 86'd items sync in real-time
- Marketplace access based on POS plan tier
- Analytics unified with POS reports

**Standalone (Manual) Vendor:**
- Menu entered manually via dashboard (same schema as POS for migration)
- Redemptions via QR scan on vendor app or code entry on dashboard
- Takeaway orders appear on vendor dashboard/app
- Item availability toggled manually
- Separate marketplace subscription
- One-click upgrade to TKawa POS available

### Flow 1: Vendor Onboarding

**TKawa POS path:** Enable marketplace from POS settings → Venue profile auto-filled from POS data, menu auto-synced → Customize (add photos, adjust marketplace pricing, hide items) → Go live + create first offer

**Standalone path:** Register venue → Choose subscription plan, enter billing → Profile setup (name, address, hours, photos, cuisine) → Build menu (categories, items, modifiers, prices, dietary tags) → Go live + create first offer

### Flow 2: Deal Management

Three deal types:
- **Percentage:** e.g. "20% off lunch", Mon-Fri 11am-2pm
- **Fixed amount:** e.g. "$10 off dinner", min spend $40
- **Time-based dynamic:** e.g. "Early bird savings" — 5pm 40% off (10 seats), 6pm 30% off (15 seats), 7pm 20% off (20 seats)

Lifecycle: Draft → Active → Paused → Expired. Offers can be scoped to dine-in only, takeaway only, or both. Quick toggle pause from mobile app.

### Flow 3: Processing a Redemption

**TKawa POS venue:** Customer shows QR → Staff scans at POS → Discount auto-applied to order → Complete sale. Fully automated.

**Standalone vendor:** Customer shows QR → Staff scans on vendor mobile app → Enter bill amount → Confirm redemption. Manual process.

### Flow 4: Takeaway Order Management

**TKawa POS venue:** Order placed on marketplace → Sync service injects into POS → Appears on kitchen display → Kitchen marks preparing → ready → Status syncs to consumer app → Customer picks up.

**Standalone vendor:** Order placed → Push notification on vendor app → Order appears on dashboard → Staff confirms → preparing → ready → Status pushed to consumer → Customer picks up.

### Vendor Web Dashboard Screens

- **Dashboard:** Today's stats, active deals, recent redemptions
- **Menu Manager:** Categories, items, modifiers, bulk import
- **Offers:** Create/edit/pause deals, timeslot configuration
- **Orders:** Incoming takeaway orders, status management
- **Redemptions:** History, scan QR / enter code, daily log
- **Analytics:** Redemptions, revenue, popular items, peak times
- **Venue Profile:** Photos, description, hours, location
- **Reviews:** Customer reviews, response management
- **Team:** Staff accounts, roles (owner/manager/staff)
- **Billing:** Subscription plan, invoices, upgrade to POS CTA
- **Settings:** Notifications, integrations

### Vendor Mobile App Screens (Lightweight Companion)

- **Home:** Today's snapshot — redemptions, active deals, pending orders
- **Scan:** QR scanner for redemptions (primary function)
- **Orders:** Incoming takeaway orders, accept/reject, status updates
- **Offers:** Quick toggle pause/activate deals
- **Notifications:** New orders, redemptions, reviews

### One-Click POS Upgrade Path

Vendor sees upgrade CTA (on billing page + dashboard) → Choose POS plan (see benefits comparison) → One-click migrate (menu categories, items, modifiers → POS schema via pos_*_id fields) → Full POS active with auto-sync enabled, marketplace features enhanced.

---

## POS Integration Touchpoints

All POS-side changes must reflect on **both web (`apps/web`) and mobile (`apps/mobile`)** apps.

### 1. QR/Code Scanner at POS Checkout

Staff can scan a marketplace QR code or enter a short code during the checkout flow. The POS calls the marketplace API to validate the claimed offer, then auto-applies the discount to the current order. No manual discount entry needed.

**Web:** Scanner button in POSInterface checkout panel.
**Mobile:** Camera-based scanner in PaymentSheet or dedicated scan button.

### 2. Marketplace Order Badge

Takeaway orders injected from the marketplace are tagged with a marketplace icon/badge in the order queue, kitchen display, and order management screens. Staff can distinguish marketplace orders from direct POS orders at a glance.

**Web:** Badge in OrderManagement, KitchenDisplay.
**Mobile:** Badge in order list and kitchen prep views.

### 3. Active Offers Widget

A small widget or section showing currently active marketplace offers for the venue. Helps staff be aware of what deals customers might present.

**Web:** Widget on POS Dashboard or sidebar.
**Mobile:** Card on staff home screen.

### 4. Marketplace Toggle in Settings

Enable/disable marketplace integration, manage sync preferences, view sync status.

**Web:** Section in TenantSettings.
**Mobile:** Settings screen toggle.

### 5. Menu Item Marketplace Overrides

In the menu management interface, each item gets marketplace-specific controls: toggle marketplace visibility (`is_visible_marketplace`) and optionally set a different marketplace price (`marketplace_price_cents`).

**Web:** Additional fields in MenuManagement item editor.
**Mobile:** Toggle in menu item detail view.

### 6. Sales Reports Attribution

Reports show marketplace-sourced revenue vs direct POS revenue. Redemption details (deal name, discount amount, consumer info) are included in sales data.

**Web:** Marketplace section in Reports component.
**Mobile:** Marketplace filter in reports view.

### 7. Marketplace Order Notifications

Real-time alerts when a marketplace takeaway order is injected. Sound + visual notification on both web and mobile POS.

**Web:** Toast notification via existing socket system.
**Mobile:** Push notification + in-app alert.

---

## Sync Service

### Communication Channels

**Real-time (WebSocket):** 86'd item status changes, takeaway order status updates, redemption events. Latency-critical.

**Near-real-time (Webhook/HTTP):** Menu item/category/modifier changes, new takeaway orders from marketplace, sale completion events. Seconds-level latency acceptable.

**Periodic (Batch Reconciliation):** Full menu re-sync every 6 hours as a safety net to catch any missed events.

### Data Flow: POS → Marketplace

- Menu item created/updated/deleted
- Menu category changes
- Modifier group/modifier changes
- Item 86'd (unavailable) / back in stock
- Takeaway order status updates (confirmed → preparing → ready → collected)
- Redemption sale completed (for marketplace reporting)

### Data Flow: Marketplace → POS

- QR code scanned — validate and apply discount to POS order
- New takeaway order — inject into POS order queue and kitchen display
- Order cancelled by consumer — notify POS

### Resilience

Events are queued. If POS is offline (network issues), the marketplace queues events and replays them when POS reconnects. The existing `sync-engine` package handles offline-first patterns and can be extended for marketplace sync.

---

## API Route Structure

### Public & Consumer

```
GET    /api/venues                    — List/search venues
GET    /api/venues/:slug              — Venue detail
GET    /api/venues/:slug/menu         — Venue menu
GET    /api/venues/:slug/reviews      — Venue reviews
GET    /api/deals                     — Browse deals
GET    /api/deals/nearby?lat&lng      — Nearby deals (geo query)
POST   /api/auth/register             — Consumer registration
POST   /api/auth/login                — Consumer login
GET    /api/me                        — Consumer profile
PUT    /api/me                        — Update profile
```

### Consumer Authenticated

```
POST   /api/deals/:id/claim           — Claim a deal (get QR + code)
GET    /api/my-deals                   — List claimed deals
DELETE /api/my-deals/:id/cancel        — Cancel a claim
GET    /api/wallet                     — Wallet balance
POST   /api/wallet/topup              — Top up via Stripe
GET    /api/wallet/transactions        — Transaction history
POST   /api/orders                     — Place takeaway order
GET    /api/orders/:id                 — Order detail + tracking
GET    /api/orders                     — Order history
POST   /api/favourites/:venueId        — Add favourite
DELETE /api/favourites/:venueId        — Remove favourite
POST   /api/reviews                    — Submit review
GET    /api/loyalty                    — Loyalty points + history
GET    /api/notifications              — List notifications
PUT    /api/notifications/:id/read     — Mark as read
GET    /api/referral                   — Referral code + stats
```

### Vendor Authenticated

```
POST   /api/vendor/auth/register       — Vendor registration
POST   /api/vendor/auth/login          — Vendor login
GET    /api/vendor/profile             — Venue profile
PUT    /api/vendor/profile             — Update profile
GET    /api/vendor/menu/categories     — List categories
POST   /api/vendor/menu/items          — Create menu item
PUT    /api/vendor/menu/items/:id      — Update menu item
DELETE /api/vendor/menu/items/:id      — Delete menu item
POST   /api/vendor/offers              — Create offer
PUT    /api/vendor/offers/:id          — Update offer
PUT    /api/vendor/offers/:id/toggle   — Pause/activate offer
POST   /api/vendor/redemptions/scan    — Scan QR / lookup code
POST   /api/vendor/redemptions/confirm — Confirm redemption
GET    /api/vendor/redemptions         — Redemption history
GET    /api/vendor/orders              — Incoming orders
PUT    /api/vendor/orders/:id/status   — Update order status
GET    /api/vendor/analytics           — Analytics data
GET    /api/vendor/reviews             — Customer reviews
POST   /api/vendor/reviews/:id/reply   — Reply to review
GET    /api/vendor/subscription        — Current plan
POST   /api/vendor/subscription/upgrade-pos — Trigger POS upgrade
GET    /api/vendor/team                — Team members
POST   /api/vendor/team                — Add team member
```

### Sync (Internal, API-key authenticated)

```
POST   /api/sync/menu                 — Incremental menu update
POST   /api/sync/menu/full            — Full menu re-sync
POST   /api/sync/availability         — Item availability change (86'd)
POST   /api/sync/order-status         — Order status update from POS
POST   /api/sync/redemption           — Redemption event from POS
POST   /api/sync/sale-complete        — Sale completion from POS
WS     /ws/sync                       — Real-time event stream
```

### POS-Side Hooks (added to existing POS API)

```
POST   /api/pos/marketplace/redeem        — Validate + apply marketplace discount
POST   /api/pos/marketplace/inject-order  — Receive marketplace takeaway order
GET    /api/pos/marketplace/active-offers — Get active offers for venue
```

### Webhooks

```
POST   /api/webhooks/stripe            — Stripe payment/subscription events
```

### Admin (TKawa internal)

```
GET    /api/admin/venues               — All venues
PUT    /api/admin/venues/:id/approve   — Approve venue listing
PUT    /api/admin/venues/:id/suspend   — Suspend venue
GET    /api/admin/analytics            — Platform-wide analytics
GET    /api/admin/subscriptions        — Subscription management
GET    /api/admin/consumers            — Consumer management
```

---

## Fraud & Abuse Prevention

### Customer Abuse Vectors

**1. Multi-Account Abuse** — Customer creates multiple accounts to claim the same deal repeatedly or abuse referral rewards.
- Phone verification required (SMS OTP) — one phone per account
- Device fingerprinting — flag multiple accounts from same device
- Email domain restrictions — flag disposable email providers
- Referral fraud detection — flag self-referral patterns (same device, similar IP, rapid sequential signups)

**2. QR Code / Short Code Sharing** — Customer screenshots and shares their QR/code with someone else.
- Rotating QR codes — QR regenerates every 30 seconds with TOTP-style token, screenshots go stale
- Single-use codes — each code invalidated after scan
- Short expiry window — claimed deals expire in 2-4 hours
- Optional geofencing — QR only activates within venue proximity (mobile app)

**3. Deal Hoarding / No-Shows** — Customer claims deals with no intention to visit, blocking limited slots.
- Claim limits — max 2 active claims per customer at a time
- No-show tracking — if claimed deals expire unredeemed 3+ times, temp restrict claiming
- No-show reliability score — affects claim priority for limited-seat deals
- Auto-release — unclaimed deals auto-release 30 mins before timeslot ends

**4. Fake / Revenge Reviews** — Fake negative reviews or competitor review-bombing.
- Verified reviews only — can only review after a confirmed redemption
- One review per redemption
- Review window — reviews allowed within 48 hours of redemption
- Flagging system — vendors can flag suspicious reviews for admin review

**5. Wallet Chargeback Fraud** — Customer tops up wallet, spends balance, then files a chargeback.
- Stripe Radar — fraud detection on all card transactions
- Wallet spending delay — new top-ups have a short hold period before spendable (first top-up: 24hr hold)
- Chargeback webhook — auto-freeze account on chargeback, deduct wallet balance
- Top-up limits — cap amounts for new/unverified accounts

**6. Bot Attacks / Deal Scalping** — Automated scripts mass-claim limited deals.
- Rate limiting — per-IP and per-account limits on claim endpoints
- CAPTCHA — invisible reCAPTCHA for suspicious patterns
- Claim velocity check — flag accounts claiming deals faster than humanly possible
- API key required for public endpoints

**7. Location Spoofing** — Customer fakes GPS location.
- Low risk — deal claiming doesn't require location; staff verification at venue is the real gate
- Optional geofence — venues can require proximity for QR activation (defense in depth)

### Staff & Vendor Abuse Vectors

**1. Phantom / Ghost Redemptions** — Staff fabricates redemptions for non-existent customers to inflate metrics or pocket discounts.
- QR must originate from consumer app — staff can't generate codes, only scan them
- Two-party verification — consumer gets a push notification confirming redemption (can dispute if they didn't visit)
- Redemption audit log — every redemption logged with staff ID, timestamp, bill amount, consumer ID, device info
- Owner alerts — venue owner gets daily summary of all redemptions by staff member
- Anomaly detection — flag staff with unusually high redemption rates or redemptions outside business hours

**2. Staff Self-Use / Friends & Family** — Staff creates personal consumer accounts to repeatedly claim deals at their own venue.
- Cross-reference check — flag if consumer email/phone matches any vendor_user at the same venue
- Repeat consumer alerts — flag if same consumer redeems at same venue more than X times per week
- Staff-redeems-own report — admin analytics showing which staff members redeemed which consumers
- Venue owner visibility — owner dashboard shows all redemption details

**3. Bill Amount Manipulation (Standalone Venues)** — Staff inflates/deflates bill amount during manual redemption confirmation.
- POS venues are immune — bill comes from POS data, staff can't manually enter amounts
- Average bill tracking — flag redemptions with bill amounts significantly above/below venue average
- Consumer receipt — consumer sees bill amount in redemption confirmation, can dispute
- Photo receipt option — optional staff upload of physical receipt for audit trail

**4. Fake Venue Listings** — Someone registers a non-existent venue to collect consumer data or scam pre-paid takeaway orders.
- Venue verification — admin approval required before venue goes live
- ABN/business verification — require valid business registration
- Address verification — Google Places API cross-check
- Stripe identity — payment onboarding verifies business identity
- Takeaway payment hold — funds held in escrow until order is collected

**5. Vendor Review Manipulation** — Venue owner creates consumer accounts to leave fake positive reviews.
- All customer multi-account protections apply (device fingerprint, phone verification)
- Review velocity — flag venues that receive many 5-star reviews in a short burst
- Same-device cross-check — flag reviews from devices that also logged into vendor app
- Admin moderation queue — suspicious review patterns auto-flagged

**6. Offer Price Gaming** — Vendor inflates regular menu prices on marketplace then shows a large discount.
- POS venues: price audit — marketplace_price_cents tracked against POS price, flag large discrepancies
- Price change history — log all price changes, flag pre-deal price inflation
- Consumer reporting — "report misleading offer" button on venue page
- Offer review — admin can review and remove misleading offers

### Platform-Level Protections

**Audit Logging** — Every sensitive action logged immutably: claims, redemptions, cancellations, wallet transactions, staff actions, login attempts. Includes actor ID, IP, device fingerprint, timestamp.

**Trust Scores** — Both consumers and venues accumulate a trust score. High no-show rate, chargebacks, or flagged activity lowers score. Low scores trigger restrictions: CAPTCHA on claims, manual review on high-value orders, temporary suspensions.

**Admin Fraud Dashboard** — Real-time dashboard showing anomalous patterns, flagged accounts, chargeback rates, suspicious redemption spikes, multi-account clusters, review manipulation signals.

**Rate Limiting & Throttling** — Per-IP, per-account, and per-device rate limits on registration, login attempts, deal claims, wallet top-ups, review submissions, API calls.

**Dispute Resolution** — Both consumers and vendors can raise disputes. Consumer: "overcharged", "deal wasn't honoured". Vendor: "fraudulent redemption", "chargeback on valid order". Admin reviews with full audit trail.

**Consumer Confirmation Loop** — After every redemption, the consumer receives a push notification: "Your deal at [Venue] was redeemed — $X discount on $Y bill." If they didn't visit, they can flag it — making phantom redemptions detectable.

### Fraud Prevention Database Tables

**consumer_trust** — consumer_id, trust_score, no_show_count, chargeback_count, flags[], restricted_until, updated_at

**venue_trust** — venue_id, trust_score, flags[], suspended_until, verified_at, abn_verified (bool), updated_at

**audit_log** — id, actor_type (consumer|vendor|staff|admin), actor_id, action, resource_type, resource_id, metadata (jsonb), ip, device_fingerprint, created_at

**disputes** — id, raised_by_type, raised_by_id, against_type, against_id, reason, description, status (open|investigating|resolved), resolution, admin_id, created_at, resolved_at

**device_fingerprints** — id, consumer_id, fingerprint_hash, platform, last_seen_at

**price_change_log** — id, venue_id, menu_item_id, old_price_cents, new_price_cents, changed_by, created_at

---

## Key Design Decisions

1. **Full isolation between POS and marketplace** — separate APIs, separate databases, separate deployments. Marketplace traffic cannot impact POS operations.

2. **Menu schema mirrors POS schema** — `pos_item_id`, `pos_category_id`, `pos_modifier_id` fields on marketplace menu tables enable seamless one-click migration when standalone vendors upgrade to TKawa POS.

3. **Marketplace price overrides** — `marketplace_price_cents` and `is_visible_marketplace` on menu items let POS venues customize their marketplace presence without affecting POS operations.

4. **QR primary, code fallback** — QR scanning is the primary redemption method; 6-character short codes are the fallback.

5. **Wallet for takeaway, pay-at-venue for dine-in** — Wallet is used for pre-order takeaway payments. Dine-in deals are redeemed at the venue with normal payment methods.

6. **Time-based dynamic pricing** — `offer_timeslots` table enables EatClub-style capacity optimization where discounts vary by time of day.

7. **Subscription revenue model** — TKawa POS customers get marketplace access via plan tier. Non-TKawa venues pay separate marketplace subscriptions.

8. **POS changes on both web and mobile** — Every POS integration touchpoint (scanner, order badges, settings, menu overrides, reports, notifications) is implemented on both POS web and POS mobile apps.

9. **Event-driven sync with resilience** — WebSocket for real-time, HTTP for near-real-time, batch for safety net. Events are queued for offline POS replay.

10. **Standalone vendor → POS upgrade funnel** — Marketplace serves as an acquisition channel for TKawa POS. Menu data entered by standalone vendors is structured for zero-friction POS migration.

11. **Multi-layered fraud prevention** — Rotating QR codes, device fingerprinting, trust scores, consumer confirmation loop, audit logging, and anomaly detection protect against both customer and staff/vendor abuse. POS-integrated venues are inherently more fraud-resistant (bill data comes from POS, not manual entry).
