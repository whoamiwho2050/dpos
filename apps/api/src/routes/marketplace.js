/**
 * EatClub-style marketplace API (consumer discovery, wallet, offers, redemptions).
 * Settlement automation (Stripe Connect) is a follow-up — see settlement note in code.
 */

const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const MarketplaceWalletService = require('../services/marketplaceWalletService');
const {
  computeDiscountCents,
  validateOfferForRedemption,
} = require('../services/marketplaceOfferService');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

function randomToken() {
  return crypto.randomBytes(24).toString('hex');
}

function randomShortCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[crypto.randomInt(0, chars.length)];
  return s;
}

function requireConsumer(req, res, next) {
  if (!req.consumer) return res.status(403).json({ error: 'Consumer authentication required' });
  next();
}

function requireStaff(req, res, next) {
  if (req.consumer) return res.status(403).json({ error: 'Staff authentication required' });
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

function requireTenant(req, res, next) {
  const tid = req.tenant?.id ?? req.tenantId;
  if (!tid) {
    return res.status(400).json({
      error: 'Tenant context required',
      message: 'Use a staff login linked to a venue, or send X-Tenant-ID with your session.',
    });
  }
  req.marketplaceTenantId = tid;
  next();
}

module.exports = function marketplaceRoutes(db, { authLimiter, stripe }) {
  const router = express.Router();
  const walletService = new MarketplaceWalletService(db);

  function signConsumerToken(row) {
    return jwt.sign(
      { id: row.id, email: row.email, consumer: true },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
  }

  // --- Auth (public) ---
  router.post('/api/marketplace/auth/register', authLimiter, async (req, res) => {
    const { email, password, phone } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const bcrypt = require('bcryptjs');
    db.get(`SELECT id FROM consumer_users WHERE email = ?`, [email.trim().toLowerCase()], async (err, existing) => {
      if (err) return res.status(500).json({ error: err.message });
      if (existing) return res.status(400).json({ error: 'Email already registered' });
      try {
        const hash = await bcrypt.hash(password, 10);
        db.run(
          `INSERT INTO consumer_users (email, password_hash, phone) VALUES (?, ?, ?)`,
          [email.trim().toLowerCase(), hash, phone || null],
          function (e2) {
            if (e2) return res.status(500).json({ error: e2.message });
            const consumerId = this.lastID;
            db.run(
              `INSERT INTO wallet_accounts (consumer_id, currency, balance_cents) VALUES (?, 'AUD', 0)`,
              [consumerId],
              (e3) => {
                if (e3) return res.status(500).json({ error: e3.message });
                db.get(`SELECT * FROM consumer_users WHERE id = ?`, [consumerId], (e4, row) => {
                  if (e4 || !row) return res.status(500).json({ error: 'Failed to load user' });
                  const token = signConsumerToken(row);
                  // Hook referral code if ?ref= present
                  const refCode = (req.query.ref || req.body.ref || '').trim().toUpperCase();
                  if (refCode) {
                    db.get(`SELECT id FROM referral_codes WHERE code = ?`, [refCode], (re, refRow) => {
                      if (refRow) {
                        db.run(
                          `INSERT OR IGNORE INTO referral_uses (referral_code_id, referred_consumer_id) VALUES (?, ?)`,
                          [refRow.id, consumerId]
                        );
                      }
                    });
                  }
                  res.status(201).json({
                    token,
                    user: { id: row.id, email: row.email, phone: row.phone },
                  });
                });
              }
            );
          }
        );
      } catch (e) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  router.post('/api/marketplace/auth/login', authLimiter, (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    const bcrypt = require('bcryptjs');
    db.get(`SELECT * FROM consumer_users WHERE email = ?`, [email.trim().toLowerCase()], async (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(401).json({ error: 'Invalid credentials' });
      const ok = await bcrypt.compare(password, row.password_hash);
      if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
      const token = signConsumerToken(row);
      res.json({
        token,
        user: { id: row.id, email: row.email, phone: row.phone },
      });
    });
  });

  // --- Consumer me ---
  router.get('/api/marketplace/me', requireConsumer, (req, res) => {
    db.get(
      `SELECT id, email, name, phone, created_at FROM consumer_users WHERE id = ?`,
      [req.consumer.id],
      (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: 'Not found' });
        res.json(row);
      }
    );
  });

  router.put('/api/marketplace/me/profile', requireConsumer, (req, res) => {
    const { name, phone } = req.body;
    db.run(
      `UPDATE consumer_users SET name = COALESCE(?, name), phone = COALESCE(?, phone) WHERE id = ?`,
      [name || null, phone || null, req.consumer.id],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get(
          `SELECT id, email, name, phone, created_at FROM consumer_users WHERE id = ?`,
          [req.consumer.id],
          (e2, row) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json(row);
          }
        );
      }
    );
  });

  router.get('/api/marketplace/me/redemptions', requireConsumer, (req, res) => {
    db.all(
      `SELECT r.id, r.short_code, r.state, r.initiated_at, r.confirmed_at,
              r.expires_at, r.bill_subtotal, r.discount_applied,
              o.title AS offer_title, o.discount_type, o.discount_value,
              t.name AS venue_name, p.slug, p.city
       FROM offer_redemptions r
       JOIN marketplace_offers o ON o.id = r.offer_id
       JOIN tenants t ON t.id = o.tenant_id
       JOIN venue_marketplace_profiles p ON p.tenant_id = o.tenant_id
       WHERE r.consumer_id = ?
       ORDER BY r.initiated_at DESC LIMIT 100`,
      [req.consumer.id],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
      }
    );
  });

  router.get('/api/marketplace/me/favourites', requireConsumer, (req, res) => {
    db.all(
      `SELECT cf.id, cf.venue_profile_id, cf.created_at,
              p.slug, p.city, p.image_url, p.cuisines_json, p.address,
              t.name AS venue_name,
              COALESCE(
                (SELECT CAST(ROUND(mo.discount_value) AS TEXT) || '%'
                 FROM marketplace_offers mo
                 WHERE mo.tenant_id = p.tenant_id AND mo.status = 'active' AND mo.discount_type = 'percent'
                 ORDER BY mo.discount_value DESC LIMIT 1),
                (SELECT '$' || CAST(ROUND(mo.discount_value) AS TEXT)
                 FROM marketplace_offers mo
                 WHERE mo.tenant_id = p.tenant_id AND mo.status = 'active' AND mo.discount_type = 'fixed'
                 ORDER BY mo.discount_value DESC LIMIT 1)
              ) AS top_offer_label
       FROM consumer_favourites cf
       JOIN venue_marketplace_profiles p ON p.id = cf.venue_profile_id
       JOIN tenants t ON t.id = p.tenant_id
       WHERE cf.consumer_id = ?
       ORDER BY cf.created_at DESC`,
      [req.consumer.id],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
      }
    );
  });

  router.post('/api/marketplace/me/favourites/:venueSlug', requireConsumer, (req, res) => {
    const slug = req.params.venueSlug;
    db.get(
      `SELECT id FROM venue_marketplace_profiles WHERE slug = ? AND is_published = 1`,
      [slug],
      (err, prof) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!prof) return res.status(404).json({ error: 'Venue not found' });
        db.run(
          `INSERT INTO consumer_favourites (consumer_id, venue_profile_id) VALUES (?, ?)`,
          [req.consumer.id, prof.id],
          function (e2) {
            if (e2) {
              if (e2.message && e2.message.includes('UNIQUE')) {
                return res.status(409).json({ error: 'Already saved' });
              }
              return res.status(500).json({ error: e2.message });
            }
            res.status(201).json({ ok: true, venue_slug: slug });
          }
        );
      }
    );
  });

  router.delete('/api/marketplace/me/favourites/:venueSlug', requireConsumer, (req, res) => {
    const slug = req.params.venueSlug;
    db.get(
      `SELECT id FROM venue_marketplace_profiles WHERE slug = ?`,
      [slug],
      (err, prof) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!prof) return res.status(404).json({ error: 'Venue not found' });
        db.run(
          `DELETE FROM consumer_favourites WHERE consumer_id = ? AND venue_profile_id = ?`,
          [req.consumer.id, prof.id],
          (e2) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json({ ok: true });
          }
        );
      }
    );
  });

  router.get('/api/marketplace/me/wallet', requireConsumer, (req, res) => {
    walletService.getOrCreateWallet(req.consumer.id, 'AUD', (err, acc) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        balance_cents: acc.balance_cents,
        currency: acc.currency,
        wallet_account_id: acc.id,
      });
    });
  });

  router.get('/api/marketplace/me/wallet/transactions', requireConsumer, (req, res) => {
    walletService.getOrCreateWallet(req.consumer.id, 'AUD', (err, acc) => {
      if (err) return res.status(500).json({ error: err.message });
      walletService.listTransactions(acc.id, 50, (e2, rows) => {
        if (e2) return res.status(500).json({ error: e2.message });
        res.json(rows || []);
      });
    });
  });

  router.post('/api/marketplace/me/wallet/top-up-intent', requireConsumer, (req, res) => {
    if (!stripe) return res.status(503).json({ error: 'Payments not configured' });
    const amountCents = parseInt(req.body.amount_cents, 10);
    const currency = (req.body.currency || 'aud').toLowerCase();
    if (!amountCents || amountCents < 100) {
      return res.status(400).json({ error: 'amount_cents must be at least 100 (e.g. $1.00)' });
    }
    walletService.getOrCreateWallet(req.consumer.id, currency.toUpperCase(), (err, acc) => {
      if (err) return res.status(500).json({ error: err.message });
      stripe.paymentIntents.create(
        {
          amount: amountCents,
          currency,
          automatic_payment_methods: { enabled: true },
          metadata: {
            type: 'marketplace_wallet_topup',
            consumer_id: String(req.consumer.id),
            wallet_account_id: String(acc.id),
          },
        },
        (e2, intent) => {
          if (e2) return res.status(500).json({ error: e2.message });
          res.json({
            clientSecret: intent.client_secret,
            paymentIntentId: intent.id,
          });
        }
      );
    });
  });

  // --- Public deals discovery (cross-venue) ---
  router.get('/api/marketplace/public/deals', (req, res) => {
    const { city, discount_type, min_discount, cuisine, sort_by } = req.query;
    let sql = `
      SELECT mo.id, mo.title, mo.discount_type, mo.discount_value,
             mo.daily_start_time, mo.daily_end_time, mo.ends_at,
             mo.capacity_total, mo.capacity_used, mo.tenant_id,
             t.name AS venue_name, p.slug, p.city, p.image_url,
             p.cuisines_json, p.address
      FROM marketplace_offers mo
      JOIN tenants t ON t.id = mo.tenant_id
      JOIN venue_marketplace_profiles p ON p.tenant_id = mo.tenant_id
      WHERE mo.status = 'active' AND p.is_published = 1`;
    const params = [];
    if (city) {
      sql += ` AND LOWER(p.city) = LOWER(?)`;
      params.push(city);
    }
    if (discount_type) {
      sql += ` AND mo.discount_type = ?`;
      params.push(discount_type);
    }
    if (min_discount) {
      sql += ` AND mo.discount_value >= ?`;
      params.push(Number(min_discount));
    }
    if (cuisine) {
      sql += ` AND LOWER(p.cuisines_json) LIKE ?`;
      params.push(`%${cuisine.toLowerCase()}%`);
    }
    if (sort_by === 'discount_asc') {
      sql += ` ORDER BY mo.discount_value ASC`;
    } else if (sort_by === 'newest') {
      sql += ` ORDER BY mo.id DESC`;
    } else {
      sql += ` ORDER BY mo.discount_value DESC`;
    }
    db.all(sql, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    });
  });

  // --- Public discovery ---
  router.get('/api/marketplace/public/venues', (req, res) => {
    const city = req.query.city;
    // Best percent offer first, else best fixed — label for listing badges (no N+1).
    const topOffer = `COALESCE(
      (SELECT CAST(ROUND(mo.discount_value) AS TEXT) || '%'
       FROM marketplace_offers mo
       WHERE mo.tenant_id = p.tenant_id AND mo.status = 'active' AND mo.discount_type = 'percent'
       ORDER BY mo.discount_value DESC LIMIT 1),
      (SELECT '$' || CAST(ROUND(mo.discount_value) AS TEXT)
       FROM marketplace_offers mo
       WHERE mo.tenant_id = p.tenant_id AND mo.status = 'active' AND mo.discount_type = 'fixed'
       ORDER BY mo.discount_value DESC LIMIT 1)
    ) AS top_offer_label`;
    const avgRating = `(SELECT ROUND(AVG(vr.rating), 1) FROM venue_reviews vr WHERE vr.venue_profile_id = p.id) AS avg_rating,
               (SELECT COUNT(*) FROM venue_reviews vr WHERE vr.venue_profile_id = p.id) AS review_count`;
    let sql = `SELECT p.*, t.name AS venue_name, t.slug AS tenant_slug, ${topOffer}, ${avgRating}
               FROM venue_marketplace_profiles p
               INNER JOIN tenants t ON t.id = p.tenant_id
               WHERE p.is_published = 1`;
    const params = [];
    if (city) {
      sql += ` AND LOWER(p.city) = LOWER(?)`;
      params.push(city);
    }
    sql += ` ORDER BY p.city, t.name`;
    db.all(sql, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    });
  });

  router.get('/api/marketplace/public/venues/:slug', (req, res) => {
    const slug = req.params.slug;
    db.get(
      `SELECT p.*, t.name AS venue_name, t.slug AS tenant_slug,
              (SELECT ROUND(AVG(vr.rating), 1) FROM venue_reviews vr WHERE vr.venue_profile_id = p.id) AS avg_rating,
              (SELECT COUNT(*) FROM venue_reviews vr WHERE vr.venue_profile_id = p.id) AS review_count
       FROM venue_marketplace_profiles p
       INNER JOIN tenants t ON t.id = p.tenant_id
       WHERE p.slug = ? AND p.is_published = 1`,
      [slug],
      (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: 'Venue not found' });
        res.json(row);
      }
    );
  });

  router.get('/api/marketplace/public/venues/:slug/offers', (req, res) => {
    const slug = req.params.slug;
    db.get(
      `SELECT p.tenant_id FROM venue_marketplace_profiles p WHERE p.slug = ? AND p.is_published = 1`,
      [slug],
      (err, prof) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!prof) return res.status(404).json({ error: 'Venue not found' });
        db.all(
          `SELECT * FROM marketplace_offers WHERE tenant_id = ? AND status = 'active' ORDER BY id DESC`,
          [prof.tenant_id],
          (e2, offers) => {
            if (e2) return res.status(500).json({ error: e2.message });
            res.json(offers || []);
          }
        );
      }
    );
  });

  // --- Consumer redemptions ---
  router.post('/api/marketplace/me/redemptions/initiate', requireConsumer, (req, res) => {
    const offerId = parseInt(req.body.offer_id, 10);
    if (!offerId) return res.status(400).json({ error: 'offer_id required' });
    db.get(`SELECT * FROM marketplace_offers WHERE id = ?`, [offerId], (err, offer) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!offer) return res.status(404).json({ error: 'Offer not found' });
      const v = validateOfferForRedemption(offer);
      if (!v.ok) return res.status(400).json({ error: v.error });

      const token = randomToken();
      let shortCode = randomShortCode();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const tryInsert = (attempt) => {
        db.run(
          `INSERT INTO offer_redemptions (offer_id, consumer_id, token, short_code, state, expires_at)
           VALUES (?, ?, ?, ?, 'initiated', ?)`,
          [offerId, req.consumer.id, token, shortCode, expiresAt],
          function (e2) {
            if (e2) {
              if (e2.message && e2.message.includes('UNIQUE') && attempt < 3) {
                shortCode = randomShortCode();
                return tryInsert(attempt + 1);
              }
              return res.status(500).json({ error: e2.message });
            }
            res.status(201).json({
              redemption_id: this.lastID,
              token,
              short_code: shortCode,
              expires_at: expiresAt,
              qr_payload: JSON.stringify({ t: token, v: 'tkawa-mkt-1' }),
            });
          }
        );
      };
      tryInsert(0);
    });
  });

  // --- Tenant (staff) marketplace admin ---
  router.get('/api/marketplace/tenant/profile', requireStaff, requireTenant, (req, res) => {
    db.get(
      `SELECT * FROM venue_marketplace_profiles WHERE tenant_id = ?`,
      [req.marketplaceTenantId],
      (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(row || null);
      }
    );
  });

  router.put('/api/marketplace/tenant/profile', requireStaff, requireTenant, (req, res) => {
    const {
      city,
      slug,
      cuisines_json,
      lat,
      lng,
      description,
      image_url,
      hours_json,
      is_published,
      address,
    } = req.body;
    db.get(
      `SELECT id FROM venue_marketplace_profiles WHERE tenant_id = ?`,
      [req.marketplaceTenantId],
      (err, existing) => {
        if (err) return res.status(500).json({ error: err.message });
        if (existing) {
          db.run(
            `UPDATE venue_marketplace_profiles SET
              city = COALESCE(?, city),
              slug = COALESCE(?, slug),
              cuisines_json = COALESCE(?, cuisines_json),
              lat = COALESCE(?, lat),
              lng = COALESCE(?, lng),
              description = COALESCE(?, description),
              image_url = COALESCE(?, image_url),
              hours_json = COALESCE(?, hours_json),
              is_published = COALESCE(?, is_published),
              address = COALESCE(?, address),
              updated_at = CURRENT_TIMESTAMP
             WHERE tenant_id = ?`,
            [
              city ?? null,
              slug ?? null,
              cuisines_json != null ? JSON.stringify(cuisines_json) : null,
              lat ?? null,
              lng ?? null,
              description ?? null,
              image_url ?? null,
              hours_json != null ? JSON.stringify(hours_json) : null,
              is_published !== undefined ? (is_published ? 1 : 0) : null,
              address !== undefined ? address : null,
              req.marketplaceTenantId,
            ],
            function (e2) {
              if (e2) return res.status(500).json({ error: e2.message });
              db.get(
                `SELECT * FROM venue_marketplace_profiles WHERE tenant_id = ?`,
                [req.marketplaceTenantId],
                (e3, row) => res.json(row)
              );
            }
          );
        } else {
            db.get(`SELECT name, slug AS tenant_slug FROM tenants WHERE id = ?`, [req.marketplaceTenantId], (e4, t) => {
            if (e4 || !t) return res.status(500).json({ error: 'Tenant not found' });
            const initialSlug = (slug || t.tenant_slug || `venue-${req.marketplaceTenantId}`).toLowerCase().replace(/[^a-z0-9-]/g, '-');
            const pub = req.body.is_published !== undefined ? (req.body.is_published ? 1 : 0) : 0;
            db.run(
              `INSERT INTO venue_marketplace_profiles (tenant_id, city, slug, cuisines_json, lat, lng, description, image_url, hours_json, is_published, address)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                req.marketplaceTenantId,
                city || '',
                initialSlug,
                cuisines_json ? (Array.isArray(cuisines_json) ? JSON.stringify(cuisines_json) : String(cuisines_json)) : '[]',
                lat ?? null,
                lng ?? null,
                description || '',
                image_url || null,
                hours_json ? (typeof hours_json === 'string' ? hours_json : JSON.stringify(hours_json)) : null,
                pub,
                address || null,
              ],
              function (e5) {
                if (e5) return res.status(500).json({ error: e5.message });
                db.get(
                  `SELECT * FROM venue_marketplace_profiles WHERE id = ?`,
                  [this.lastID],
                  (e6, row) => res.json(row)
                );
              }
            );
          });
        }
      }
    );
  });

  router.get('/api/marketplace/tenant/offers', requireStaff, requireTenant, (req, res) => {
    db.all(
      `SELECT * FROM marketplace_offers WHERE tenant_id = ? ORDER BY id DESC`,
      [req.marketplaceTenantId],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
      }
    );
  });

  router.post('/api/marketplace/tenant/offers', requireStaff, requireTenant, (req, res) => {
    const {
      title,
      discount_type,
      discount_value,
      min_bill_amount,
      max_discount_amount,
      commission_rate,
      starts_at,
      ends_at,
      daily_start_time,
      daily_end_time,
      capacity_total,
      status,
    } = req.body;
    if (!title || !discount_type || discount_value == null) {
      return res.status(400).json({ error: 'title, discount_type, discount_value required' });
    }
    db.run(
      `INSERT INTO marketplace_offers (
        tenant_id, title, discount_type, discount_value, min_bill_amount, max_discount_amount,
        commission_rate, starts_at, ends_at, daily_start_time, daily_end_time, capacity_total, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.marketplaceTenantId,
        title,
        discount_type,
        Number(discount_value),
        min_bill_amount != null ? Number(min_bill_amount) : 0,
        max_discount_amount != null ? Number(max_discount_amount) : null,
        commission_rate != null ? Number(commission_rate) : 0,
        starts_at || null,
        ends_at || null,
        daily_start_time || null,
        daily_end_time || null,
        capacity_total != null ? parseInt(capacity_total, 10) : null,
        status || 'draft',
      ],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get(`SELECT * FROM marketplace_offers WHERE id = ?`, [this.lastID], (e2, row) => res.status(201).json(row));
      }
    );
  });

  router.put('/api/marketplace/tenant/offers/:id', requireStaff, requireTenant, (req, res) => {
    const id = parseInt(req.params.id, 10);
    const patch = req.body;
    db.get(
      `SELECT * FROM marketplace_offers WHERE id = ? AND tenant_id = ?`,
      [id, req.marketplaceTenantId],
      (err, offer) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!offer) return res.status(404).json({ error: 'Offer not found' });
        db.run(
          `UPDATE marketplace_offers SET
            title = COALESCE(?, title),
            discount_type = COALESCE(?, discount_type),
            discount_value = COALESCE(?, discount_value),
            min_bill_amount = COALESCE(?, min_bill_amount),
            max_discount_amount = COALESCE(?, max_discount_amount),
            commission_rate = COALESCE(?, commission_rate),
            starts_at = COALESCE(?, starts_at),
            ends_at = COALESCE(?, ends_at),
            daily_start_time = COALESCE(?, daily_start_time),
            daily_end_time = COALESCE(?, daily_end_time),
            capacity_total = COALESCE(?, capacity_total),
            status = COALESCE(?, status)
           WHERE id = ? AND tenant_id = ?`,
          [
            patch.title ?? null,
            patch.discount_type ?? null,
            patch.discount_value != null ? Number(patch.discount_value) : null,
            patch.min_bill_amount != null ? Number(patch.min_bill_amount) : null,
            patch.max_discount_amount !== undefined ? patch.max_discount_amount : null,
            patch.commission_rate != null ? Number(patch.commission_rate) : null,
            patch.starts_at !== undefined ? patch.starts_at : null,
            patch.ends_at !== undefined ? patch.ends_at : null,
            patch.daily_start_time !== undefined ? patch.daily_start_time : null,
            patch.daily_end_time !== undefined ? patch.daily_end_time : null,
            patch.capacity_total !== undefined ? patch.capacity_total : null,
            patch.status ?? null,
            id,
            req.marketplaceTenantId,
          ],
          function (e2) {
            if (e2) return res.status(500).json({ error: e2.message });
            db.get(`SELECT * FROM marketplace_offers WHERE id = ?`, [id], (e3, row) => res.json(row));
          }
        );
      }
    );
  });

  router.post('/api/marketplace/tenant/redemptions/lookup', requireStaff, requireTenant, (req, res) => {
    const code = (req.body.code || '').trim();
    if (!code) return res.status(400).json({ error: 'code required' });
    const byToken = code.length > 20;
    const sql = byToken
      ? `SELECT r.*, o.title AS offer_title, o.tenant_id AS offer_tenant_id
         FROM offer_redemptions r
         JOIN marketplace_offers o ON o.id = r.offer_id
         WHERE r.token = ?`
      : `SELECT r.*, o.title AS offer_title, o.tenant_id AS offer_tenant_id
         FROM offer_redemptions r
         JOIN marketplace_offers o ON o.id = r.offer_id
         WHERE r.short_code = ?`;
    db.get(sql, [code], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Redemption not found' });
      if (row.offer_tenant_id !== req.marketplaceTenantId) {
        return res.status(403).json({ error: 'This code belongs to another venue' });
      }
      db.get(`SELECT email FROM consumer_users WHERE id = ?`, [row.consumer_id], (e2, cu) => {
        res.json({
          ...row,
          consumer_email: cu ? cu.email : null,
        });
      });
    });
  });

  router.post('/api/marketplace/tenant/redemptions/:id/confirm', requireStaff, requireTenant, (req, res) => {
    const redemptionId = parseInt(req.params.id, 10);
    const billSubtotal = Number(req.body.bill_subtotal);
    if (!Number.isFinite(billSubtotal) || billSubtotal <= 0) {
      return res.status(400).json({ error: 'bill_subtotal must be a positive number' });
    }

    db.get(
      `SELECT r.id AS redemption_id, r.offer_id, r.consumer_id, r.token, r.short_code, r.state,
              r.bill_subtotal, r.discount_applied, r.wallet_debit_cents, r.platform_fee,
              r.initiated_at, r.confirmed_at, r.expires_at,
              o.tenant_id, o.title, o.discount_type, o.discount_value, o.min_bill_amount, o.max_discount_amount,
              o.commission_rate, o.starts_at, o.ends_at, o.daily_start_time, o.daily_end_time,
              o.capacity_total, o.capacity_used, o.status AS offer_status, o.id AS offer_table_id
       FROM offer_redemptions r
       JOIN marketplace_offers o ON o.id = r.offer_id
       WHERE r.id = ?`,
      [redemptionId],
      (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: 'Redemption not found' });
        if (row.tenant_id !== req.marketplaceTenantId) {
          return res.status(403).json({ error: 'Wrong venue' });
        }
        if (row.state !== 'initiated') {
          return res.status(400).json({ error: `Invalid state: ${row.state}` });
        }
        if (new Date(row.expires_at) < new Date()) {
          return res.status(400).json({ error: 'Redemption expired' });
        }

        const offer = {
          id: row.offer_table_id,
          tenant_id: row.tenant_id,
          title: row.title,
          discount_type: row.discount_type,
          discount_value: row.discount_value,
          min_bill_amount: row.min_bill_amount,
          max_discount_amount: row.max_discount_amount,
          commission_rate: row.commission_rate,
          starts_at: row.starts_at,
          ends_at: row.ends_at,
          daily_start_time: row.daily_start_time,
          daily_end_time: row.daily_end_time,
          capacity_total: row.capacity_total,
          capacity_used: row.capacity_used,
          status: row.offer_status,
        };

        const v = validateOfferForRedemption(offer);
        if (!v.ok) return res.status(400).json({ error: v.error });

        const discountCents = computeDiscountCents(offer, billSubtotal);
        if (discountCents <= 0) {
          return res.status(400).json({ error: 'Bill too low for this offer' });
        }

        const platformFee =
          offer.commission_rate != null
            ? (discountCents / 100) * (Number(offer.commission_rate) / 100)
            : 0;

        walletService.getOrCreateWallet(row.consumer_id, 'AUD', (e2, wacc) => {
          if (e2) return res.status(500).json({ error: e2.message });
          walletService.debitForRedemption(wacc.id, redemptionId, discountCents, (e3, debitResult) => {
            if (e3) return res.status(500).json({ error: e3.message });

            db.run(
              `UPDATE offer_redemptions SET
                state = 'confirmed',
                bill_subtotal = ?,
                discount_applied = ?,
                wallet_debit_cents = ?,
                platform_fee = ?,
                confirmed_at = CURRENT_TIMESTAMP
               WHERE id = ?`,
              [
                billSubtotal,
                discountCents / 100,
                debitResult.wallet_debit_cents,
                platformFee,
                redemptionId,
              ],
              (e4) => {
                if (e4) return res.status(500).json({ error: e4.message });
            db.run(
              `UPDATE marketplace_offers SET capacity_used = COALESCE(capacity_used, 0) + 1 WHERE id = ?`,
              [row.offer_id],
                  (e5) => {
                    if (e5) return res.status(500).json({ error: e5.message });
                    createNotification(
                      row.consumer_id,
                      'redemption_confirmed',
                      'Deal confirmed!',
                      `Your ${row.title} deal was confirmed. You saved $${(discountCents / 100).toFixed(2)}.`,
                      'redemption',
                      redemptionId
                    );
                    res.json({
                      ok: true,
                      redemption_id: redemptionId,
                      bill_subtotal: billSubtotal,
                      discount_cents: discountCents,
                      wallet_debit_cents: debitResult.wallet_debit_cents,
                      balance_after_cents: debitResult.balance_after_cents,
                      platform_fee: platformFee,
                      settlement_note:
                        'Venue payouts via Stripe Connect are not automated in this build; settle manually or enable Connect later.',
                    });
                  }
                );
              }
            );
          });
        });
      }
    );
  });

  // ─── Notification helper ───────────────────────────────────────────────────
  function createNotification(consumerId, type, title, body, refType, refId) {
    db.run(
      `INSERT INTO consumer_notifications (consumer_id, type, title, body, ref_type, ref_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [consumerId, type, title, body || null, refType || null, refId || null]
    );
  }

  // ─── Reviews ───────────────────────────────────────────────────────────────
  router.get('/api/marketplace/public/venues/:slug/reviews', (req, res) => {
    const slug = req.params.slug;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    db.get(`SELECT id FROM venue_marketplace_profiles WHERE slug = ? AND is_published = 1`, [slug], (err, prof) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!prof) return res.status(404).json({ error: 'Venue not found' });
      db.get(
        `SELECT ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS review_count FROM venue_reviews WHERE venue_profile_id = ?`,
        [prof.id],
        (e2, stats) => {
          if (e2) return res.status(500).json({ error: e2.message });
          db.all(
            `SELECT vr.id, vr.rating, vr.comment, vr.created_at,
                    cu.name AS consumer_name
             FROM venue_reviews vr
             JOIN consumer_users cu ON cu.id = vr.consumer_id
             WHERE vr.venue_profile_id = ?
             ORDER BY vr.created_at DESC LIMIT ? OFFSET ?`,
            [prof.id, limit, offset],
            (e3, rows) => {
              if (e3) return res.status(500).json({ error: e3.message });
              res.json({ avg_rating: stats.avg_rating || 0, review_count: stats.review_count || 0, reviews: rows || [] });
            }
          );
        }
      );
    });
  });

  router.post('/api/marketplace/me/reviews/:venueSlug', requireConsumer, (req, res) => {
    const slug = req.params.venueSlug;
    const { rating, comment } = req.body;
    const r = parseInt(rating, 10);
    if (!r || r < 1 || r > 5) return res.status(400).json({ error: 'rating must be 1-5' });
    db.get(`SELECT id FROM venue_marketplace_profiles WHERE slug = ? AND is_published = 1`, [slug], (err, prof) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!prof) return res.status(404).json({ error: 'Venue not found' });
      // Require at least one confirmed redemption at this venue
      db.get(
        `SELECT r.id FROM offer_redemptions r
         JOIN marketplace_offers o ON o.id = r.offer_id
         JOIN venue_marketplace_profiles p ON p.tenant_id = o.tenant_id
         WHERE r.consumer_id = ? AND p.id = ? AND r.state = 'confirmed' LIMIT 1`,
        [req.consumer.id, prof.id],
        (e2, redemption) => {
          if (e2) return res.status(500).json({ error: e2.message });
          if (!redemption) return res.status(403).json({ error: 'You must redeem an offer at this venue before reviewing' });
          db.run(
            `INSERT INTO venue_reviews (consumer_id, venue_profile_id, redemption_id, rating, comment)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(consumer_id, venue_profile_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment`,
            [req.consumer.id, prof.id, redemption.id, r, comment || null],
            function (e3) {
              if (e3) return res.status(500).json({ error: e3.message });
              res.status(201).json({ ok: true });
            }
          );
        }
      );
    });
  });

  router.delete('/api/marketplace/me/reviews/:venueSlug', requireConsumer, (req, res) => {
    const slug = req.params.venueSlug;
    db.get(`SELECT id FROM venue_marketplace_profiles WHERE slug = ?`, [slug], (err, prof) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!prof) return res.status(404).json({ error: 'Venue not found' });
      db.run(
        `DELETE FROM venue_reviews WHERE consumer_id = ? AND venue_profile_id = ?`,
        [req.consumer.id, prof.id],
        (e2) => {
          if (e2) return res.status(500).json({ error: e2.message });
          res.json({ ok: true });
        }
      );
    });
  });

  // ─── Referral ──────────────────────────────────────────────────────────────
  const REFERRAL_BONUS_CENTS = 500;
  const REFERRAL_MIN_TOPUP_CENTS = 1000;

  function generateReferralCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 6; i++) s += chars[crypto.randomInt(0, chars.length)];
    return s;
  }

  function getOrCreateReferralCode(consumerId, cb) {
    db.get(`SELECT code FROM referral_codes WHERE consumer_id = ?`, [consumerId], (err, row) => {
      if (err) return cb(err);
      if (row) return cb(null, row.code);
      const code = generateReferralCode();
      db.run(`INSERT OR IGNORE INTO referral_codes (consumer_id, code) VALUES (?, ?)`, [consumerId, code], (e2) => {
        if (e2) return cb(e2);
        db.get(`SELECT code FROM referral_codes WHERE consumer_id = ?`, [consumerId], (e3, r2) => {
          if (e3) return cb(e3);
          cb(null, r2.code);
        });
      });
    });
  }

  router.get('/api/marketplace/me/referral', requireConsumer, (req, res) => {
    getOrCreateReferralCode(req.consumer.id, (err, code) => {
      if (err) return res.status(500).json({ error: err.message });
      db.get(
        `SELECT COUNT(*) AS uses_count,
                SUM(CASE WHEN ru.bonus_credited = 1 THEN ? ELSE 0 END) AS bonus_earned_cents
         FROM referral_codes rc
         LEFT JOIN referral_uses ru ON ru.referral_code_id = rc.id
         WHERE rc.consumer_id = ?`,
        [REFERRAL_BONUS_CENTS, req.consumer.id],
        (e2, stats) => {
          if (e2) return res.status(500).json({ error: e2.message });
          res.json({
            code,
            uses_count: stats.uses_count || 0,
            bonus_earned_cents: stats.bonus_earned_cents || 0,
            bonus_per_referral_cents: REFERRAL_BONUS_CENTS,
            min_topup_cents: REFERRAL_MIN_TOPUP_CENTS,
          });
        }
      );
    });
  });

  // Called internally when a referred consumer's first top-up is confirmed
  function processReferralBonus(referredConsumerId, amountCents) {
    if (amountCents < REFERRAL_MIN_TOPUP_CENTS) return;
    db.get(
      `SELECT ru.id, ru.referral_code_id, ru.bonus_credited, rc.consumer_id AS referrer_id
       FROM referral_uses ru
       JOIN referral_codes rc ON rc.id = ru.referral_code_id
       WHERE ru.referred_consumer_id = ? AND ru.bonus_credited = 0`,
      [referredConsumerId],
      (err, ru) => {
        if (err || !ru) return;
        // Credit both parties
        walletService.getOrCreateWallet(ru.referrer_id, 'AUD', (e2, rWallet) => {
          if (e2) return;
          walletService.creditWallet(rWallet.id, REFERRAL_BONUS_CENTS, 'referral', ru.id, (e3) => {
            if (e3) return;
            createNotification(ru.referrer_id, 'referral_bonus', 'Referral bonus!',
              `You earned $${(REFERRAL_BONUS_CENTS / 100).toFixed(2)} because a friend joined and topped up.`,
              'referral_use', ru.id);
          });
        });
        walletService.getOrCreateWallet(referredConsumerId, 'AUD', (e2, rWallet) => {
          if (e2) return;
          walletService.creditWallet(rWallet.id, REFERRAL_BONUS_CENTS, 'referral', ru.id, (e3) => {
            if (e3) return;
            createNotification(referredConsumerId, 'referral_bonus', 'Welcome bonus!',
              `You received $${(REFERRAL_BONUS_CENTS / 100).toFixed(2)} for joining with a referral code!`,
              'referral_use', ru.id);
          });
        });
        db.run(`UPDATE referral_uses SET bonus_credited = 1 WHERE id = ?`, [ru.id]);
      }
    );
  }

  // Expose for use by webhook handler
  router.processReferralBonus = processReferralBonus;
  router.createNotification = createNotification;

  // ─── Notifications ─────────────────────────────────────────────────────────
  router.get('/api/marketplace/me/notifications', requireConsumer, (req, res) => {
    db.all(
      `SELECT id, type, title, body, ref_type, ref_id, read_at, created_at
       FROM consumer_notifications
       WHERE consumer_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [req.consumer.id],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        const unread_count = (rows || []).filter((r) => !r.read_at).length;
        res.json({ unread_count, notifications: rows || [] });
      }
    );
  });

  router.put('/api/marketplace/me/notifications/read-all', requireConsumer, (req, res) => {
    db.run(
      `UPDATE consumer_notifications SET read_at = CURRENT_TIMESTAMP WHERE consumer_id = ? AND read_at IS NULL`,
      [req.consumer.id],
      (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ok: true });
      }
    );
  });

  router.put('/api/marketplace/me/notifications/:id/read', requireConsumer, (req, res) => {
    db.run(
      `UPDATE consumer_notifications SET read_at = CURRENT_TIMESTAMP WHERE id = ? AND consumer_id = ?`,
      [parseInt(req.params.id, 10), req.consumer.id],
      (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ok: true });
      }
    );
  });

  return router;
};
