# POS Marketplace Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the POS web and mobile apps' marketplace integration to feature parity with the standalone marketplace-vendor dashboard, using direct calls to marketplace-api (port 4100).

**Architecture:** POS web app calls marketplace-api directly for all marketplace features. Auth is seamless — POS API provisions a vendor JWT on staff login via a new sync endpoint. A shared `useMarketplace()` hook wraps the marketplace axios client.

**Tech Stack:** React (CRA), Tailwind CSS, Recharts, Axios, Expo React Native, lucide-react icons, html5-qrcode

**Spec:** `docs/superpowers/specs/2026-04-10-pos-marketplace-upgrade-design.md`

---

## File Structure

### New files (POS Web)
- `apps/web/src/hooks/useMarketplace.js` — marketplace axios instance + token management
- `apps/web/src/components/marketplace/MarketplaceManager.js` — tabbed container replacing MarketplaceSettings
- `apps/web/src/components/marketplace/VenueProfileTab.js` — full venue profile form
- `apps/web/src/components/marketplace/OffersTab.js` — advanced offer CRUD with timeslots
- `apps/web/src/components/marketplace/MenuTab.js` — menu categories + items management
- `apps/web/src/components/marketplace/ReviewsTab.js` — review feed with reply
- `apps/web/src/components/marketplace/TeamTab.js` — team member management
- `apps/web/src/components/marketplace/BillingTab.js` — read-only subscription info
- `apps/web/src/components/MarketplaceOrders.js` — order management with status workflow
- `apps/web/src/components/MarketplaceAnalytics.js` — analytics dashboard with charts

### New files (Marketplace API)
- No new files — add `vendor-token` endpoint to existing `apps/marketplace-api/src/routes/sync.ts`

### New files (POS API)
- No new files — modify login response in existing `apps/api/src/routes/auth.js`

### New files (POS Mobile)
- `apps/mobile/lib/marketplaceApi.ts` — marketplace API client
- `apps/mobile/app/(staff)/marketplace-home.tsx` — marketplace home with stats
- `apps/mobile/app/(staff)/marketplace-redemption.tsx` — QR scan + code entry
- `apps/mobile/app/(staff)/marketplace-orders.tsx` — order list with status progression
- `apps/mobile/app/(staff)/marketplace-offers.tsx` — offer list with toggle

### Modified files
- `apps/marketplace-api/src/routes/sync.ts` — add vendor-token endpoint
- `apps/api/src/routes/auth.js` — add marketplace_token to login responses
- `apps/web/src/App.js:32-33,280-281` — replace MarketplaceSettings import/route, add new routes
- `apps/web/src/components/Sidebar.js:71,128-131` — update marketplace nav links
- `apps/web/src/components/MarketplaceWidget.js` — upgrade with pending orders badge
- `apps/mobile/app/(staff)/marketplace-settings.tsx` — replace placeholder with navigation

### Removed files
- `apps/web/src/components/MarketplaceSettings.js` — replaced by MarketplaceManager

---

## Task 0: Marketplace API vendor-token endpoint

**Files:**
- Modify: `apps/marketplace-api/src/routes/sync.ts:176` (before `return router`)

- [ ] **Step 1: Add vendor-token endpoint to sync routes**

In `apps/marketplace-api/src/routes/sync.ts`, add before the `return router;` line at line 177:

```typescript
  // --- Vendor token provisioning for POS integration ---
  router.post('/api/sync/vendor-token', async (req: Request, res: Response) => {
    const { tkawa_tenant_id } = req.body;
    if (!tkawa_tenant_id) {
      res.status(400).json({ error: 'tkawa_tenant_id is required' });
      return;
    }
    try {
      const venue = await dbGet(pool, 'SELECT id, name FROM venues WHERE tkawa_tenant_id = $1', [tkawa_tenant_id]);
      if (!venue) {
        res.status(404).json({ error: 'No venue linked to this tenant' });
        return;
      }
      // Find or create a vendor user for this venue
      let vendorUser = await dbGet(pool,
        'SELECT id, email FROM vendor_users WHERE venue_id = $1 AND role = $2 LIMIT 1',
        [venue.id, 'owner']
      );
      if (!vendorUser) {
        // Auto-create a vendor user for the POS-linked venue
        const email = `pos-tenant-${tkawa_tenant_id}@tkawa.internal`;
        const result = await dbRun(pool,
          `INSERT INTO vendor_users (venue_id, email, password_hash, role, name)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (email) DO UPDATE SET venue_id = $1
           RETURNING id, email`,
          [venue.id, email, 'pos-linked-no-password', 'owner', venue.name || 'POS Venue']
        );
        vendorUser = result;
      }
      const { signVendorToken } = require('../middleware/auth');
      const token = signVendorToken({
        id: vendorUser.id,
        email: vendorUser.email,
        venue_id: venue.id,
        role: 'owner',
      });
      res.json({ token, venue_id: venue.id });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 2: Fix the import to include signVendorToken at the top**

Update the import at line 4 of `apps/marketplace-api/src/routes/sync.ts`:

```typescript
import { requireSyncKey, signVendorToken } from '../middleware/auth';
```

And replace the `require` call in the endpoint with the imported `signVendorToken`.

- [ ] **Step 3: Verify the endpoint works**

Run:
```bash
curl -X POST http://localhost:4100/api/sync/vendor-token \
  -H "Content-Type: application/json" \
  -H "X-Sync-Api-Key: dev-sync-key" \
  -d '{"tkawa_tenant_id": 1}'
