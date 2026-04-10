# Marketplace Admin & Vendor Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add SuperAdmin marketplace management, vendor onboarding (enable marketplace for POS tenants, standalone vendor upgrade to POS), impersonation mode, and menu import — bridging the POS API and marketplace-api systems.

**Architecture:** The POS API (`apps/api`, SQLite, port 5001) already has marketplace admin routes on `marketplace_vendors` table. The marketplace-api (`apps/marketplace-api`, PostgreSQL, port 4100) has `venues` table with `tkawa_tenant_id` for POS linking. New sync endpoints bridge the two systems. SuperAdmin UI calls both APIs — POS API via existing `superAdminApi`, marketplace-api via a new `useMarketplaceAdmin()` hook.

**Tech Stack:** React (CRA), Tailwind CSS, Express, SQLite (POS), PostgreSQL (marketplace-api), Axios

**Spec:** `docs/superpowers/specs/2026-04-10-marketplace-admin-onboarding-design.md`

---

## File Structure

### New files
- `apps/web/src/hooks/useMarketplaceAdmin.js` — admin marketplace-api axios instance
- `apps/web/src/components/SuperAdmin/MarketplaceTab.js` — marketplace tab for TenantDetail
- `apps/web/src/components/SuperAdmin/MarketplaceVenues.js` — venue list page
- `apps/web/src/components/SuperAdmin/MarketplaceVenueDetail.js` — venue detail with admin actions
- `apps/web/src/components/SuperAdmin/UpgradeWizard.js` — standalone vendor → POS upgrade

### Modified files
- `apps/marketplace-api/src/routes/sync.ts` — add provision-venue, export-menu, admin-token endpoints
- `apps/marketplace-api/src/routes/admin.ts` — add venue detail, link/unlink tenant, impersonate endpoints
- `apps/api/src/routes/marketplaceAdmin.js` — add enable-marketplace, import-menu, upgrade-vendor endpoints
- `apps/web/src/components/SuperAdmin/TenantDetail.js:15-24` — add Marketplace tab to TABS array
- `apps/web/src/components/SuperAdmin/navConfig.js:16-29` — add Marketplace nav item
- `apps/web/src/App.js` — add marketplace venues routes
- `apps/marketplace-vendor/src/App.jsx` — detect admin_token query param for impersonation
- `apps/marketplace-vendor/src/components/Layout.jsx` — show admin banner during impersonation

---

## Task 0: Marketplace API — provision-venue, export-menu, admin-token sync endpoints

**Files:**
- Modify: `apps/marketplace-api/src/routes/sync.ts`

- [ ] **Step 1: Add provision-venue endpoint**

In `apps/marketplace-api/src/routes/sync.ts`, before the `return router;` line, add:

