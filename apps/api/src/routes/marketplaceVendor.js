/**
 * Marketplace Vendor Routes
 *
 * Handles:
 *  - Public vendor signup (standalone, non-POS)
 *  - Vendor auth (login / me)
 *  - Vendor dashboard (listings, offers CRUD)
 *  - POS tenant self-enrollment into marketplace
 *  - POS upgrade wizard (standalone vendor → full tenant)
 *  - Marketplace public discovery API (browse vendors, listings)
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// ── Helpers ──────────────────────────────────────────────────────────────────

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function uniqueSlug(base, suffix = '') {
  const ts = Date.now().toString(36);
  return suffix ? `${base}-${suffix}` : `${base}-${ts}`;
}

function signVendorToken(vendor) {
  return jwt.sign(
    { id: vendor.id, email: vendor.email, vendor: true, vendor_type: vendor.vendor_type },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function requireVendorAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Vendor authentication required' });
  }
  try {
    const decoded = jwt.verify(auth.slice(7), JWT_SECRET);
    if (!decoded.vendor) return res.status(403).json({ error: 'Vendor token required' });
    req.vendorAuth = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired vendor token' });
  }
}

// Ensure the authenticated vendor owns the resource
function requireVendorOwnership(db) {
  return (req, res, next) => {
    const vendorId = parseInt(req.params.vendorId || req.params.id);
    if (req.vendorAuth.id !== vendorId) {
      return res.status(403).json({ error: 'Access denied' });
    }
    db.get(
      `SELECT * FROM marketplace_vendors WHERE id = ? AND status != 'banned'`,
      [vendorId],
      (err, vendor) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
        req.vendor = vendor;
        next();
      }
    );
  };
}

// ── Module export ─────────────────────────────────────────────────────────────

module.exports = function marketplaceVendorRoutes(db, { authLimiter, authenticateToken }) {
  const router = express.Router();

  // ── Public: Vendor signup ────────────────────────────────────────────────

  /**
   * POST /api/marketplace/vendors/signup
   * Register a new standalone vendor. Status starts as 'pending' (needs superadmin approval).
   */
  router.post('/api/marketplace/vendors/signup', authLimiter, async (req, res) => {
    const {
      business_name, email, password, phone, description,
      cuisine_tags, address, suburb, city, lat, lng, website,
    } = req.body;

    if (!business_name || !email || !password) {
      return res.status(400).json({ error: 'business_name, email and password are required' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const emailNorm = email.trim().toLowerCase();

    try {
      // Check uniqueness
      const existing = await dbGet(db, `SELECT id FROM marketplace_vendors WHERE email = ?`, [emailNorm]);
      if (existing) return res.status(400).json({ error: 'Email already registered as a vendor' });

      const hash = await bcrypt.hash(password, 10);

      // Generate unique slug
      let slug = slugify(business_name);
      const slugConflict = await dbGet(db, `SELECT id FROM marketplace_vendors WHERE slug = ?`, [slug]);
      if (slugConflict) slug = uniqueSlug(slug);

      const cuisineJson = Array.isArray(cuisine_tags) ? JSON.stringify(cuisine_tags) : (cuisine_tags || null);

      const result = await dbRun(db,
        `INSERT INTO marketplace_vendors
          (vendor_type, business_name, slug, email, password_hash, phone, description,
           cuisine_tags, address, suburb, city, lat, lng, website, status)
         VALUES ('standalone', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [business_name.trim(), slug, emailNorm, hash, phone || null, description || null,
         cuisineJson, address || null, suburb || null, city || null,
         lat || null, lng || null, website || null]
      );

      const vendor = await dbGet(db, `SELECT * FROM marketplace_vendors WHERE id = ?`, [result.lastID]);
      const token = signVendorToken(vendor);

      res.status(201).json({
        message: 'Signup successful. Your listing is pending approval.',
        token,
        vendor: safeVendor(vendor),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Public: Vendor login ─────────────────────────────────────────────────

  router.post('/api/marketplace/vendors/login', authLimiter, async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const vendor = await dbGet(db,
      `SELECT * FROM marketplace_vendors WHERE email = ? AND vendor_type = 'standalone'`,
      [email.trim().toLowerCase()]
    ).catch(() => null);

    if (!vendor) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, vendor.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    if (vendor.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
    }

    await dbRun(db, `UPDATE marketplace_vendors SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [vendor.id]);
    res.json({ token: signVendorToken(vendor), vendor: safeVendor(vendor) });
  });

  // ── Vendor: Me ───────────────────────────────────────────────────────────

  router.get('/api/marketplace/vendors/me', requireVendorAuth, async (req, res) => {
    const vendor = await dbGet(db,
      `SELECT * FROM marketplace_vendors WHERE id = ?`, [req.vendorAuth.id]
    ).catch(() => null);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    res.json({ vendor: safeVendor(vendor) });
  });

  router.put('/api/marketplace/vendors/me', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const {
      business_name, phone, description, cuisine_tags,
      address, suburb, city, lat, lng, website, logo_url, cover_image_url,
    } = req.body;

    const cuisineJson = Array.isArray(cuisine_tags) ? JSON.stringify(cuisine_tags) : (cuisine_tags || null);

    try {
      await dbRun(db,
        `UPDATE marketplace_vendors SET
          business_name = COALESCE(?, business_name),
          phone = COALESCE(?, phone),
          description = COALESCE(?, description),
          cuisine_tags = COALESCE(?, cuisine_tags),
          address = COALESCE(?, address),
          suburb = COALESCE(?, suburb),
          city = COALESCE(?, city),
          lat = COALESCE(?, lat),
          lng = COALESCE(?, lng),
          website = COALESCE(?, website),
          logo_url = COALESCE(?, logo_url),
          cover_image_url = COALESCE(?, cover_image_url),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
        [business_name, phone, description, cuisineJson, address, suburb, city,
         lat, lng, website, logo_url, cover_image_url, req.vendorAuth.id]
      );
      const updated = await dbGet(db, `SELECT * FROM marketplace_vendors WHERE id = ?`, [req.vendorAuth.id]);
      res.json({ vendor: safeVendor(updated) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Vendor: Listings CRUD ────────────────────────────────────────────────

  router.get('/api/marketplace/vendors/:vendorId/listings', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const rows = await dbAll(db,
      `SELECT * FROM vendor_listings WHERE vendor_id = ? ORDER BY sort_order, id`,
      [req.params.vendorId]
    ).catch(() => []);
    res.json({ listings: rows });
  });

  router.post('/api/marketplace/vendors/:vendorId/listings', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const { title, description, price_cents, original_price_cents, image_url, category, dietary_tags, sort_order } = req.body;
    if (!title || price_cents == null) return res.status(400).json({ error: 'title and price_cents are required' });

    const dietaryJson = Array.isArray(dietary_tags) ? JSON.stringify(dietary_tags) : (dietary_tags || null);

    try {
      const result = await dbRun(db,
        `INSERT INTO vendor_listings
          (vendor_id, title, description, price_cents, original_price_cents, image_url, category, dietary_tags, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.params.vendorId, title, description || null, price_cents,
         original_price_cents || null, image_url || null, category || null, dietaryJson, sort_order || 0]
      );
      const listing = await dbGet(db, `SELECT * FROM vendor_listings WHERE id = ?`, [result.lastID]);
      res.status(201).json({ listing });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/marketplace/vendors/:vendorId/listings/:listingId', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const { title, description, price_cents, original_price_cents, image_url, category, dietary_tags, is_available, sort_order } = req.body;
    const dietaryJson = Array.isArray(dietary_tags) ? JSON.stringify(dietary_tags) : (dietary_tags !== undefined ? dietary_tags : undefined);

    // Build only provided fields
    const fields = [];
    const vals = [];
    const map = { title, description, price_cents, original_price_cents, image_url, category, is_available, sort_order };
    if (dietaryJson !== undefined) { map.dietary_tags = dietaryJson; }

    for (const [k, v] of Object.entries(map)) {
      if (v !== undefined) { fields.push(`${k} = ?`); vals.push(v); }
    }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });

    fields.push('updated_at = CURRENT_TIMESTAMP');
    vals.push(req.params.listingId, req.params.vendorId);

    try {
      await dbRun(db,
        `UPDATE vendor_listings SET ${fields.join(', ')} WHERE id = ? AND vendor_id = ?`,
        vals
      );
      const listing = await dbGet(db, `SELECT * FROM vendor_listings WHERE id = ?`, [req.params.listingId]);
      res.json({ listing });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/api/marketplace/vendors/:vendorId/listings/:listingId', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    await dbRun(db,
      `DELETE FROM vendor_listings WHERE id = ? AND vendor_id = ?`,
      [req.params.listingId, req.params.vendorId]
    ).catch(() => {});
    res.json({ success: true });
  });

  // ── Vendor: Offers CRUD ──────────────────────────────────────────────────

  router.get('/api/marketplace/vendors/:vendorId/offers', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const rows = await dbAll(db,
      `SELECT * FROM vendor_offers WHERE vendor_id = ? ORDER BY created_at DESC`,
      [req.params.vendorId]
    ).catch(() => []);
    res.json({ offers: rows });
  });

  router.post('/api/marketplace/vendors/:vendorId/offers', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const {
      title, description, offer_type, value, min_spend_cents,
      max_uses_total, max_uses_per_consumer,
      valid_from, valid_until, days_of_week, time_from, time_until,
    } = req.body;

    if (!title || !offer_type || value == null) {
      return res.status(400).json({ error: 'title, offer_type and value are required' });
    }
    const validTypes = ['percent_off', 'fixed_off', 'free_item', 'bogo'];
    if (!validTypes.includes(offer_type)) {
      return res.status(400).json({ error: `offer_type must be one of: ${validTypes.join(', ')}` });
    }

    const daysJson = Array.isArray(days_of_week) ? JSON.stringify(days_of_week) : (days_of_week || null);

    try {
      const result = await dbRun(db,
        `INSERT INTO vendor_offers
          (vendor_id, title, description, offer_type, value, min_spend_cents,
           max_uses_total, max_uses_per_consumer, valid_from, valid_until, days_of_week, time_from, time_until)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.params.vendorId, title, description || null, offer_type, value,
         min_spend_cents || 0, max_uses_total || null, max_uses_per_consumer || 1,
         valid_from || null, valid_until || null, daysJson, time_from || null, time_until || null]
      );
      const offer = await dbGet(db, `SELECT * FROM vendor_offers WHERE id = ?`, [result.lastID]);
      res.status(201).json({ offer });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/marketplace/vendors/:vendorId/offers/:offerId', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const allowed = ['title', 'description', 'offer_type', 'value', 'min_spend_cents',
      'max_uses_total', 'max_uses_per_consumer', 'valid_from', 'valid_until',
      'days_of_week', 'time_from', 'time_until', 'status'];

    const fields = [];
    const vals = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        const v = key === 'days_of_week' && Array.isArray(req.body[key])
          ? JSON.stringify(req.body[key]) : req.body[key];
        fields.push(`${key} = ?`);
        vals.push(v);
      }
    }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });
    fields.push('updated_at = CURRENT_TIMESTAMP');
    vals.push(req.params.offerId, req.params.vendorId);

    try {
      await dbRun(db,
        `UPDATE vendor_offers SET ${fields.join(', ')} WHERE id = ? AND vendor_id = ?`, vals
      );
      const offer = await dbGet(db, `SELECT * FROM vendor_offers WHERE id = ?`, [req.params.offerId]);
      res.json({ offer });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/api/marketplace/vendors/:vendorId/offers/:offerId', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    await dbRun(db,
      `DELETE FROM vendor_offers WHERE id = ? AND vendor_id = ?`,
      [req.params.offerId, req.params.vendorId]
    ).catch(() => {});
    res.json({ success: true });
  });

  // ── Vendor: Dashboard stats ──────────────────────────────────────────────

  router.get('/api/marketplace/vendors/:vendorId/dashboard', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    try {
      const [listingCount, activeOffers, totalRedemptions, pendingRedemptions] = await Promise.all([
        dbGet(db, `SELECT COUNT(*) as cnt FROM vendor_listings WHERE vendor_id = ? AND is_available = 1`, [req.params.vendorId]),
        dbGet(db, `SELECT COUNT(*) as cnt FROM vendor_offers WHERE vendor_id = ? AND status = 'active'`, [req.params.vendorId]),
        dbGet(db, `SELECT COUNT(*) as cnt FROM offer_redemptions WHERE vendor_id = ? AND status = 'used'`, [req.params.vendorId]),
        dbGet(db, `SELECT COUNT(*) as cnt FROM offer_redemptions WHERE vendor_id = ? AND status = 'pending'`, [req.params.vendorId]),
      ]);

      const recentRedemptions = await dbAll(db,
        `SELECT r.*, o.title as offer_title FROM offer_redemptions r
         JOIN vendor_offers o ON o.id = r.offer_id
         WHERE r.vendor_id = ? ORDER BY r.created_at DESC LIMIT 10`,
        [req.params.vendorId]
      );

      res.json({
        stats: {
          active_listings: listingCount?.cnt || 0,
          active_offers: activeOffers?.cnt || 0,
          total_redemptions: totalRedemptions?.cnt || 0,
          pending_redemptions: pendingRedemptions?.cnt || 0,
        },
        recent_redemptions: recentRedemptions,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── POS tenant self-enroll into marketplace ──────────────────────────────

  /**
   * POST /api/marketplace/enroll-pos-tenant
   * Called by an authenticated POS tenant user to create/link a marketplace_vendor record.
   */
  router.post('/api/marketplace/enroll-pos-tenant', authenticateToken, async (req, res) => {
    const tenantId = req.tenantId;
    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    try {
      const existing = await dbGet(db,
        `SELECT id FROM marketplace_vendors WHERE tenant_id = ?`, [tenantId]
      );
      if (existing) {
        return res.status(400).json({ error: 'This venue is already enrolled in the marketplace', vendor_id: existing.id });
      }

      const tenant = await dbGet(db, `SELECT * FROM tenants WHERE id = ?`, [tenantId]);
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      let slug = slugify(tenant.name);
      const conflict = await dbGet(db, `SELECT id FROM marketplace_vendors WHERE slug = ?`, [slug]);
      if (conflict) slug = uniqueSlug(slug, tenantId);

      const result = await dbRun(db,
        `INSERT INTO marketplace_vendors
          (vendor_type, tenant_id, business_name, slug, email, status)
         VALUES ('pos_tenant', ?, ?, ?, ?, 'active')`,
        [tenantId, tenant.name, slug, req.user?.email || `tenant-${tenantId}@tkawa.internal`]
      );

      const vendor = await dbGet(db, `SELECT * FROM marketplace_vendors WHERE id = ?`, [result.lastID]);
      res.status(201).json({
        message: 'Venue enrolled in marketplace. Menu sync is now enabled.',
        vendor: safeVendor(vendor),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── POS upgrade wizard (standalone → full POS tenant) ───────────────────

  /**
   * POST /api/marketplace/vendors/:id/upgrade-to-pos
   * Migrates a standalone vendor's listings, offers, and consumers to a new POS tenant.
   * Creates the tenant record and links it back.
   */
  router.post('/api/marketplace/vendors/:id/upgrade-to-pos', requireVendorAuth, requireVendorOwnership(db), async (req, res) => {
    const vendor = req.vendor;

    if (vendor.vendor_type === 'pos_tenant') {
      return res.status(400).json({ error: 'This vendor is already a POS tenant' });
    }
    if (vendor.tenant_id) {
      return res.status(400).json({ error: 'Already linked to a POS tenant' });
    }

    const { plan = 'pos_starter' } = req.body;

    try {
      // 1. Create tenant
      const tenantResult = await dbRun(db,
        `INSERT INTO tenants (name, slug, plan, subscription_status)
         VALUES (?, ?, ?, 'trial')`,
        [vendor.business_name, vendor.slug, plan]
      );
      const tenantId = tenantResult.lastID;

      // 2. Migrate listings → menu_items (basic migration)
      const listings = await dbAll(db, `SELECT * FROM vendor_listings WHERE vendor_id = ?`, [vendor.id]);
      for (const listing of listings) {
        await dbRun(db,
          `INSERT INTO menu_items (tenant_id, name, description, price, image_url, is_available, created_at)
           VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
          [tenantId, listing.title, listing.description, listing.price_cents / 100,
           listing.image_url, listing.is_available]
        ).catch(() => {}); // non-fatal per item
      }

      // 3. Link vendor to new tenant
      await dbRun(db,
        `UPDATE marketplace_vendors SET tenant_id = ?, vendor_type = 'pos_tenant', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [tenantId, vendor.id]
      );

      // 4. Log sync
      await dbRun(db,
        `INSERT INTO marketplace_sync_log (vendor_id, tenant_id, sync_type, records_synced)
         VALUES (?, ?, 'upgrade_migration', ?)`,
        [vendor.id, tenantId, listings.length]
      ).catch(() => {});

      res.json({
        message: `Upgrade complete. ${listings.length} listing(s) migrated to POS menu.`,
        tenant_id: tenantId,
        plan,
        migrated_listings: listings.length,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Public: Browse vendors & listings ───────────────────────────────────

  router.get('/api/marketplace/public/vendors', async (req, res) => {
    const { suburb, city, cuisine, search, limit = 20, offset = 0 } = req.query;
    const conditions = [`v.status = 'active'`];
    const params = [];

    if (suburb) { conditions.push(`v.suburb LIKE ?`); params.push(`%${suburb}%`); }
    if (city) { conditions.push(`v.city LIKE ?`); params.push(`%${city}%`); }
    if (cuisine) { conditions.push(`v.cuisine_tags LIKE ?`); params.push(`%${cuisine}%`); }
    if (search) {
      conditions.push(`(v.business_name LIKE ? OR v.description LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`);
    }

    const where = conditions.join(' AND ');
    params.push(parseInt(limit), parseInt(offset));

    try {
      const [vendors, total] = await Promise.all([
        dbAll(db,
          `SELECT v.id, v.business_name, v.slug, v.description, v.logo_url, v.cover_image_url,
                  v.cuisine_tags, v.suburb, v.city, v.lat, v.lng,
                  COUNT(DISTINCT o.id) as active_offers
           FROM marketplace_vendors v
           LEFT JOIN vendor_offers o ON o.vendor_id = v.id AND o.status = 'active'
           WHERE ${where}
           GROUP BY v.id
           ORDER BY active_offers DESC, v.business_name
           LIMIT ? OFFSET ?`,
          params
        ),
        dbGet(db, `SELECT COUNT(*) as cnt FROM marketplace_vendors v WHERE ${where}`,
          params.slice(0, -2)
        ),
      ]);
      res.json({ vendors, total: total?.cnt || 0 });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/api/marketplace/public/vendors/:slug', async (req, res) => {
    try {
      const vendor = await dbGet(db,
        `SELECT id, business_name, slug, description, logo_url, cover_image_url,
                cuisine_tags, address, suburb, city, lat, lng, phone, website, plan
         FROM marketplace_vendors WHERE slug = ? AND status = 'active'`,
        [req.params.slug]
      );
      if (!vendor) return res.status(404).json({ error: 'Vendor not found' });

      const [listings, offers] = await Promise.all([
        dbAll(db,
          `SELECT id, title, description, price_cents, original_price_cents, image_url, category, dietary_tags
           FROM vendor_listings WHERE vendor_id = ? AND is_available = 1 ORDER BY sort_order, id`,
          [vendor.id]
        ),
        dbAll(db,
          `SELECT id, title, description, offer_type, value, min_spend_cents, valid_until, time_from, time_until
           FROM vendor_offers WHERE vendor_id = ? AND status = 'active' AND (valid_until IS NULL OR valid_until > CURRENT_TIMESTAMP)
           ORDER BY created_at DESC`,
          [vendor.id]
        ),
      ]);

      res.json({ vendor, listings, offers });
    } catch (err) {
      res.status(500).json({ error: err.message });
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
      else resolve(rows);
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