```

Expected: `{ "token": "eyJ...", "venue_id": 1 }` or a 404 if no venue is linked.

- [ ] **Step 4: Commit**

```bash
git add apps/marketplace-api/src/routes/sync.ts
git commit -m "feat(marketplace-api): add vendor-token endpoint for POS auth integration"
```

---

## Task 1: POS API — include marketplace_token in login responses

**Files:**
- Modify: `apps/api/src/routes/auth.js:490-510` (pin-login response)

- [ ] **Step 1: Add marketplace token provisioning helper to auth routes**

At the top of the `module.exports` function in `apps/api/src/routes/auth.js` (after line 8), add:

```javascript
  const axios = require('axios');
  const { services } = require('@tkawa/config');

  async function getMarketplaceToken(tenantId) {
    try {
      const syncKey = process.env.SYNC_API_KEY || 'dev-sync-key';
      const { data } = await axios.post(
        `${services.marketplaceApi.origin}/api/sync/vendor-token`,
        { tkawa_tenant_id: tenantId },
        { headers: { 'X-Sync-Api-Key': syncKey }, timeout: 3000 }
      );
      return data.token || null;
    } catch {
      return null;
    }
  }
```

- [ ] **Step 2: Include marketplace_token in pin-login response**

In `apps/api/src/routes/auth.js`, find the pin-login success response (around line 498 `res.json({`). Wrap it to include the marketplace token:

Replace:
```javascript
          getUserPermissions(matched.id, matched.role, (_pe, permissions) => {
            res.json({
              token: staffToken,
              user: {
                id:          matched.id,
                username:    matched.username,
                role:        matched.role,
                position:    matched.position,
                tenant_id:   tenantId,
                permissions: (permissions || []).map(p => p.key),
                pin_session: true,
              },
            });
          });
```

With:
```javascript
          getUserPermissions(matched.id, matched.role, async (_pe, permissions) => {
            const marketplace_token = await getMarketplaceToken(tenantId);
            res.json({
              token: staffToken,
              marketplace_token,
              user: {
                id:          matched.id,
                username:    matched.username,
                role:        matched.role,
                position:    matched.position,
                tenant_id:   tenantId,
                permissions: (permissions || []).map(p => p.key),
                pin_session: true,
              },
            });
          });
```

- [ ] **Step 3: Also include in legacy login response**

Find the legacy login endpoint in the same file (search for `/api/auth/login`) and add the same `marketplace_token` to its response JSON.

- [ ] **Step 4: Test pin-login returns marketplace_token**

Run:
```bash
curl -X POST http://localhost:5001/api/auth/pin-login \
  -H "Content-Type: application/json" \
  -d '{"pin": "1234", "terminal_token": "<your-terminal-token>"}'
```

Expected: Response JSON includes `marketplace_token` field (may be `null` if no venue linked, but field must exist).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/routes/auth.js
git commit -m "feat(api): include marketplace_token in login responses for POS integration"
```

---

## Task 2: useMarketplace hook

**Files:**
- Create: `apps/web/src/hooks/useMarketplace.js`

- [ ] **Step 1: Create the useMarketplace hook**

```javascript
import { useMemo, useCallback } from 'react';
import axios from 'axios';

const MARKETPLACE_API = process.env.REACT_APP_MARKETPLACE_API_URL || 'http://localhost:4100';

function getMarketplaceToken() {
  return sessionStorage.getItem('marketplace_token');
}

export function setMarketplaceToken(token) {
  if (token) sessionStorage.setItem('marketplace_token', token);
  else sessionStorage.removeItem('marketplace_token');
}

export function useMarketplace() {
  const token = getMarketplaceToken();

  const api = useMemo(() => {
    const instance = axios.create({
      baseURL: MARKETPLACE_API,
      headers: { 'Content-Type': 'application/json' },
      timeout: 15000,
    });
    instance.interceptors.request.use((config) => {
      const t = getMarketplaceToken();
      if (t) config.headers.Authorization = `Bearer ${t}`;
      return config;
    });
    return instance;
  }, []);

  const isLinked = !!token;

  return { api, isLinked };
}
```

- [ ] **Step 2: Store marketplace_token on POS login**

In `apps/web/src/contexts/AuthContext.js`, find the pin-login success handler (the `pinLogin` callback around line 137). After `setToken(staffToken)`, add:

```javascript
    // Store marketplace token for marketplace-api calls
    if (staffUser.marketplace_token) {
      sessionStorage.setItem('marketplace_token', staffUser.marketplace_token);
    }
```

Wait — the pinLogin function receives `(staffToken, staffUser)` but the API response has `marketplace_token` at the top level, not inside `user`. We need to pass it through. Find where `pinLogin` is called (in `PinLogin.js`), and check the response shape.

In `apps/web/src/components/PinLogin.js`, find the login success handler and extract `marketplace_token` from the response:

```javascript
// After successful pin login API call:
const { data } = await axios.post(...);
// Store marketplace token
if (data.marketplace_token) {
  sessionStorage.setItem('marketplace_token', data.marketplace_token);
}
pinLogin(data.token, data.user);
```

- [ ] **Step 3: Clear marketplace_token on logout**

In `apps/web/src/contexts/AuthContext.js`, find the `logout` function and add:

```javascript
sessionStorage.removeItem('marketplace_token');
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/hooks/useMarketplace.js apps/web/src/contexts/AuthContext.js apps/web/src/components/PinLogin.js
git commit -m "feat(web): add useMarketplace hook and marketplace token storage"
```

---

## Task 3: MarketplaceManager — tabbed container

**Files:**
- Create: `apps/web/src/components/marketplace/MarketplaceManager.js`
- Modify: `apps/web/src/App.js:32-33,280-281`
- Modify: `apps/web/src/components/Sidebar.js:71,128-131`
- Remove: `apps/web/src/components/MarketplaceSettings.js`

- [ ] **Step 1: Create the MarketplaceManager component**

```javascript
import React, { useState } from 'react';
import { Store, Tag, UtensilsCrossed, Star, Users, CreditCard } from 'lucide-react';
import VenueProfileTab from './VenueProfileTab';
import OffersTab from './OffersTab';
import MenuTab from './MenuTab';
import ReviewsTab from './ReviewsTab';
import TeamTab from './TeamTab';
import BillingTab from './BillingTab';
import { useMarketplace } from '../../hooks/useMarketplace';

const TABS = [
  { id: 'profile', label: 'Venue Profile', icon: Store },
  { id: 'offers', label: 'Offers', icon: Tag },
  { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { id: 'reviews', label: 'Reviews', icon: Star },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'billing', label: 'Billing', icon: CreditCard },
];

export default function MarketplaceManager() {
  const [activeTab, setActiveTab] = useState('profile');
  const { api, isLinked } = useMarketplace();

  if (!isLinked) {
    return (
      <div className="flex h-64 flex-col items-center justify-center text-center">
        <Store size={48} className="mb-4 text-slate-300" />
        <h2 className="text-lg font-semibold text-slate-700">Marketplace Not Linked</h2>
        <p className="mt-1 text-sm text-slate-500">
          Your venue is not connected to the marketplace yet. Contact support to set up the integration.
        </p>
      </div>
    );
  }

  const TabContent = {
    profile: VenueProfileTab,
    offers: OffersTab,
    menu: MenuTab,
    reviews: ReviewsTab,
    team: TeamTab,
    billing: BillingTab,
  }[activeTab];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-800">Marketplace</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your venue listing, offers, menu, and marketplace settings.
        </p>
      </div>

      {/* Tab Bar */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === tab.id
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
            }`}
          >
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <TabContent api={api} />
    </div>
  );
}
```

- [ ] **Step 2: Update App.js imports and routes**

In `apps/web/src/App.js`:

Replace line 33:
```javascript
import MarketplaceSettings from './components/MarketplaceSettings';
```
With:
```javascript
import MarketplaceManager from './components/marketplace/MarketplaceManager';
```

Replace line 281:
```javascript
<Route path="/marketplace-settings" element={<ProtectedRoute requiredPermission="settings.access"><MarketplaceSettings /></ProtectedRoute>} />
```
With:
```javascript
<Route path="/marketplace-settings" element={<ProtectedRoute requiredPermission="settings.access"><MarketplaceManager /></ProtectedRoute>} />
```

Add after the marketplace-settings route:
```javascript
<Route path="/marketplace-orders" element={<ProtectedRoute requiredPermission="pos.access"><MarketplaceOrders /></ProtectedRoute>} />
<Route path="/marketplace-analytics" element={<ProtectedRoute requiredPermission="reports.access"><MarketplaceAnalytics /></ProtectedRoute>} />
```

Add corresponding imports at the top:
```javascript
import MarketplaceOrders from './components/MarketplaceOrders';
import MarketplaceAnalytics from './components/MarketplaceAnalytics';
```

(MarketplaceOrders and MarketplaceAnalytics will be created in later tasks — use lazy imports or add the imports when those components exist.)

- [ ] **Step 3: Update Sidebar navigation**

In `apps/web/src/components/Sidebar.js`:

At line 71, after the Marketplace item, add marketplace orders:
```javascript
{ name: 'Marketplace Orders', path: '/marketplace-orders', icon: ShoppingBag, permission: 'pos.access' },
```

At line 131, replace `Marketplace settings` with two items:
```javascript
{ name: 'Marketplace', path: '/marketplace-settings', icon: Percent, permission: 'settings.access' },
{ name: 'Marketplace Analytics', path: '/marketplace-analytics', icon: TrendingDown, permission: 'reports.access' },
```

Make sure `ShoppingBag` and `TrendingDown` are imported from lucide-react at the top of Sidebar.js.

- [ ] **Step 4: Delete old MarketplaceSettings.js**

```bash
rm apps/web/src/components/MarketplaceSettings.js
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/marketplace/MarketplaceManager.js apps/web/src/App.js apps/web/src/components/Sidebar.js
git rm apps/web/src/components/MarketplaceSettings.js
git commit -m "feat(web): replace MarketplaceSettings with tabbed MarketplaceManager"
```

---

## Task 4: VenueProfileTab

**Files:**
- Create: `apps/web/src/components/marketplace/VenueProfileTab.js`

- [ ] **Step 1: Create VenueProfileTab**

Port the venue profile form from `apps/marketplace-vendor/src/pages/VenueProfile.jsx` (266 lines), adapted to POS styling (Tailwind utility classes, `border-slate-200` style).

The component receives `{ api }` prop (the marketplace axios instance from useMarketplace).

Key elements:
- Form state: name, description, cuisine_tags (comma-separated), address, city, state, postcode, phone, email, image_url, logo_url, is_published
- Opening hours editor: 7 days, open/close times, closed toggle per day
- API calls: `GET /api/vendor/profile`, `PUT /api/vendor/profile`
- Image preview for cover and logo URLs
- Published toggle switch
- Save button with success feedback

```javascript
import React, { useState, useEffect } from 'react';
import { Save, Store, MapPin, Clock, Camera } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DEFAULT_HOURS = DAYS.reduce((acc, day) => {
  acc[day.toLowerCase()] = { open: '09:00', close: '21:00', closed: false };
  return acc;
}, {});