```typescript
  // --- Provision a new venue for a POS tenant ---
  router.post('/api/sync/provision-venue', async (req: Request, res: Response) => {
    const { tkawa_tenant_id, name, address, city, state, postcode } = req.body;
    if (!tkawa_tenant_id) {
      res.status(400).json({ error: 'tkawa_tenant_id is required' });
      return;
    }
    try {
      // Check if venue already exists for this tenant
      const existing = await dbGet(pool, 'SELECT id FROM venues WHERE tkawa_tenant_id = $1', [tkawa_tenant_id]);
      if (existing) {
        res.json({ venue_id: existing.id, already_existed: true });
        return;
      }
      const slug = (name || 'venue').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + tkawa_tenant_id;
      const result = await dbRun(pool,
        `INSERT INTO venues (name, slug, address, city, state, postcode, tkawa_tenant_id, is_tkawa_pos, is_published)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, FALSE)
         RETURNING id`,
        [name || 'New Venue', slug, address || '', city || '', state || '', postcode || '', tkawa_tenant_id]
      );
      res.json({ venue_id: result.id, already_existed: false });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 2: Add export-menu endpoint**

```typescript
  // --- Export marketplace menu for POS import ---
  router.post('/api/sync/export-menu', async (req: Request, res: Response) => {
    const { tkawa_tenant_id } = req.body;
    if (!tkawa_tenant_id) {
      res.status(400).json({ error: 'tkawa_tenant_id is required' });
      return;
    }
    try {
      const venue = await dbGet(pool, 'SELECT id FROM venues WHERE tkawa_tenant_id = $1', [tkawa_tenant_id]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not linked to this tenant' });
        return;
      }
      const categories = await dbAll(pool,
        'SELECT id, name, sort_order FROM menu_categories WHERE venue_id = $1 ORDER BY sort_order',
        [venue.id]
      );
      const items = await dbAll(pool,
        `SELECT mi.id, mi.name, mi.description, mi.price_cents, mi.dietary_tags,
                mi.image_url, mi.is_available, mc.name as category_name
         FROM menu_items mi
         LEFT JOIN menu_categories mc ON mi.category_id = mc.id
         WHERE mi.venue_id = $1
         ORDER BY mc.sort_order, mi.name`,
        [venue.id]
      );
      res.json({ categories, items });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 3: Add admin-token endpoint**

```typescript
  // --- Admin token provisioning for SuperAdmin portal ---
  router.post('/api/sync/admin-token', async (req: Request, res: Response) => {
    const { superadmin_id, email } = req.body;
    if (!superadmin_id || !email) {
      res.status(400).json({ error: 'superadmin_id and email are required' });
      return;
    }
    try {
      // Find or create admin user
      let admin = await dbGet(pool, 'SELECT id, email FROM admin_users WHERE email = $1', [email]);
      if (!admin) {
        admin = await dbRun(pool,
          `INSERT INTO admin_users (email, password_hash, role, name)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (email) DO UPDATE SET role = 'super_admin'
           RETURNING id, email`,
          [email, 'pos-superadmin-no-password', 'super_admin', `SuperAdmin ${superadmin_id}`]
        );
      }
      const token = jwt.sign(
        { id: admin.id, email: admin.email, super_admin: true, role: 'super_admin' },
        config.jwtSecret,
        { expiresIn: '8h' }
      );
      res.json({ token });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 4: Add jwt import at the top of sync.ts**

Add `import jwt from 'jsonwebtoken';` and `import { config } from '../config';` at the top if not already present. Also import `dbAll` from helpers.

- [ ] **Step 5: Commit**

```bash
git add apps/marketplace-api/src/routes/sync.ts
git commit -m "feat(marketplace-api): add provision-venue, export-menu, admin-token sync endpoints"
```

---

## Task 1: Marketplace API — admin venue detail, link/unlink, impersonate

**Files:**
- Modify: `apps/marketplace-api/src/routes/admin.ts`

- [ ] **Step 1: Add venue detail endpoint**

In `apps/marketplace-api/src/routes/admin.ts`, after the existing `GET /api/admin/venues` route, add:

```typescript
  // --- Venue detail with stats ---
  router.get('/api/admin/venues/:id', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool,
        `SELECT v.*, vt.trust_score, vt.abn_verified
         FROM venues v LEFT JOIN venue_trust vt ON v.id = vt.venue_id
         WHERE v.id = $1`,
        [req.params.id]
      );
      if (!venue) {
        res.status(404).json({ error: 'Venue not found' });
        return;
      }
      const [offers, stats, team] = await Promise.all([
        dbAll(pool, 'SELECT id, title, discount_type, discount_value, status, created_at FROM offers WHERE venue_id = $1 ORDER BY created_at DESC LIMIT 20', [venue.id]),
        dbGet(pool,
          `SELECT COUNT(*) as total_redemptions, COALESCE(SUM(bill_amount_cents), 0) as total_revenue
           FROM redemptions WHERE venue_id = $1`,
          [venue.id]
        ),
        dbAll(pool, 'SELECT id, name, email, role, created_at FROM vendor_users WHERE venue_id = $1', [venue.id]),
      ]);
      res.json({ venue, offers, stats, team });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 2: Add link-tenant endpoint**

```typescript
  // --- Link venue to POS tenant ---
  router.put('/api/admin/venues/:id/link-tenant', async (req: Request, res: Response) => {
    const { tkawa_tenant_id } = req.body;
    if (!tkawa_tenant_id) {
      res.status(400).json({ error: 'tkawa_tenant_id is required' });
      return;
    }
    try {
      // Check no other venue is linked to this tenant
      const existing = await dbGet(pool,
        'SELECT id, name FROM venues WHERE tkawa_tenant_id = $1 AND id != $2',
        [tkawa_tenant_id, req.params.id]
      );
      if (existing) {
        res.status(409).json({ error: `Tenant already linked to venue "${existing.name}" (id: ${existing.id})` });
        return;
      }
      await dbRun(pool,
        'UPDATE venues SET tkawa_tenant_id = $1, is_tkawa_pos = TRUE, updated_at = NOW() WHERE id = $2',
        [tkawa_tenant_id, req.params.id]
      );
      await dbRun(pool,
        `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id, metadata)
         VALUES ('admin', $1, 'venue_linked', 'venue', $2, $3)`,
        [req.adminUser!.id, req.params.id, JSON.stringify({ tkawa_tenant_id })]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 3: Add unlink-tenant endpoint**

```typescript
  // --- Unlink venue from POS tenant ---
  router.put('/api/admin/venues/:id/unlink-tenant', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT tkawa_tenant_id FROM venues WHERE id = $1', [req.params.id]);
      await dbRun(pool,
        'UPDATE venues SET tkawa_tenant_id = NULL, is_tkawa_pos = FALSE, updated_at = NOW() WHERE id = $1',
        [req.params.id]
      );
      await dbRun(pool,
        `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id, metadata)
         VALUES ('admin', $1, 'venue_unlinked', 'venue', $2, $3)`,
        [req.adminUser!.id, req.params.id, JSON.stringify({ previous_tenant_id: venue?.tkawa_tenant_id })]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 4: Add impersonate endpoint**

```typescript
  // --- Impersonate vendor (returns vendor JWT for admin) ---
  router.post('/api/admin/venues/:id/impersonate', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT id, name FROM venues WHERE id = $1', [req.params.id]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not found' });
        return;
      }
      let vendorUser = await dbGet(pool,
        `SELECT id, email FROM vendor_users WHERE venue_id = $1 AND role = 'owner' LIMIT 1`,
        [venue.id]
      );
      if (!vendorUser) {
        const email = `admin-impersonate-${venue.id}@tkawa.internal`;
        vendorUser = await dbRun(pool,
          `INSERT INTO vendor_users (venue_id, email, password_hash, role, name)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (email) DO UPDATE SET venue_id = $1
           RETURNING id, email`,
          [venue.id, email, 'admin-impersonation', 'owner', venue.name]
        );
      }
      const token = signVendorToken({
        id: vendorUser.id,
        email: vendorUser.email,
        venue_id: venue.id,
        role: 'owner',
      });
      await dbRun(pool,
        `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id)
         VALUES ('admin', $1, 'impersonation_started', 'venue', $2)`,
        [req.adminUser!.id, req.params.id]
      );
      res.json({ token, venue_name: venue.name });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
```

- [ ] **Step 5: Add signVendorToken import**

At the top of `admin.ts`, update imports to include `signVendorToken`:
```typescript
import { requireAdmin, signVendorToken } from '../middleware/auth';
```

Also add `dbAll` to the helpers import if not present.

- [ ] **Step 6: Commit**

```bash
git add apps/marketplace-api/src/routes/admin.ts
git commit -m "feat(marketplace-api): add venue detail, link/unlink tenant, impersonate admin endpoints"
```

---

## Task 2: POS API — enable-marketplace, import-menu, upgrade-vendor

**Files:**
- Modify: `apps/api/src/routes/marketplaceAdmin.js`

- [ ] **Step 1: Add enable-marketplace endpoint**

In `apps/api/src/routes/marketplaceAdmin.js`, before the `return router;` line, add:

```javascript
  const axios = require('axios');
  const { services } = require('@tkawa/config');
  const SYNC_KEY = process.env.SYNC_API_KEY || 'dev-sync-key';
  const MKT_API = services.marketplaceApi.origin;

  // ── Marketplace onboarding ──────────────────────────────────────────────

  /**
   * POST /api/super-admin/marketplace/tenants/:tenantId/enable
   * Creates a marketplace venue linked to a POS tenant.
   */
  router.post('/api/super-admin/marketplace/tenants/:tenantId/enable', async (req, res) => {
    const tenantId = parseInt(req.params.tenantId);
    try {
      const tenant = await dbGet(db, 'SELECT id, name, address, city FROM tenants WHERE id = ?', [tenantId]);
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const { data } = await axios.post(`${MKT_API}/api/sync/provision-venue`, {
        tkawa_tenant_id: tenantId,
        name: tenant.name,
        address: tenant.address || '',
        city: tenant.city || '',
      }, { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 5000 });

      await auditLog(db, req.superAdmin.id, 'marketplace_enabled_for_tenant', tenantId, {
        venue_id: data.venue_id,
        already_existed: data.already_existed,
      });

      res.json({ venue_id: data.venue_id, already_existed: data.already_existed });
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });
```

- [ ] **Step 2: Add import-marketplace-menu endpoint**

```javascript
  /**
   * POST /api/super-admin/marketplace/tenants/:tenantId/import-menu
   * Imports menu items from marketplace venue into POS tenant.
   */
  router.post('/api/super-admin/marketplace/tenants/:tenantId/import-menu', async (req, res) => {
    const tenantId = parseInt(req.params.tenantId);
    try {
      // Export from marketplace-api
      const { data: menuData } = await axios.post(`${MKT_API}/api/sync/export-menu`, {
        tkawa_tenant_id: tenantId,
      }, { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 10000 });

      let categoriesCreated = 0;
      let itemsCreated = 0;
      let itemsSkipped = 0;

      // Import categories
      const categoryMap = {}; // marketplace category name -> POS category id
      for (const cat of (menuData.categories || [])) {
        const existing = await dbGet(db,
          'SELECT id FROM categories WHERE tenant_id = ? AND name = ?',
          [tenantId, cat.name]
        );
        if (existing) {
          categoryMap[cat.name] = existing.id;
        } else {
          const result = await dbRun(db,
            'INSERT INTO categories (tenant_id, name, sort_order) VALUES (?, ?, ?)',
            [tenantId, cat.name, cat.sort_order || 0]
          );
          categoryMap[cat.name] = result.lastID;
          categoriesCreated++;
        }
      }

      // Import items
      for (const item of (menuData.items || [])) {
        const catId = item.category_name ? (categoryMap[item.category_name] || null) : null;
        const existing = await dbGet(db,
          'SELECT id FROM menu_items WHERE tenant_id = ? AND name = ? AND category_id IS ?',
          [tenantId, item.name, catId]
        );
        if (existing) {
          itemsSkipped++;
          continue;
        }
        await dbRun(db,
          `INSERT INTO menu_items (tenant_id, name, description, price, category_id, image_url, is_active, tags)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [tenantId, item.name, item.description || '', (item.price_cents || 0) / 100,
           catId, item.image_url || null, item.is_available ? 1 : 0,
           JSON.stringify(item.dietary_tags || [])]
        );
        itemsCreated++;
      }

      await auditLog(db, req.superAdmin.id, 'marketplace_menu_imported', tenantId, {
        categories_created: categoriesCreated, items_created: itemsCreated, items_skipped: itemsSkipped,
      });

      res.json({ categories_created: categoriesCreated, items_created: itemsCreated, items_skipped: itemsSkipped });
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });
```

- [ ] **Step 3: Add upgrade-vendor endpoint**

```javascript
  /**
   * POST /api/super-admin/marketplace/upgrade-vendor
   * Upgrades a standalone marketplace vendor to a full POS tenant.
   * Body: { venue_id, plan, timezone, import_menu }
   */
  router.post('/api/super-admin/marketplace/upgrade-vendor', async (req, res) => {
    const { venue_id, plan, timezone, import_menu } = req.body;
    if (!venue_id) return res.status(400).json({ error: 'venue_id is required' });

    try {
      // 1. Get venue detail from marketplace-api
      const adminToken = await getMarketplaceAdminToken(req.superAdmin);
      const { data: venueData } = await axios.get(`${MKT_API}/api/admin/venues/${venue_id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        timeout: 5000,
      });
      const venue = venueData.venue;
      if (!venue) return res.status(404).json({ error: 'Venue not found in marketplace' });
      if (venue.tkawa_tenant_id) return res.status(400).json({ error: 'Venue already linked to a POS tenant' });

      // 2. Find vendor owner email
      const owner = (venueData.team || []).find(m => m.role === 'owner');
      const email = owner?.email || `venue-${venue_id}@tkawa.internal`;

      // 3. Create POS tenant
      const tenantResult = await dbRun(db,
        `INSERT INTO tenants (name, address, city, state, postcode, plan, timezone, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)`,
        [venue.name, venue.address || '', venue.city || '', venue.state || '', venue.postcode || '',
         plan || 'starter', timezone || 'Australia/Melbourne']
      );
      const tenantId = tenantResult.lastID;

      // 4. Create POS admin user
      const bcrypt = require('bcryptjs');
      const tempPassword = Math.random().toString(36).slice(2, 10);
      const hash = await bcrypt.hash(tempPassword, 10);
      await dbRun(db,
        `INSERT INTO users (tenant_id, username, email, password_hash, role, is_active, force_password_change, created_at)
         VALUES (?, ?, ?, ?, 'admin', 1, 1, CURRENT_TIMESTAMP)`,
        [tenantId, email, email, hash]
      );

      // 5. Link venue to new tenant
      await axios.put(`${MKT_API}/api/admin/venues/${venue_id}/link-tenant`,
        { tkawa_tenant_id: tenantId },
        { headers: { Authorization: `Bearer ${adminToken}` }, timeout: 5000 }
      );

      // 6. Import menu if requested
      let menuResult = null;
      if (import_menu !== false) {
        try {
          const { data: menuData } = await axios.post(`${MKT_API}/api/sync/export-menu`,
            { tkawa_tenant_id: tenantId },
            { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 10000 }
          );
          // Same import logic as import-menu endpoint
          let categoriesCreated = 0, itemsCreated = 0;
          const categoryMap = {};
          for (const cat of (menuData.categories || [])) {
            const r = await dbRun(db, 'INSERT INTO categories (tenant_id, name, sort_order) VALUES (?, ?, ?)',
              [tenantId, cat.name, cat.sort_order || 0]);
            categoryMap[cat.name] = r.lastID;
            categoriesCreated++;
          }
          for (const item of (menuData.items || [])) {
            const catId = item.category_name ? (categoryMap[item.category_name] || null) : null;
            await dbRun(db,
              `INSERT INTO menu_items (tenant_id, name, description, price, category_id, image_url, is_active, tags)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [tenantId, item.name, item.description || '', (item.price_cents || 0) / 100,
               catId, item.image_url || null, item.is_available ? 1 : 0,
               JSON.stringify(item.dietary_tags || [])]
            );
            itemsCreated++;
          }
          menuResult = { categories_created: categoriesCreated, items_created: itemsCreated };
        } catch { /* menu import is best-effort */ }
      }

      await auditLog(db, req.superAdmin.id, 'vendor_upgraded_to_pos', venue_id, {
        tenant_id: tenantId, plan, email, menu_imported: !!menuResult,
      });

      res.json({
        tenant_id: tenantId,
        admin_email: email,
        temp_password: tempPassword,
        menu_import: menuResult,
      });
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });

  /**
   * GET /api/super-admin/marketplace/tenant/:tenantId/venue
   * Check if a POS tenant has a linked marketplace venue.
   */
  router.get('/api/super-admin/marketplace/tenant/:tenantId/venue', async (req, res) => {
    try {
      const adminToken = await getMarketplaceAdminToken(req.superAdmin);
      const { data } = await axios.get(`${MKT_API}/api/admin/venues`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        params: { search: '' },
        timeout: 5000,
      });
      const venue = (data.venues || []).find(v => v.tkawa_tenant_id === parseInt(req.params.tenantId));
      if (!venue) return res.json({ linked: false });
      // Get full detail
      const { data: detail } = await axios.get(`${MKT_API}/api/admin/venues/${venue.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        timeout: 5000,
      });
      res.json({ linked: true, ...detail });
    } catch (err) {
      res.json({ linked: false, error: err.message });
    }
  });

  // Helper: get marketplace admin token for superadmin
  async function getMarketplaceAdminToken(superAdmin) {
    const { data } = await axios.post(`${MKT_API}/api/sync/admin-token`, {
      superadmin_id: superAdmin.id,
      email: superAdmin.username || `superadmin-${superAdmin.id}@tkawa.internal`,
    }, { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 3000 });
    return data.token;
  }
```

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/routes/marketplaceAdmin.js
git commit -m "feat(api): add enable-marketplace, import-menu, upgrade-vendor superadmin endpoints"
```

---

## Task 3: useMarketplaceAdmin hook

**Files:**
- Create: `apps/web/src/hooks/useMarketplaceAdmin.js`

- [ ] **Step 1: Create the hook**

```javascript
import { useMemo } from 'react';
import axios from 'axios';
import Cookies from 'js-cookie';

const MARKETPLACE_API = process.env.REACT_APP_MARKETPLACE_API_URL || 'http://localhost:4100';

export function useMarketplaceAdmin() {
  const api = useMemo(() => {
    const instance = axios.create({
      baseURL: MARKETPLACE_API,
      headers: { 'Content-Type': 'application/json' },
      timeout: 15000,
    });
    instance.interceptors.request.use((config) => {
      const token = sessionStorage.getItem('marketplace_admin_token');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });
    return instance;
  }, []);

  return { api };
}
```

- [ ] **Step 2: Provision marketplace admin token on SuperAdmin login**

In `apps/web/src/contexts/SuperAdminAuthContext.js`, in the `login` function, after setting the super admin token (around line 62-63), add a call to provision the marketplace admin token:

```javascript
      // Provision marketplace admin token
      try {
        const mktRes = await axios.post(`${API_BASE_URL}/super-admin/login`, {
          // We already have the token, use it to get marketplace admin token
        });
        // Actually, use a separate endpoint — call POS API which proxies to marketplace-api
      } catch { /* silent — marketplace features just won't work */ }
```

Actually, simpler approach: the POS API's marketplace admin endpoints already handle auth via `authenticateSuperAdmin`. The `superAdminApi` axios instance already has the token. For calls that need to go directly to marketplace-api (like impersonation), the POS API will proxy them. So we don't need a separate marketplace admin token flow for most operations.

For impersonation specifically, the POS API endpoint will return the vendor JWT which the SuperAdmin stores temporarily.

Simplify the hook to just re-export `superAdminApi` with marketplace-specific methods:

```javascript
import { superAdminApi } from '../api';

export function useMarketplaceAdmin() {
  return {
    // Venue management via POS API (which proxies to marketplace-api)
    getTenantVenue: (tenantId) => superAdminApi.get(`/api/super-admin/marketplace/tenant/${tenantId}/venue`),
    enableMarketplace: (tenantId) => superAdminApi.post(`/api/super-admin/marketplace/tenants/${tenantId}/enable`),
    importMenu: (tenantId) => superAdminApi.post(`/api/super-admin/marketplace/tenants/${tenantId}/import-menu`),
    upgradeVendor: (data) => superAdminApi.post('/api/super-admin/marketplace/upgrade-vendor', data),
    impersonateVenue: (venueId) => superAdminApi.post(`/api/super-admin/marketplace/venues/${venueId}/impersonate`),

    // Existing marketplace admin APIs
    getVendors: (params) => superAdminApi.get('/api/super-admin/marketplace/vendors', { params }),
    getVendor: (id) => superAdminApi.get(`/api/super-admin/marketplace/vendors/${id}`),
    approveVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/approve`, { notes }),
    suspendVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/suspend`, { notes }),
    reinstateVendor: (id) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/reinstate`),
    getAnalytics: () => superAdminApi.get('/api/super-admin/marketplace/analytics'),
    getSyncHealth: () => superAdminApi.get('/api/super-admin/marketplace/sync-health'),
  };
}
```

- [ ] **Step 3: Add impersonate proxy endpoint to POS API**

In `apps/api/src/routes/marketplaceAdmin.js`, add:

```javascript
  /**
   * POST /api/super-admin/marketplace/venues/:venueId/impersonate
   * Proxies to marketplace-api to get a vendor JWT for admin impersonation.
   */
  router.post('/api/super-admin/marketplace/venues/:venueId/impersonate', async (req, res) => {
    try {
      const adminToken = await getMarketplaceAdminToken(req.superAdmin);
      const { data } = await axios.post(
        `${MKT_API}/api/admin/venues/${req.params.venueId}/impersonate`,
        {},
        { headers: { Authorization: `Bearer ${adminToken}` }, timeout: 5000 }
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_impersonation', req.params.venueId, {});
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/hooks/useMarketplaceAdmin.js apps/api/src/routes/marketplaceAdmin.js
git commit -m "feat(web): add useMarketplaceAdmin hook and impersonate proxy endpoint"
```

---

## Task 4: MarketplaceTab for TenantDetail

**Files:**
- Create: `apps/web/src/components/SuperAdmin/MarketplaceTab.js`
- Modify: `apps/web/src/components/SuperAdmin/TenantDetail.js:15-24`

- [ ] **Step 1: Create MarketplaceTab component**

Create `apps/web/src/components/SuperAdmin/MarketplaceTab.js`:

The component receives `{ tenant }` prop (the loaded tenant object with `id`, `name`).

**Two states:**

State A — Not enabled:
- "Marketplace not enabled" message
- "Enable Marketplace" button that calls `POST /api/super-admin/marketplace/tenants/:id/enable`
- On success, reloads to show State B

State B — Enabled (venue data loaded from `GET /api/super-admin/marketplace/tenant/:id/venue`):
- Venue status card: name, slug, published badge, venue_id
- Quick stats row: active offers, total redemptions, avg rating
- Recent offers list (from venue detail data) with pause/resume buttons
- Action buttons: "View on Marketplace" (link to consumer app), "Impersonate Vendor" (opens marketplace-vendor in new tab with JWT), "Re-import Menu" button
- "Unlink Marketplace" danger button at bottom

Uses `useMarketplaceAdmin()` hook for API calls.

Icons from lucide-react: Store, ExternalLink, UserCheck, RefreshCw, Unlink, Tag, Star, QrCode.

Styling: follows existing SuperAdmin patterns — `card` divs with gray-50 backgrounds, blue/teal action buttons.

- [ ] **Step 2: Add Marketplace tab to TenantDetail TABS array**

In `apps/web/src/components/SuperAdmin/TenantDetail.js`, add to the TABS array at line 15-24:

```javascript
  { id: 'marketplace', label: 'Marketplace', icon: Store },
```

Add `Store` to the lucide-react import at line 8.

Add the tab content rendering — in the tab content switch/conditional, add:

```javascript
{activeTab === 'marketplace' && <MarketplaceTab tenant={tenant} />}
```

Import MarketplaceTab at the top:
```javascript
import MarketplaceTab from './MarketplaceTab';
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/SuperAdmin/MarketplaceTab.js apps/web/src/components/SuperAdmin/TenantDetail.js
git commit -m "feat(web): add Marketplace tab to SuperAdmin TenantDetail"
```

---

## Task 5: MarketplaceVenues page

**Files:**
- Create: `apps/web/src/components/SuperAdmin/MarketplaceVenues.js`
- Modify: `apps/web/src/components/SuperAdmin/navConfig.js`
- Modify: `apps/web/src/App.js`

- [ ] **Step 1: Create MarketplaceVenues component**

List page showing all marketplace venues. Uses `useMarketplaceAdmin()` hook.

Features:
- Table: Venue Name, City, Type (POS-linked badge / Standalone badge), Status (published/suspended), Rating, Offers count, Redemptions count
- Filter tabs: All | POS-Linked | Standalone | Suspended
- Search input (by name/city)
- Click row navigates to MarketplaceVenueDetail
- "Upgrade to POS" button on standalone venue rows

Calls `getVendors()` from the hook (which calls `/api/super-admin/marketplace/vendors`).

Styling: matches existing SuperAdmin pages (table with hover rows, filter pills, search input).

- [ ] **Step 2: Add nav item**

In `apps/web/src/components/SuperAdmin/navConfig.js`, add to the SUPER_ADMIN_NAV array after the Billing entry:

```javascript
  { path: '/super-admin/marketplace', label: 'Marketplace', icon: Store },
```

Add `Store` to the lucide-react import.

- [ ] **Step 3: Add route in App.js**

In `apps/web/src/App.js`, add after the tenants routes (around line 173):

```javascript
<Route path="/super-admin/marketplace" element={<SuperAdminLayout><MarketplaceVenues /></SuperAdminLayout>} />
<Route path="/super-admin/marketplace/venues/:id" element={<SuperAdminLayout><MarketplaceVenueDetail /></SuperAdminLayout>} />
<Route path="/super-admin/marketplace/upgrade/:venueId" element={<SuperAdminLayout><UpgradeWizard /></SuperAdminLayout>} />
```

Add corresponding lazy imports or direct imports at the top.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/SuperAdmin/MarketplaceVenues.js apps/web/src/components/SuperAdmin/navConfig.js apps/web/src/App.js
git commit -m "feat(web): add SuperAdmin Marketplace Venues list page"
```

---

## Task 6: MarketplaceVenueDetail page

**Files:**
- Create: `apps/web/src/components/SuperAdmin/MarketplaceVenueDetail.js`

- [ ] **Step 1: Create MarketplaceVenueDetail**

Detail page for a single marketplace venue. Uses `useParams()` to get venue ID, `useMarketplaceAdmin()` for API calls.

Sections:
- **Header**: venue name, status badge, type badge (POS-linked/standalone)
- **Profile card**: address, city, phone, email, cuisines, hours (read-only). "Edit via Impersonation" button.
- **Stats row**: 4 cards — total redemptions, revenue, active offers, avg rating
- **Offers list**: title, discount, status, with admin pause/resume toggle
- **Reviews**: read-only list with star ratings
- **Team members**: name, email, role
- **Linked POS tenant**: if linked, show tenant name with link to `/super-admin/tenants/:id`. If standalone, show "Upgrade to POS" button linking to `/super-admin/marketplace/upgrade/:venueId`.
- **Admin actions**: Approve, Suspend, Impersonate, Unlink buttons

Calls: `getVendor(id)` for the full detail.

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/SuperAdmin/MarketplaceVenueDetail.js
git commit -m "feat(web): add SuperAdmin MarketplaceVenueDetail page"
```

---

## Task 7: UpgradeWizard

**Files:**
- Create: `apps/web/src/components/SuperAdmin/UpgradeWizard.js`

- [ ] **Step 1: Create UpgradeWizard**

3-step wizard for upgrading a standalone vendor to POS. Uses `useParams()` for venueId, `useMarketplaceAdmin()` for API calls.

**Step 1 — Review:**
- Loads venue detail from `getVendor(venueId)`
- Shows: venue name, owner email, menu item count, offer count, review count, avg rating
- "Next" button

**Step 2 — POS Tenant Setup:**
- Form fields: Business name (pre-filled from venue), Plan (select: starter/pro/enterprise), Admin email (pre-filled from vendor owner), Timezone (select, default Australia/Melbourne)
- "Next" button

**Step 3 — Confirm & Create:**
- Summary of what will be created
- Checkbox: "Import marketplace menu into POS" (checked by default)
- "Create & Link" button
- Calls `upgradeVendor({ venue_id, plan, timezone, import_menu })`
- On success: shows success card with tenant_id, admin email, temp password, menu import stats
- "Go to Tenant" button links to `/super-admin/tenants/:newTenantId`

Styling: card-based wizard with step indicators (1/2/3 circles at top), following existing SuperAdmin patterns.

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/SuperAdmin/UpgradeWizard.js
git commit -m "feat(web): add UpgradeWizard for standalone vendor to POS upgrade"
```

---

## Task 8: Impersonation mode in marketplace-vendor

**Files:**
- Modify: `apps/marketplace-vendor/src/App.jsx`
- Modify: `apps/marketplace-vendor/src/components/Layout.jsx`

- [ ] **Step 1: Detect admin_token in App.jsx**

In `apps/marketplace-vendor/src/App.jsx`, add at the top of the `App` component (or in a useEffect):

```javascript
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

// Inside App component:
const [searchParams, setSearchParams] = useSearchParams();

useEffect(() => {
  const adminToken = searchParams.get('admin_token');
  if (adminToken) {
    localStorage.setItem('vendor_token', adminToken);
    localStorage.setItem('admin_impersonation', 'true');
    // Clean the URL
    searchParams.delete('admin_token');
    setSearchParams(searchParams, { replace: true });
    window.location.reload();
  }
}, []);
```

- [ ] **Step 2: Show admin banner in Layout.jsx**

In `apps/marketplace-vendor/src/components/Layout.jsx`, read the impersonation flag and show a yellow banner:

```javascript
const isImpersonating = localStorage.getItem('admin_impersonation') === 'true';
```

At the top of the layout, before the main content:
```jsx
{isImpersonating && (
  <div className="bg-yellow-400 px-4 py-2 text-center text-sm font-medium text-yellow-900">
    Admin Mode — All changes are audited.
    <button onClick={() => { localStorage.removeItem('admin_impersonation'); localStorage.removeItem('vendor_token'); window.location.href = '/login'; }}
      className="ml-4 underline">Exit</button>
  </div>
)}
```

- [ ] **Step 3: Commit**

```bash
git add apps/marketplace-vendor/src/App.jsx apps/marketplace-vendor/src/components/Layout.jsx
git commit -m "feat(marketplace-vendor): add admin impersonation mode with banner"
```

---

## Task 9: Final verification

- [ ] **Step 1: Start all servers**

```bash
npm run dev
```

- [ ] **Step 2: Test Flow A — Enable marketplace for POS tenant**

1. Login to SuperAdmin portal at `localhost:3000/super-admin`
2. Navigate to a tenant detail
3. Click "Marketplace" tab
4. Click "Enable Marketplace"
5. Verify venue is created and tab shows venue info

- [ ] **Step 3: Test Flow C — Upgrade standalone vendor**

1. Navigate to SuperAdmin > Marketplace
2. Find a standalone vendor
3. Click "Upgrade to POS"
4. Complete the wizard
5. Verify POS tenant created with menu imported

- [ ] **Step 4: Test impersonation**

1. From a venue detail, click "Impersonate Vendor"
2. Verify marketplace-vendor portal opens with yellow admin banner
3. Make a change, verify audit log records it

- [ ] **Step 5: Commit any fixes**

```bash
git add -A
git commit -m "fix: address issues found during marketplace admin verification"
```
