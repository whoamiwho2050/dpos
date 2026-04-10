/**
 * Marketplace Superadmin Routes
 *
 * All routes require authenticateSuperAdmin middleware.
 * Provides full control over:
 *  - Vendor queue (approve / reject / suspend / ban)
 *  - Vendor profile editing and commission overrides
 *  - Platform-wide offer and listing visibility controls
 *  - Sync health dashboard
 *  - Consumer management (view, disable)
 *  - Redemption audit trail
 *  - Platform analytics
 */

const express = require('express');

module.exports = function marketplaceAdminRoutes(db, { authenticateSuperAdmin }) {
  const router = express.Router();

  // Apply superadmin auth to all routes in this module
  router.use(authenticateSuperAdmin);

  // ── Vendor queue ─────────────────────────────────────────────────────────

  /**
   * GET /api/super-admin/marketplace/vendors
   * List all vendors with optional status filter, search, pagination.
   */
  router.get('/api/super-admin/marketplace/vendors', async (req, res) => {
    const { status, search, vendor_type, limit = 50, offset = 0 } = req.query;
    const conditions = [];
    const params = [];

    if (status) { conditions.push(`v.status = ?`); params.push(status); }
    if (vendor_type) { conditions.push(`v.vendor_type = ?`); params.push(vendor_type); }
    if (search) {
      conditions.push(`(v.business_name LIKE ? OR v.email LIKE ? OR v.suburb LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit), parseInt(offset));

    try {
      const [vendors, total] = await Promise.all([
        dbAll(db,
          `SELECT v.*,
                  sa.username as approved_by_username,
                  COUNT(DISTINCT vl.id) as listing_count,
                  COUNT(DISTINCT vo.id) as offer_count,
                  COUNT(DISTINCT r.id) as redemption_count
           FROM marketplace_vendors v
           LEFT JOIN super_admins sa ON sa.id = v.approved_by
           LEFT JOIN vendor_listings vl ON vl.vendor_id = v.id
           LEFT JOIN vendor_offers vo ON vo.vendor_id = v.id
           LEFT JOIN offer_redemptions r ON r.vendor_id = v.id
           ${where}
           GROUP BY v.id
           ORDER BY
             CASE v.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
             v.created_at DESC
           LIMIT ? OFFSET ?`,
          params
        ),
        dbGet(db,
          `SELECT COUNT(*) as cnt FROM marketplace_vendors v ${where}`,
          params.slice(0, -2)
        ),
      ]);

      // Strip password hashes
      const safeVendors = vendors.map(safeVendor);
      res.json({ vendors: safeVendors, total: total?.cnt || 0 });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * GET /api/super-admin/marketplace/vendors/pending-count
   * Quick badge count for the superadmin nav.
   */
  router.get('/api/super-admin/marketplace/vendors/pending-count', async (req, res) => {
    const row = await dbGet(db,
      `SELECT COUNT(*) as cnt FROM marketplace_vendors WHERE status = 'pending'`, []
    ).catch(() => ({ cnt: 0 }));
    res.json({ count: row?.cnt || 0 });
  });

  /**
   * GET /api/super-admin/marketplace/vendors/:id
   * Full vendor detail with listings, offers, recent redemptions.
   */
  router.get('/api/super-admin/marketplace/vendors/:id', async (req, res) => {
    try {
      const vendor = await dbGet(db, `SELECT * FROM marketplace_vendors WHERE id = ?`, [req.params.id]);
      if (!vendor) return res.status(404).json({ error: 'Vendor not found' });

      const [listings, offers, redemptions, syncLogs] = await Promise.all([
        dbAll(db, `SELECT * FROM vendor_listings WHERE vendor_id = ? ORDER BY sort_order`, [vendor.id]),
        dbAll(db, `SELECT * FROM vendor_offers WHERE vendor_id = ? ORDER BY created_at DESC`, [vendor.id]),
        dbAll(db,
          `SELECT r.*, o.title as offer_title FROM offer_redemptions r
           JOIN vendor_offers o ON o.id = r.offer_id
           WHERE r.vendor_id = ? ORDER BY r.created_at DESC LIMIT 20`,
          [vendor.id]
        ),
        dbAll(db, `SELECT * FROM marketplace_sync_log WHERE vendor_id = ? ORDER BY synced_at DESC LIMIT 10`, [vendor.id]),
      ]);

      res.json({
        vendor: safeVendor(vendor),
        listings,
        offers,
        recent_redemptions: redemptions,
        sync_logs: syncLogs,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Vendor approval actions ──────────────────────────────────────────────

  /**
   * POST /api/super-admin/marketplace/vendors/:id/approve
   */
  router.post('/api/super-admin/marketplace/vendors/:id/approve', async (req, res) => {
    const { notes } = req.body;
    try {
      const vendor = await dbGet(db, `SELECT * FROM marketplace_vendors WHERE id = ?`, [req.params.id]);
      if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
      if (vendor.status === 'active') return res.status(400).json({ error: 'Vendor is already active' });

      await dbRun(db,
        `UPDATE marketplace_vendors SET
          status = 'active',
          approved_by = ?,
          approved_at = CURRENT_TIMESTAMP,
          approval_notes = ?,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [req.superAdmin.id, notes || null, req.params.id]
      );

      await auditLog(db, req.superAdmin.id, 'marketplace_vendor_approved', req.params.id, { notes });
      res.json({ message: 'Vendor approved and now live on marketplace', vendor_id: parseInt(req.params.id) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/super-admin/marketplace/vendors/:id/reject
   */
  router.post('/api/super-admin/marketplace/vendors/:id/reject', async (req, res) => {
    const { notes } = req.body;
    if (!notes) return res.status(400).json({ error: 'Rejection notes are required' });

    try {
      await dbRun(db,
        `UPDATE marketplace_vendors SET
          status = 'rejected',
          approved_by = ?,
          approved_at = CURRENT_TIMESTAMP,
          approval_notes = ?,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [req.superAdmin.id, notes, req.params.id]
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_vendor_rejected', req.params.id, { notes });
      res.json({ message: 'Vendor application rejected' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/super-admin/marketplace/vendors/:id/suspend
   */
  router.post('/api/super-admin/marketplace/vendors/:id/suspend', async (req, res) => {
    const { notes } = req.body;
    try {
      await dbRun(db,
        `UPDATE marketplace_vendors SET status = 'suspended', approval_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [notes || null, req.params.id]
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_vendor_suspended', req.params.id, { notes });
      res.json({ message: 'Vendor suspended' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/super-admin/marketplace/vendors/:id/reinstate
   */
  router.post('/api/super-admin/marketplace/vendors/:id/reinstate', async (req, res) => {
    try {
      await dbRun(db,
        `UPDATE marketplace_vendors SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [req.params.id]
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_vendor_reinstated', req.params.id, {});
      res.json({ message: 'Vendor reinstated' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Vendor profile & commission ──────────────────────────────────────────

  /**
   * PUT /api/super-admin/marketplace/vendors/:id
   * Edit any vendor field (name, plan, commission, etc.)
   */
  router.put('/api/super-admin/marketplace/vendors/:id', async (req, res) => {
    const allowed = ['business_name', 'description', 'cuisine_tags', 'address', 'suburb',
      'city', 'lat', 'lng', 'phone', 'website', 'logo_url', 'cover_image_url', 'plan'];

    const fields = [];
    const vals = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        const v = key === 'cuisine_tags' && Array.isArray(req.body[key])
          ? JSON.stringify(req.body[key]) : req.body[key];
        fields.push(`${key} = ?`);
        vals.push(v);
      }
    }
    if (!fields.length) return res.status(400).json({ error: 'No editable fields provided' });
    fields.push('updated_at = CURRENT_TIMESTAMP');
    vals.push(req.params.id);

    try {
      await dbRun(db, `UPDATE marketplace_vendors SET ${fields.join(', ')} WHERE id = ?`, vals);
      const vendor = await dbGet(db, `SELECT * FROM marketplace_vendors WHERE id = ?`, [req.params.id]);
      await auditLog(db, req.superAdmin.id, 'marketplace_vendor_edited', req.params.id, { fields: Object.keys(req.body) });
      res.json({ vendor: safeVendor(vendor) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * PUT /api/super-admin/marketplace/vendors/:id/commission
   * Override commission rate for a specific vendor.
   */
  router.put('/api/super-admin/marketplace/vendors/:id/commission', async (req, res) => {
    const { commission_rate } = req.body;
    if (commission_rate == null || isNaN(commission_rate) || commission_rate < 0 || commission_rate > 1) {
      return res.status(400).json({ error: 'commission_rate must be a decimal between 0 and 1 (e.g. 0.10 = 10%)' });
    }
    try {
      await dbRun(db,
        `UPDATE marketplace_vendors SET commission_rate = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [commission_rate, req.params.id]
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_commission_override', req.params.id, { commission_rate });
      res.json({ message: `Commission set to ${(commission_rate * 100).toFixed(1)}%` });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Offer & listing visibility controls ─────────────────────────────────

  /**
   * POST /api/super-admin/marketplace/offers/:offerId/pause
   * Force-pause an offer platform-wide (e.g. misleading/fraudulent deal).
   */
  router.post('/api/super-admin/marketplace/offers/:offerId/pause', async (req, res) => {
    const { reason } = req.body;
    try {
      await dbRun(db,
        `UPDATE vendor_offers SET status = 'paused', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [req.params.offerId]
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_offer_paused', req.params.offerId, { reason });
      res.json({ message: 'Offer paused' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/super-admin/marketplace/listings/:listingId/hide
   * Hide a listing from the public marketplace.
   */
  router.post('/api/super-admin/marketplace/listings/:listingId/hide', async (req, res) => {
    const { reason } = req.body;
    try {
      await dbRun(db,
        `UPDATE vendor_listings SET is_available = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [req.params.listingId]
      );
      await auditLog(db, req.superAdmin.id, 'marketplace_listing_hidden', req.params.listingId, { reason });
      res.json({ message: 'Listing hidden' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Consumer management ──────────────────────────────────────────────────

  router.get('/api/super-admin/marketplace/consumers', async (req, res) => {
    const { search, limit = 50, offset = 0 } = req.query;
    const conditions = [];
    const params = [];

    if (search) {
      conditions.push(`(email LIKE ? OR phone LIKE ? OR first_name LIKE ? OR last_name LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit), parseInt(offset));

    try {
      const [consumers, total] = await Promise.all([
        dbAll(db,
          `SELECT id, email, phone, first_name, last_name, wallet_balance_cents, total_points, is_active, created_at
           FROM consumer_users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          params
        ),
        dbGet(db, `SELECT COUNT(*) as cnt FROM consumer_users ${where}`, params.slice(0, -2)),
      ]);
      res.json({ consumers, total: total?.cnt || 0 });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/api/super-admin/marketplace/consumers/:id/disable', async (req, res) => {
    try {
      await dbRun(db, `UPDATE consumer_users SET is_active = 0 WHERE id = ?`, [req.params.id]);
      await auditLog(db, req.superAdmin.id, 'marketplace_consumer_disabled', req.params.id, {});
      res.json({ message: 'Consumer account disabled' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Redemption audit trail ───────────────────────────────────────────────

  router.get('/api/super-admin/marketplace/redemptions', async (req, res) => {
    const { vendor_id, status, from, to, limit = 50, offset = 0 } = req.query;
    const conditions = [];
    const params = [];

    if (vendor_id) { conditions.push(`r.vendor_id = ?`); params.push(vendor_id); }
    if (status) { conditions.push(`r.status = ?`); params.push(status); }
    if (from) { conditions.push(`r.created_at >= ?`); params.push(from); }
    if (to) { conditions.push(`r.created_at <= ?`); params.push(to); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit), parseInt(offset));

    try {
      const rows = await dbAll(db,
        `SELECT r.*, o.title as offer_title, v.business_name as vendor_name,
                c.email as consumer_email
         FROM offer_redemptions r
         JOIN vendor_offers o ON o.id = r.offer_id
         JOIN marketplace_vendors v ON v.id = r.vendor_id
         JOIN consumer_users c ON c.id = r.consumer_id
         ${where}
         ORDER BY r.created_at DESC
         LIMIT ? OFFSET ?`,
        params
      );
      res.json({ redemptions: rows });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Sync health dashboard ────────────────────────────────────────────────

  router.get('/api/super-admin/marketplace/sync-health', async (req, res) => {
    try {
      const [posVendors, recentSyncs, failedSyncs] = await Promise.all([
        dbAll(db,
          `SELECT v.id, v.business_name, v.tenant_id, v.status,
                  s.synced_at as last_sync, s.sync_type, s.records_synced, s.errors
           FROM marketplace_vendors v
           LEFT JOIN marketplace_sync_log s ON s.id = (
             SELECT id FROM marketplace_sync_log WHERE vendor_id = v.id ORDER BY synced_at DESC LIMIT 1
           )
           WHERE v.vendor_type = 'pos_tenant'
           ORDER BY v.business_name`,
          []
        ),
        dbAll(db,
          `SELECT * FROM marketplace_sync_log ORDER BY synced_at DESC LIMIT 20`, []
        ),
        dbAll(db,
          `SELECT * FROM marketplace_sync_log WHERE errors IS NOT NULL ORDER BY synced_at DESC LIMIT 10`, []
        ),
      ]);
      res.json({ pos_vendors: posVendors, recent_syncs: recentSyncs, failed_syncs: failedSyncs });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Platform analytics ───────────────────────────────────────────────────

  router.get('/api/super-admin/marketplace/analytics', async (req, res) => {
    try {
      const [
        vendorStats,
        topVendors,
        recentSignups,
        redemptionTrend,
      ] = await Promise.all([
        dbGet(db,
          `SELECT
            COUNT(*) as total_vendors,
            SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active,
            SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) as suspended,
            SUM(CASE WHEN vendor_type = 'pos_tenant' THEN 1 ELSE 0 END) as pos_linked
           FROM marketplace_vendors`,
          []
        ),
        dbAll(db,
          `SELECT v.id, v.business_name, v.slug, COUNT(r.id) as redemptions
           FROM marketplace_vendors v
           LEFT JOIN offer_redemptions r ON r.vendor_id = v.id AND r.status = 'used'
           WHERE v.status = 'active'
           GROUP BY v.id ORDER BY redemptions DESC LIMIT 10`,
          []
        ),
        dbAll(db,
          `SELECT id, business_name, email, vendor_type, status, created_at
           FROM marketplace_vendors ORDER BY created_at DESC LIMIT 10`,
          []
        ),
        dbAll(db,
          `SELECT DATE(created_at) as date, COUNT(*) as count
           FROM offer_redemptions
           WHERE created_at >= DATE('now', '-30 days')
           GROUP BY DATE(created_at) ORDER BY date`,
          []
        ),
      ]);

      res.json({
        vendor_stats: vendorStats,
        top_vendors: topVendors,
        recent_signups: recentSignups.map(safeVendor),
        redemption_trend: redemptionTrend,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Marketplace <-> POS bridge ──────────────────────────────────────────

  const axios = require('axios');
  const { services } = require('@tkawa/config');
  const SYNC_KEY = process.env.SYNC_API_KEY || 'dev-sync-key';
  const MKT_API = services.marketplaceApi.origin;

  // Helper: get marketplace admin token for superadmin
  async function getMarketplaceAdminToken(superAdmin) {
    const { data } = await axios.post(`${MKT_API}/api/sync/admin-token`, {
      superadmin_id: superAdmin.id,
      email: superAdmin.username || `superadmin-${superAdmin.id}@tkawa.internal`,
    }, { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 3000 });
    return data.token;
  }

  router.get('/api/super-admin/marketplace/tenant/:tenantId/venue', async (req, res) => {
    try {
      const adminToken = await getMarketplaceAdminToken(req.superAdmin);
      const { data } = await axios.get(`${MKT_API}/api/admin/venues`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        timeout: 5000,
      });
      const venue = (data.venues || []).find(v => v.tkawa_tenant_id === parseInt(req.params.tenantId));
      if (!venue) return res.json({ linked: false });
      const { data: detail } = await axios.get(`${MKT_API}/api/admin/venues/${venue.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        timeout: 5000,
      });
      res.json({ linked: true, ...detail });
    } catch (err) {
      res.json({ linked: false, error: err.message });
    }
  });

  router.post('/api/super-admin/marketplace/tenants/:tenantId/enable', async (req, res) => {
    const tenantId = parseInt(req.params.tenantId);
    try {
      const tenant = await dbGet(db, 'SELECT id, name, address, city FROM tenants WHERE id = ?', [tenantId]);
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
      const { data } = await axios.post(`${MKT_API}/api/sync/provision-venue`, {
        tkawa_tenant_id: tenantId, name: tenant.name, address: tenant.address || '', city: tenant.city || '',
      }, { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 5000 });
      await auditLog(db, req.superAdmin.id, 'marketplace_enabled_for_tenant', tenantId, {
        venue_id: data.venue_id, already_existed: data.already_existed,
      });
      res.json({ venue_id: data.venue_id, already_existed: data.already_existed });
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });

  router.post('/api/super-admin/marketplace/tenants/:tenantId/import-menu', async (req, res) => {
    const tenantId = parseInt(req.params.tenantId);
    try {
      const { data: menuData } = await axios.post(`${MKT_API}/api/sync/export-menu`, {
        tkawa_tenant_id: tenantId,
      }, { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 10000 });

      let categoriesCreated = 0, itemsCreated = 0, itemsSkipped = 0;
      const categoryMap = {};

      for (const cat of (menuData.categories || [])) {
        const existing = await dbGet(db, 'SELECT id FROM categories WHERE tenant_id = ? AND name = ?', [tenantId, cat.name]);
        if (existing) {
          categoryMap[cat.name] = existing.id;
        } else {
          const result = await dbRun(db, 'INSERT INTO categories (tenant_id, name, sort_order) VALUES (?, ?, ?)',
            [tenantId, cat.name, cat.sort_order || 0]);
          categoryMap[cat.name] = result.lastID;
          categoriesCreated++;
        }
      }

      for (const item of (menuData.items || [])) {
        const catId = item.category_name ? (categoryMap[item.category_name] || null) : null;
        const existing = await dbGet(db, 'SELECT id FROM menu_items WHERE tenant_id = ? AND name = ?', [tenantId, item.name]);
        if (existing) { itemsSkipped++; continue; }
        await dbRun(db,
          `INSERT INTO menu_items (tenant_id, name, description, price, category_id, image_url, is_active, tags)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [tenantId, item.name, item.description || '', (item.price_cents || 0) / 100,
           catId, item.image_url || null, item.is_available ? 1 : 0, JSON.stringify(item.dietary_tags || [])]);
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

  router.post('/api/super-admin/marketplace/upgrade-vendor', async (req, res) => {
    const { venue_id, plan, timezone, import_menu } = req.body;
    if (!venue_id) return res.status(400).json({ error: 'venue_id is required' });
    try {
      const adminToken = await getMarketplaceAdminToken(req.superAdmin);
      const { data: venueData } = await axios.get(`${MKT_API}/api/admin/venues/${venue_id}`, {
        headers: { Authorization: `Bearer ${adminToken}` }, timeout: 5000,
      });
      const venue = venueData.venue;
      if (!venue) return res.status(404).json({ error: 'Venue not found in marketplace' });
      if (venue.tkawa_tenant_id) return res.status(400).json({ error: 'Venue already linked to a POS tenant' });

      const owner = (venueData.team || []).find(m => m.role === 'owner');
      const email = owner?.email || `venue-${venue_id}@tkawa.internal`;

      const tenantResult = await dbRun(db,
        `INSERT INTO tenants (name, address, city, state, postcode, plan, timezone, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)`,
        [venue.name, venue.address || '', venue.city || '', venue.state || '', venue.postcode || '',
         plan || 'starter', timezone || 'Australia/Melbourne']);
      const tenantId = tenantResult.lastID;

      const bcrypt = require('bcryptjs');
      const tempPassword = Math.random().toString(36).slice(2, 10);
      const hash = await bcrypt.hash(tempPassword, 10);
      await dbRun(db,
        `INSERT INTO users (tenant_id, username, email, password_hash, role, is_active, created_at)
         VALUES (?, ?, ?, ?, 'admin', 1, CURRENT_TIMESTAMP)`,
        [tenantId, email, email, hash]);

      await axios.put(`${MKT_API}/api/admin/venues/${venue_id}/link-tenant`,
        { tkawa_tenant_id: tenantId },
        { headers: { Authorization: `Bearer ${adminToken}` }, timeout: 5000 });

      let menuResult = null;
      if (import_menu !== false) {
        try {
          const { data: menuData } = await axios.post(`${MKT_API}/api/sync/export-menu`,
            { tkawa_tenant_id: tenantId },
            { headers: { 'X-Sync-Api-Key': SYNC_KEY }, timeout: 10000 });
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
               catId, item.image_url || null, item.is_available ? 1 : 0, JSON.stringify(item.dietary_tags || [])]);
            itemsCreated++;
          }
          menuResult = { categories_created: categoriesCreated, items_created: itemsCreated };
        } catch { /* menu import is best-effort */ }
      }

      await auditLog(db, req.superAdmin.id, 'vendor_upgraded_to_pos', venue_id, {
        tenant_id: tenantId, plan, email, menu_imported: !!menuResult,
      });
      res.json({ tenant_id: tenantId, admin_email: email, temp_password: tempPassword, menu_import: menuResult });
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });

  router.post('/api/super-admin/marketplace/venues/:venueId/impersonate', async (req, res) => {
    try {
      const adminToken = await getMarketplaceAdminToken(req.superAdmin);
      const { data } = await axios.post(`${MKT_API}/api/admin/venues/${req.params.venueId}/impersonate`, {},
        { headers: { Authorization: `Bearer ${adminToken}` }, timeout: 5000 });
      await auditLog(db, req.superAdmin.id, 'marketplace_impersonation', req.params.venueId, {});
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err.response?.data?.error || err.message });
    }
  });

  return router;
};

// ── SQLite promise helpers ────────────────────────────────────────────────────

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function safeVendor(v) {
  if (!v) return null;
  const { password_hash, ...safe } = v;
  return safe;
}

function auditLog(db, adminId, action, targetId, meta = {}) {
  return new Promise((resolve) => {
    db.run(
      `INSERT INTO super_admin_audit_logs (admin_user_id, action, target_id, metadata, created_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [adminId, action, String(targetId), JSON.stringify(meta)],
      () => resolve() // non-fatal
    );
  });
}