export default function VenueProfileTab({ api }) {
  const [form, setForm] = useState({
    name: '', description: '', cuisine_tags: '',
    address: '', city: '', state: '', postcode: '',
    phone: '', email: '', image_url: '', logo_url: '',
    is_published: false,
  });
  const [hours, setHours] = useState(DEFAULT_HOURS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get('/api/vendor/profile');
        const p = data.venue || data;
        setForm({
          name: p.name || '',
          description: p.description || '',
          cuisine_tags: (p.cuisine_tags || p.cuisineTags || []).join(', '),
          address: p.address || '',
          city: p.city || '',
          state: p.state || '',
          postcode: p.postcode || '',
          phone: p.phone || '',
          email: p.email || '',
          image_url: p.image_url || p.imageUrl || '',
          logo_url: p.logo_url || p.logoUrl || '',
          is_published: p.is_published ?? p.isPublished ?? false,
        });
        if (p.opening_hours || p.openingHours) {
          setHours({ ...DEFAULT_HOURS, ...(p.opening_hours || p.openingHours) });
        }
      } catch { /* empty profile is fine */ }
      setLoading(false);
    })();
  }, [api]);

  const update = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: val }));
    setMsg('');
  };

  const updateHours = (day, field, val) => {
    setHours((prev) => ({
      ...prev,
      [day.toLowerCase()]: { ...prev[day.toLowerCase()], [field]: val },
    }));
    setMsg('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await api.put('/api/vendor/profile', {
        ...form,
        cuisine_tags: form.cuisine_tags ? form.cuisine_tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
        opening_hours: hours,
      });
      setMsg('Profile saved successfully.');
    } catch (ex) {
      setErr(ex.response?.data?.error || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" /></div>;
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {err && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      {msg && <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}

      {/* Published toggle */}
      <div className="flex items-center justify-end gap-2">
        <span className={`text-sm font-medium ${form.is_published ? 'text-green-700' : 'text-slate-500'}`}>
          {form.is_published ? 'Published' : 'Unpublished'}
        </span>
        <button type="button" onClick={() => setForm((f) => ({ ...f, is_published: !f.is_published }))}
          className={`relative h-6 w-11 rounded-full transition ${form.is_published ? 'bg-green-500' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${form.is_published ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>

      {/* Basic Info */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-800"><Store size={20} /> Basic Information</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">Venue Name</label>
            <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.name} onChange={update('name')} required />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">Description</label>
            <textarea className="mt-1 w-full rounded border border-slate-300 px-3 py-2" rows={3} value={form.description} onChange={update('description')} />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">Cuisine Tags (comma-separated)</label>
            <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.cuisine_tags} onChange={update('cuisine_tags')} placeholder="Italian, Pizza, Pasta" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Phone</label>
            <input type="tel" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.phone} onChange={update('phone')} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Email</label>
            <input type="email" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.email} onChange={update('email')} />
          </div>
        </div>
      </div>

      {/* Location */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-800"><MapPin size={20} /> Location</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">Address</label>
            <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.address} onChange={update('address')} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">City</label>
            <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.city} onChange={update('city')} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">State</label>
              <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.state} onChange={update('state')} placeholder="VIC" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Postcode</label>
              <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.postcode} onChange={update('postcode')} />
            </div>
          </div>
        </div>
      </div>

      {/* Photos */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-800"><Camera size={20} /> Photos</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">Cover Image URL</label>
            <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.image_url} onChange={update('image_url')} placeholder="https://..." />
            {form.image_url && <img src={form.image_url} alt="Cover" className="mt-2 h-32 w-full rounded-lg object-cover" />}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Logo URL</label>
            <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.logo_url} onChange={update('logo_url')} placeholder="https://..." />
            {form.logo_url && <img src={form.logo_url} alt="Logo" className="mt-2 h-32 w-32 rounded-lg object-cover" />}
          </div>
        </div>
      </div>

      {/* Opening Hours */}
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-800"><Clock size={20} /> Opening Hours</h2>
        <div className="space-y-3">
          {DAYS.map((day) => {
            const dk = day.toLowerCase();
            const h = hours[dk] || { open: '09:00', close: '21:00', closed: false };
            return (
              <div key={day} className="flex items-center gap-4 rounded-lg bg-slate-50 px-4 py-2.5">
                <span className="w-28 text-sm font-medium text-slate-700">{day}</span>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!h.closed} onChange={(e) => updateHours(day, 'closed', !e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300" />
                  Open
                </label>
                {!h.closed && (
                  <>
                    <input type="time" className="rounded border border-slate-300 px-2 py-1.5 text-sm" value={h.open} onChange={(e) => updateHours(day, 'open', e.target.value)} />
                    <span className="text-slate-400">to</span>
                    <input type="time" className="rounded border border-slate-300 px-2 py-1.5 text-sm" value={h.close} onChange={(e) => updateHours(day, 'close', e.target.value)} />
                  </>
                )}
                {h.closed && <span className="text-sm text-slate-400">Closed</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Save */}
      <div className="flex items-center gap-4">
        <button type="submit" disabled={saving} className="flex items-center gap-2 rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50">
          <Save size={16} />
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 2: Verify it renders**

Open `http://localhost:3000/marketplace-settings` and confirm the Venue Profile tab loads with full form fields.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/marketplace/VenueProfileTab.js
git commit -m "feat(web): add VenueProfileTab with full venue profile management"
```

---

## Task 5: OffersTab

**Files:**
- Create: `apps/web/src/components/marketplace/OffersTab.js`

- [ ] **Step 1: Create OffersTab**

Port from `apps/marketplace-vendor/src/pages/Offers.jsx` (394 lines). Key features:
- Offer list with status badges (active/paused/draft/expired)
- Create/edit modal with: title, description, discount_type (percent/fixed/time_based), discount_value, min_spend_cents, offer_type (dine_in/takeaway/both), valid_from, valid_until, max_redemptions, status
- Time-slot builder for time_based offers: day, start, end, discount_value, max_claims
- Play/pause toggle per offer
- Filter tabs: all, active, paused, draft, expired

API calls via `api` prop:
- `GET /api/vendor/offers`
- `POST /api/vendor/offers`
- `PUT /api/vendor/offers/:id`
- `PUT /api/vendor/offers/:id/toggle`

Adapt styling to POS Tailwind classes (slate borders, teal buttons).

The component is large (~400 lines) but self-contained. It includes an inline OfferModal sub-component.

- [ ] **Step 2: Verify offers tab works**

Navigate to Marketplace > Offers tab. Create an offer, toggle it, verify it appears in the consumer marketplace app at `localhost:5173`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/marketplace/OffersTab.js
git commit -m "feat(web): add OffersTab with advanced offer management and timeslots"
```

---

## Task 6: MenuTab

**Files:**
- Create: `apps/web/src/components/marketplace/MenuTab.js`

- [ ] **Step 1: Create MenuTab**

Port from `apps/marketplace-vendor/src/pages/MenuManager.jsx` (386 lines). Key features:
- Category CRUD with inline modal
- Item CRUD with modal: name, description, price, category, dietary_tags, image_url, is_available, show_on_marketplace, marketplace_price_cents
- Collapsible category sections
- Visibility toggle (eye icon) per item

API calls via `api` prop:
- `GET/POST/PUT/DELETE /api/vendor/menu/categories`
- `GET/POST/PUT/DELETE /api/vendor/menu/items`

- [ ] **Step 2: Verify menu tab**

Create a category and item, verify they appear in the consumer marketplace venue page.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/marketplace/MenuTab.js
git commit -m "feat(web): add MenuTab with category and item management"
```

---

## Task 7: ReviewsTab

**Files:**
- Create: `apps/web/src/components/marketplace/ReviewsTab.js`

- [ ] **Step 1: Create ReviewsTab**

Port from `apps/marketplace-vendor/src/pages/Reviews.jsx` (195 lines). Key features:
- Review list with star ratings, customer name, comment, date
- Reply inline to reviews
- Average rating summary at top

API calls via `api` prop:
- `GET /api/vendor/reviews`
- `POST /api/vendor/reviews/:id/reply`

```javascript
import React, { useState, useEffect, useCallback } from 'react';
import { Star, MessageCircle, Send, User, Clock } from 'lucide-react';

function StarRating({ rating }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={14} className={i <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'} />
      ))}
    </div>
  );
}

export default function ReviewsTab({ api }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/reviews');
      setReviews(Array.isArray(data) ? data : data?.reviews || []);
    } catch { /* empty */ }
    setLoading(false);
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const handleReply = async (reviewId) => {
    if (!replyText.trim()) return;
    setReplying(true);
    try {
      await api.post(`/api/vendor/reviews/${reviewId}/reply`, { reply: replyText.trim() });
      setReplyingTo(null);
      setReplyText('');
      load();
    } catch (ex) {
      alert(ex.response?.data?.error || 'Failed to reply');
    } finally {
      setReplying(false);
    }
  };

  if (loading) {
    return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" /></div>;
  }

  const avgRating = reviews.length ? (reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length).toFixed(1) : '0.0';

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-3xl font-bold text-slate-800">{avgRating}</div>
        <div>
          <StarRating rating={Math.round(parseFloat(avgRating))} />
          <p className="text-sm text-slate-500">{reviews.length} review{reviews.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      {/* Review List */}
      {reviews.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">No reviews yet.</div>
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100">
                    <User size={16} className="text-slate-500" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-slate-800">{r.consumer_name || r.consumerName || 'Customer'}</div>
                    <StarRating rating={r.rating} />
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs text-slate-400">
                  <Clock size={12} />
                  {r.created_at ? new Date(r.created_at).toLocaleDateString() : ''}
                </div>
              </div>
              {r.comment && <p className="mt-2 text-sm text-slate-600">{r.comment}</p>}

              {/* Existing reply */}
              {(r.reply || r.vendor_reply) && (
                <div className="mt-3 rounded bg-slate-50 p-3 text-sm">
                  <span className="font-medium text-slate-700">Your reply: </span>
                  <span className="text-slate-600">{r.reply || r.vendor_reply}</span>
                </div>
              )}

              {/* Reply action */}
              {!(r.reply || r.vendor_reply) && (
                replyingTo === r.id ? (
                  <div className="mt-3 flex gap-2">
                    <input className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm" placeholder="Write a reply..."
                      value={replyText} onChange={(e) => setReplyText(e.target.value)} />
                    <button onClick={() => handleReply(r.id)} disabled={replying}
                      className="flex items-center gap-1 rounded bg-teal-700 px-3 py-2 text-sm text-white hover:bg-teal-800 disabled:opacity-50">
                      <Send size={14} /> Reply
                    </button>
                    <button onClick={() => { setReplyingTo(null); setReplyText(''); }}
                      className="rounded border border-slate-300 px-3 py-2 text-sm text-slate-600">Cancel</button>
                  </div>
                ) : (
                  <button onClick={() => setReplyingTo(r.id)}
                    className="mt-2 flex items-center gap-1 text-sm text-teal-700 hover:text-teal-800">
                    <MessageCircle size={14} /> Reply
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/marketplace/ReviewsTab.js
git commit -m "feat(web): add ReviewsTab with review feed and reply"
```

---

## Task 8: TeamTab

**Files:**
- Create: `apps/web/src/components/marketplace/TeamTab.js`

- [ ] **Step 1: Create TeamTab**

Port from `apps/marketplace-vendor/src/pages/Team.jsx` (188 lines). Key features:
- Team member list with name, email, role badge (owner/manager/staff)
- Invite form: name, email, password, role selector
- Remove member with confirmation

API calls via `api` prop:
- `GET /api/vendor/team`
- `POST /api/vendor/team` (invite)
- `DELETE /api/vendor/team/:id` (remove)

Follow same pattern as ReviewsTab — receives `{ api }` prop, POS Tailwind styling.

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/marketplace/TeamTab.js
git commit -m "feat(web): add TeamTab with team member management"
```

---

## Task 9: BillingTab

**Files:**
- Create: `apps/web/src/components/marketplace/BillingTab.js`

- [ ] **Step 1: Create BillingTab**

Port from `apps/marketplace-vendor/src/pages/Billing.jsx` (180 lines). Read-only display:
- Current plan card (Basic/Pro/Premium) with price and features
- Plan comparison grid
- Subscription status and next billing date

API calls via `api` prop:
- `GET /api/vendor/subscription`

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/marketplace/BillingTab.js
git commit -m "feat(web): add BillingTab with subscription info"
```

---

## Task 10: MarketplaceOrders

**Files:**
- Create: `apps/web/src/components/MarketplaceOrders.js`

- [ ] **Step 1: Create MarketplaceOrders**

Port from `apps/marketplace-vendor/src/pages/Orders.jsx` (203 lines). Key features:
- Status tabs with counts: All, Pending, Confirmed, Preparing, Ready, Collected, Cancelled
- Order cards with: order #, customer, items, special instructions, pickup time, total, discount, time elapsed
- One-click status progression buttons (Confirm → Start Preparing → Mark Ready → Mark Collected)
- Cancel button with confirmation
- Auto-refresh every 30 seconds via `setInterval`

API calls via `useMarketplace()` hook:
- `GET /api/vendor/orders`
- `PUT /api/vendor/orders/:id/status`

Status config matching the vendor dashboard:
```javascript
const STATUS_CONFIG = {
  pending:   { label: 'Pending',   color: 'bg-yellow-50 text-yellow-700', next: 'confirmed' },
  confirmed: { label: 'Confirmed', color: 'bg-blue-50 text-blue-700',     next: 'preparing' },
  preparing: { label: 'Preparing', color: 'bg-orange-50 text-orange-700', next: 'ready' },
  ready:     { label: 'Ready',     color: 'bg-green-50 text-green-700',   next: 'collected' },
  collected: { label: 'Collected', color: 'bg-slate-100 text-slate-600',  next: null },
  cancelled: { label: 'Cancelled', color: 'bg-red-50 text-red-600',      next: null },
};
```

- [ ] **Step 2: Verify orders flow**

Place an order via the consumer marketplace app, then manage it from POS at `/marketplace-orders`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/MarketplaceOrders.js
git commit -m "feat(web): add MarketplaceOrders with order management and status workflow"
```

---

## Task 11: MarketplaceAnalytics

**Files:**
- Create: `apps/web/src/components/MarketplaceAnalytics.js`

- [ ] **Step 1: Create MarketplaceAnalytics**

Port from `apps/marketplace-vendor/src/pages/Analytics.jsx` (203 lines). Key features:
- 6 stat cards: Total Redemptions, Revenue, Active Offers, Avg Rating, Unique Customers, Avg Bill
- Bar chart: daily redemptions + revenue (Recharts BarChart)
- Popular items list
- Peak times display

API calls via `useMarketplace()` hook:
- `GET /api/vendor/analytics`

Uses Recharts (already in POS web `package.json`): `BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer`.

- [ ] **Step 2: Verify analytics page**

Navigate to `/marketplace-analytics` and confirm charts render.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/MarketplaceAnalytics.js
git commit -m "feat(web): add MarketplaceAnalytics dashboard with charts"
```

---

## Task 12: Upgrade MarketplaceWidget

**Files:**
- Modify: `apps/web/src/components/MarketplaceWidget.js`

- [ ] **Step 1: Add pending orders count and analytics link**

In `apps/web/src/components/MarketplaceWidget.js`, add:
1. Import `useMarketplace` hook
2. Fetch pending orders count from `GET /api/vendor/orders?status=pending`
3. Display pending orders count as a badge
4. Add "View Analytics" and "View Orders" links
5. Fix the offers data shape handling (already done earlier)

Add to the existing fetch:
```javascript
const { api: mktApi, isLinked } = useMarketplace();

// Inside the fetch function, add:
if (isLinked) {
  try {
    const ordersRes = await mktApi.get('/api/vendor/orders', { params: { status: 'pending' } });
    const orders = Array.isArray(ordersRes.data) ? ordersRes.data : ordersRes.data?.orders || [];
    setPendingOrders(orders.length);
  } catch { /* silent */ }
}
```

Add navigation links at the bottom of the widget:
```javascript
<div className="flex gap-3 pt-2 border-t border-slate-100">
  <a href="/marketplace-orders" className="text-xs font-medium text-teal-700 hover:text-teal-800">View Orders</a>
  <a href="/marketplace-analytics" className="text-xs font-medium text-teal-700 hover:text-teal-800">View Analytics</a>
  <a href="/marketplace-settings" className="text-xs font-medium text-teal-700 hover:text-teal-800">Settings</a>
</div>
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/MarketplaceWidget.js
git commit -m "feat(web): upgrade MarketplaceWidget with pending orders and nav links"
```

---

## Task 13: POS Mobile — marketplace API client

**Files:**
- Create: `apps/mobile/lib/marketplaceApi.ts`

- [ ] **Step 1: Create marketplaceApi.ts**

```typescript
import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import * as storage from './storage';

// Default port kept in sync with @tkawa/config (packages/config/ports.js): MARKETPLACE_API=4100
const BASE_URL = __DEV__
  ? 'http://localhost:4100'
  : 'https://marketplace-api.tkawa.com.au';

const marketplaceApi: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

marketplaceApi.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await storage.getItem('marketplace_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default marketplaceApi;
```

- [ ] **Step 2: Store marketplace_token on mobile login**

In `apps/mobile/app/(staff)/pos.tsx` or whichever file handles the pin-login response, after successful login add:

```typescript
if (data.marketplace_token) {
  await storage.setItem('marketplace_token', data.marketplace_token);
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/lib/marketplaceApi.ts
git commit -m "feat(mobile): add marketplace API client with token storage"
```

---

## Task 14: POS Mobile — marketplace screens

**Files:**
- Create: `apps/mobile/app/(staff)/marketplace-home.tsx`
- Create: `apps/mobile/app/(staff)/marketplace-redemption.tsx`
- Create: `apps/mobile/app/(staff)/marketplace-orders.tsx`
- Create: `apps/mobile/app/(staff)/marketplace-offers.tsx`
- Modify: `apps/mobile/app/(staff)/marketplace-settings.tsx`

- [ ] **Step 1: Replace marketplace-settings.tsx with navigation hub**

Replace the "Coming soon" placeholder with a navigation screen:

```typescript
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

const SCREENS = [
  { title: 'Marketplace Home', subtitle: 'Stats & overview', route: '/(staff)/marketplace-home' },
  { title: 'Scan Redemption', subtitle: 'QR code & manual entry', route: '/(staff)/marketplace-redemption' },
  { title: 'Orders', subtitle: 'Manage marketplace orders', route: '/(staff)/marketplace-orders' },
  { title: 'Offers', subtitle: 'View & toggle offers', route: '/(staff)/marketplace-offers' },
];

export default function MarketplaceScreen() {
  const theme = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ padding: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.text, marginBottom: 16 }}>Marketplace</Text>
      {SCREENS.map((s) => (
        <TouchableOpacity key={s.route} onPress={() => router.push(s.route)}
          style={{ backgroundColor: theme.card, padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: theme.border }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: theme.text }}>{s.title}</Text>
          <Text style={{ fontSize: 14, color: theme.textSecondary, marginTop: 4 }}>{s.subtitle}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}
```

- [ ] **Step 2: Create marketplace-home.tsx**

Quick stats screen: active offers, pending orders, redemptions today. Calls:
- `GET /api/vendor/analytics`
- `GET /api/vendor/orders?status=pending`

- [ ] **Step 3: Create marketplace-redemption.tsx**

QR scanner using expo-camera + manual code entry + bill confirmation. Calls:
- `POST /api/vendor/redemptions/scan`
- `POST /api/vendor/redemptions/confirm`

- [ ] **Step 4: Create marketplace-orders.tsx**

Order list with status filter and tap-to-advance status. Calls:
- `GET /api/vendor/orders`
- `PUT /api/vendor/orders/:id/status`

- [ ] **Step 5: Create marketplace-offers.tsx**

Offer list with play/pause toggle. Calls:
- `GET /api/vendor/offers`
- `PUT /api/vendor/offers/:id/toggle`

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/app/\(staff\)/marketplace-*.tsx
git commit -m "feat(mobile): add marketplace screens replacing coming-soon placeholder"
```

---

## Task 15: Final verification

- [ ] **Step 1: Start all servers**

```bash
npm run dev
```

All 9 apps should start on their dedicated ports without conflicts.

- [ ] **Step 2: Test POS web marketplace flow**

1. Login to POS at `localhost:3000`
2. Navigate to Marketplace Settings — verify tabbed UI with all 6 tabs
3. Edit venue profile — save, verify changes in consumer app at `localhost:5173`
4. Create an offer with time-based discounts
5. Navigate to Marketplace Orders — verify orders page loads
6. Navigate to Marketplace Analytics — verify charts render
7. Check Dashboard widget shows marketplace stats and links

- [ ] **Step 3: Test POS mobile marketplace flow**

1. Open mobile app on simulator
2. Navigate to Marketplace — verify navigation hub (not "Coming soon")
3. Open each sub-screen and verify it loads

- [ ] **Step 4: Commit any final fixes**

```bash
git add -A
git commit -m "fix: address issues found during marketplace upgrade verification"
```
