import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { requireVendor, requireVendorRole } from '../middleware/auth';
import { checkRedemptionAnomaly } from '../services/fraudDetectionService';
import { log as auditLog } from '../services/auditService';
import { sendRedemptionConfirmation } from '../services/notificationService';

export default function vendorRoutes(pool: Pool) {
  const router = Router();

  // --- Venue Profile ---
  router.get('/api/vendor/profile', requireVendor, async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT * FROM venues WHERE id = $1', [req.vendorUser!.venue_id]);
      res.json(venue);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/vendor/profile', requireVendor, async (req: Request, res: Response) => {
    const { name, description, cuisine_tags, address, city, state, postcode, lat, lng, phone, email, image_url, logo_url, opening_hours, is_published } = req.body;
    try {
      await dbRun(pool,
        `UPDATE venues SET
          name = COALESCE($1, name), description = COALESCE($2, description),
          cuisine_tags = COALESCE($3, cuisine_tags), address = COALESCE($4, address),
          city = COALESCE($5, city), state = COALESCE($6, state), postcode = COALESCE($7, postcode),
          lat = COALESCE($8, lat), lng = COALESCE($9, lng), phone = COALESCE($10, phone),
          email = COALESCE($11, email), image_url = COALESCE($12, image_url),
          logo_url = COALESCE($13, logo_url), opening_hours = COALESCE($14, opening_hours),
          is_published = COALESCE($15, is_published), updated_at = NOW()
        WHERE id = $16`,
        [name, description, cuisine_tags, address, city, state, postcode,
         lat, lng, phone, email, image_url, logo_url,
         opening_hours ? JSON.stringify(opening_hours) : null,
         is_published, req.vendorUser!.venue_id]
      );
      const venue = await dbGet(pool, 'SELECT * FROM venues WHERE id = $1', [req.vendorUser!.venue_id]);
      res.json(venue);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Menu Categories ---
  router.get('/api/vendor/menu/categories', requireVendor, async (req: Request, res: Response) => {
    try {
      const categories = await dbAll(pool,
        'SELECT * FROM menu_categories WHERE venue_id = $1 ORDER BY sort_order',
        [req.vendorUser!.venue_id]
      );
      res.json({ categories });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/api/vendor/menu/categories', requireVendor, async (req: Request, res: Response) => {
    const { name, sort_order = 0 } = req.body;
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }
    try {
      const result = await dbRun(pool,
        'INSERT INTO menu_categories (venue_id, name, sort_order) VALUES ($1, $2, $3) RETURNING id',
        [req.vendorUser!.venue_id, name, sort_order]
      );
      const category = await dbGet(pool, 'SELECT * FROM menu_categories WHERE id = $1', [result.lastId]);
      res.status(201).json({ category });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Menu Items ---
  router.get('/api/vendor/menu/items', requireVendor, async (req: Request, res: Response) => {
    try {
      const items = await dbAll(pool,
        `SELECT mi.*, mc.name as category_name
         FROM menu_items mi
         LEFT JOIN menu_categories mc ON mc.id = mi.category_id
         WHERE mi.venue_id = $1
         ORDER BY mc.sort_order, mi.name`,
        [req.vendorUser!.venue_id]
      );
      res.json({ items });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/api/vendor/menu/items', requireVendor, async (req: Request, res: Response) => {
    const { category_id, name, description, price_cents, marketplace_price_cents, image_url, dietary_tags, is_visible_marketplace = true } = req.body;
    if (!name || price_cents === undefined) {
      res.status(400).json({ error: 'name and price_cents are required' });
      return;
    }
    try {
      // Verify category belongs to this venue
      if (category_id) {
        const cat = await dbGet(pool, 'SELECT id FROM menu_categories WHERE id = $1 AND venue_id = $2', [category_id, req.vendorUser!.venue_id]);
        if (!cat) {
          res.status(400).json({ error: 'Category not found' });
          return;
        }
      }

      const result = await dbRun(pool,
        `INSERT INTO menu_items (venue_id, category_id, name, description, price_cents, marketplace_price_cents, image_url, dietary_tags, is_visible_marketplace)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [req.vendorUser!.venue_id, category_id || null, name, description || null, price_cents, marketplace_price_cents || null, image_url || null, dietary_tags || [], is_visible_marketplace]
      );
      const item = await dbGet(pool, 'SELECT * FROM menu_items WHERE id = $1', [result.lastId]);
      res.status(201).json({ item });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/vendor/menu/items/:id', requireVendor, async (req: Request, res: Response) => {
    const { name, description, price_cents, marketplace_price_cents, image_url, dietary_tags, is_available, is_visible_marketplace, category_id } = req.body;
    try {
      const existing = await dbGet(pool, 'SELECT * FROM menu_items WHERE id = $1 AND venue_id = $2', [req.params.id, req.vendorUser!.venue_id]);
      if (!existing) {
        res.status(404).json({ error: 'Menu item not found' });
        return;
      }

      // Log price changes for fraud detection
      if (price_cents !== undefined && price_cents !== existing.price_cents) {
        await dbRun(pool,
          'INSERT INTO price_change_log (venue_id, menu_item_id, old_price_cents, new_price_cents, changed_by) VALUES ($1, $2, $3, $4, $5)',
          [req.vendorUser!.venue_id, req.params.id, existing.price_cents, price_cents, req.vendorUser!.id]
        );
      }

      await dbRun(pool,
        `UPDATE menu_items SET
          name = COALESCE($1, name), description = COALESCE($2, description),
          price_cents = COALESCE($3, price_cents), marketplace_price_cents = COALESCE($4, marketplace_price_cents),
          image_url = COALESCE($5, image_url), dietary_tags = COALESCE($6, dietary_tags),
          is_available = COALESCE($7, is_available), is_visible_marketplace = COALESCE($8, is_visible_marketplace),
          category_id = COALESCE($9, category_id), updated_at = NOW()
        WHERE id = $10`,
        [name, description, price_cents, marketplace_price_cents, image_url, dietary_tags, is_available, is_visible_marketplace, category_id, req.params.id]
      );
      const item = await dbGet(pool, 'SELECT * FROM menu_items WHERE id = $1', [req.params.id]);
      res.json({ item });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/api/vendor/menu/items/:id', requireVendor, async (req: Request, res: Response) => {
    try {
      const existing = await dbGet(pool, 'SELECT id FROM menu_items WHERE id = $1 AND venue_id = $2', [req.params.id, req.vendorUser!.venue_id]);
      if (!existing) {
        res.status(404).json({ error: 'Menu item not found' });
        return;
      }
      await dbRun(pool, 'DELETE FROM menu_items WHERE id = $1', [req.params.id]);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Offers ---
  router.get('/api/vendor/offers', requireVendor, async (req: Request, res: Response) => {
    try {
      const offers = await dbAll(pool,
        `SELECT o.*,
                COUNT(DISTINCT r.id) as redemption_count
         FROM offers o
         LEFT JOIN claimed_offers co ON co.offer_id = o.id
         LEFT JOIN redemptions r ON r.claimed_offer_id = co.id
         WHERE o.venue_id = $1
         GROUP BY o.id
         ORDER BY o.created_at DESC`,
        [req.vendorUser!.venue_id]
      );
      res.json({ offers });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/api/vendor/offers', requireVendor, async (req: Request, res: Response) => {
    const { title, description, discount_type, discount_value, min_spend_cents, offer_type, valid_from, valid_until, max_redemptions, timeslots, status } = req.body;
    if (!title || !discount_type) {
      res.status(400).json({ error: 'title and discount_type are required' });
      return;
    }
    const validStatuses = ['draft', 'active', 'paused'];
    const offerStatus = validStatuses.includes(status) ? status : 'draft';
    try {
      const result = await dbRun(pool,
        `INSERT INTO offers (venue_id, title, description, discount_type, discount_value, min_spend_cents, offer_type, valid_from, valid_until, max_redemptions, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [req.vendorUser!.venue_id, title, description || null, discount_type, discount_value || null, min_spend_cents || null, offer_type || 'both', valid_from || null, valid_until || null, max_redemptions || null, offerStatus]
      );
      const offerId = result.lastId!;

      // Create timeslots for time_based offers
      if (discount_type === 'time_based' && timeslots) {
        for (const ts of timeslots) {
          await dbRun(pool,
            `INSERT INTO offer_timeslots (offer_id, day_of_week, start_time, end_time, discount_value, max_claims)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [offerId, ts.day_of_week, ts.start_time, ts.end_time, ts.discount_value, ts.max_claims || null]
          );
        }
      }

      const offer = await dbGet(pool, 'SELECT * FROM offers WHERE id = $1', [offerId]);
      const offerTimeslots = await dbAll(pool, 'SELECT * FROM offer_timeslots WHERE offer_id = $1 ORDER BY day_of_week, start_time', [offerId]);
      res.status(201).json({ offer: { ...offer, timeslots: offerTimeslots } });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/vendor/offers/:id', requireVendor, async (req: Request, res: Response) => {
    const { title, description, discount_value, min_spend_cents, offer_type, valid_from, valid_until, max_redemptions, status } = req.body;
    try {
      const existing = await dbGet(pool, 'SELECT id FROM offers WHERE id = $1 AND venue_id = $2', [req.params.id, req.vendorUser!.venue_id]);
      if (!existing) {
        res.status(404).json({ error: 'Offer not found' });
        return;
      }

      const validStatuses = ['draft', 'active', 'paused'];
      await dbRun(pool,
        `UPDATE offers SET
          title = COALESCE($1, title), description = COALESCE($2, description),
          discount_value = COALESCE($3, discount_value), min_spend_cents = COALESCE($4, min_spend_cents),
          offer_type = COALESCE($5, offer_type), valid_from = COALESCE($6, valid_from),
          valid_until = COALESCE($7, valid_until), max_redemptions = COALESCE($8, max_redemptions),
          status = COALESCE($9, status),
          updated_at = NOW()
        WHERE id = $10`,
        [title, description, discount_value, min_spend_cents, offer_type, valid_from, valid_until, max_redemptions, validStatuses.includes(status) ? status : null, req.params.id]
      );
      const offer = await dbGet(pool, 'SELECT * FROM offers WHERE id = $1', [req.params.id]);
      res.json({ offer });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/vendor/offers/:id/toggle', requireVendor, async (req: Request, res: Response) => {
    try {
      const offer = await dbGet(pool, 'SELECT * FROM offers WHERE id = $1 AND venue_id = $2', [req.params.id, req.vendorUser!.venue_id]);
      if (!offer) {
        res.status(404).json({ error: 'Offer not found' });
        return;
      }
      const newStatus = offer.status === 'active' ? 'paused' : 'active';
      await dbRun(pool, 'UPDATE offers SET status = $1, updated_at = NOW() WHERE id = $2', [newStatus, req.params.id]);
      res.json({ status: newStatus });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Redemptions ---
  router.post('/api/vendor/redemptions/scan', requireVendor, async (req: Request, res: Response) => {
    const { code } = req.body;
    if (!code) {
      res.status(400).json({ error: 'code is required' });
      return;
    }
    try {
      const claim = await dbGet(pool,
        `SELECT co.*, o.title as offer_title, o.discount_type, o.discount_value, o.venue_id,
                c.name as consumer_name, c.email as consumer_email
         FROM claimed_offers co
         JOIN offers o ON co.offer_id = o.id
         JOIN consumers c ON co.consumer_id = c.id
         WHERE (co.qr_token = $1 OR co.short_code = $1)`,
        [code.trim()]
      );
      if (!claim) {
        res.status(404).json({ error: 'Invalid code' });
        return;
      }
      if (claim.venue_id !== req.vendorUser!.venue_id) {
        res.status(403).json({ error: 'Code is for a different venue' });
        return;
      }
      if (claim.status !== 'claimed') {
        res.status(400).json({ error: `Code already ${claim.status}` });
        return;
      }
      if (new Date(claim.expires_at) < new Date()) {
        res.status(400).json({ error: 'Code has expired' });
        return;
      }
      res.json({ claim });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/api/vendor/redemptions/confirm', requireVendor, async (req: Request, res: Response) => {
    const { claimed_offer_id, bill_amount_cents, redemption_type = 'dine_in' } = req.body;
    if (!claimed_offer_id) {
      res.status(400).json({ error: 'claimed_offer_id is required' });
      return;
    }
    try {
      const claim = await dbGet(pool,
        `SELECT co.*, o.discount_type, o.discount_value, o.venue_id
         FROM claimed_offers co JOIN offers o ON co.offer_id = o.id
         WHERE co.id = $1 AND co.status = 'claimed'`,
        [claimed_offer_id]
      );
      if (!claim) {
        res.status(404).json({ error: 'Claim not found or already redeemed' });
        return;
      }
      if (claim.venue_id !== req.vendorUser!.venue_id) {
        res.status(403).json({ error: 'Claim is for a different venue' });
        return;
      }

      // Calculate discount
      const { computeDiscountCents } = require('../services/offerService');
      const discountCents = computeDiscountCents(claim, bill_amount_cents || 0);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE claimed_offers SET status = 'redeemed', redeemed_at = NOW() WHERE id = $1`,
          [claimed_offer_id]
        );
        await client.query(
          `UPDATE offers SET redemption_count = redemption_count + 1 WHERE id = $1`,
          [claim.offer_id]
        );
        const redemptionResult = await client.query(
          `INSERT INTO redemptions (claimed_offer_id, venue_id, consumer_id, redeemed_by, bill_amount_cents, discount_applied_cents, redemption_type)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [claimed_offer_id, req.vendorUser!.venue_id, claim.consumer_id, req.vendorUser!.id, bill_amount_cents || null, discountCents, redemption_type]
        );
        await client.query('COMMIT');

        const redemptionId: number = redemptionResult.rows[0].id;

        // Anomaly detection — fire-and-forget
        checkRedemptionAnomaly(
          pool, req.vendorUser!.id, req.vendorUser!.venue_id, claim.consumer_id
        ).then((result) => {
          if (result.flagged) {
            auditLog(pool, 'system', req.vendorUser!.id, 'redemption_anomaly_flagged',
              'redemption', redemptionId,
              { reasons: result.reasons, vendor_user_id: req.vendorUser!.id },
              req.ip);
          }
        }).catch(() => {});

        // Audit log — fire-and-forget
        auditLog(
          pool, 'vendor', req.vendorUser!.id, 'redemption_confirmed',
          'redemption', redemptionId,
          { claimed_offer_id, bill_amount_cents, discount_applied_cents: discountCents, redemption_type },
          req.ip
        ).catch(() => {});

        // Consumer confirmation push notification — fire-and-forget
        sendRedemptionConfirmation(
          pool, claim.consumer_id, req.vendorUser!.venue_id, discountCents, bill_amount_cents || 0
        ).catch(() => {});

        res.json({ redemption_id: redemptionId, discount_applied_cents: discountCents });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/api/vendor/redemptions', requireVendor, async (req: Request, res: Response) => {
    try {
      const redemptions = await dbAll(pool,
        `SELECT r.*, c.name as consumer_name, c.email as consumer_email,
                o.title as offer_title, vu.name as redeemed_by_name
         FROM redemptions r
         JOIN consumers c ON r.consumer_id = c.id
         JOIN claimed_offers co ON r.claimed_offer_id = co.id
         JOIN offers o ON co.offer_id = o.id
         LEFT JOIN vendor_users vu ON r.redeemed_by = vu.id
         WHERE r.venue_id = $1
         ORDER BY r.created_at DESC LIMIT 50`,
        [req.vendorUser!.venue_id]
      );
      res.json({ redemptions });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Analytics ---
  router.get('/api/vendor/analytics', requireVendor, async (req: Request, res: Response) => {
    try {
      const venueId = req.vendorUser!.venue_id;
      const [totalRedemptions, totalRevenue, activeOffers, avgRating] = await Promise.all([
        dbGet(pool, 'SELECT COUNT(*) as count FROM redemptions WHERE venue_id = $1', [venueId]),
        dbGet(pool, 'SELECT COALESCE(SUM(bill_amount_cents), 0) as total FROM redemptions WHERE venue_id = $1', [venueId]),
        dbGet(pool, "SELECT COUNT(*) as count FROM offers WHERE venue_id = $1 AND status = 'active'", [venueId]),
        dbGet(pool, 'SELECT avg_rating, review_count FROM venues WHERE id = $1', [venueId]),
      ]);
      res.json({
        total_redemptions: parseInt(totalRedemptions?.count || '0', 10),
        total_revenue_cents: parseInt(totalRevenue?.total || '0', 10),
        active_offers: parseInt(activeOffers?.count || '0', 10),
        avg_rating: parseFloat(avgRating?.avg_rating || '0'),
        review_count: parseInt(avgRating?.review_count || '0', 10),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Reviews ---
  router.get('/api/vendor/reviews', requireVendor, async (req: Request, res: Response) => {
    try {
      const reviews = await dbAll(pool,
        `SELECT r.*, c.name as consumer_name
         FROM reviews r JOIN consumers c ON r.consumer_id = c.id
         WHERE r.venue_id = $1 ORDER BY r.created_at DESC`,
        [req.vendorUser!.venue_id]
      );
      res.json({ reviews });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Subscription ---
  router.get('/api/vendor/subscription', requireVendor, async (req: Request, res: Response) => {
    try {
      const sub = await dbGet(pool, 'SELECT * FROM venue_subscriptions WHERE venue_id = $1', [req.vendorUser!.venue_id]);
      res.json(sub || { plan: 'none', status: 'inactive' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Team ---
  router.get('/api/vendor/team', requireVendorRole('owner', 'manager'), async (req: Request, res: Response) => {
    try {
      const team = await dbAll(pool,
        'SELECT id, email, name, role, created_at FROM vendor_users WHERE venue_id = $1',
        [req.vendorUser!.venue_id]
      );
      res.json({ team });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/api/vendor/team', requireVendorRole('owner'), async (req: Request, res: Response) => {
    const { email, password, name, role = 'staff' } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }
    try {
      const bcrypt = require('bcryptjs');
      const hash = await bcrypt.hash(password, 10);
      const result = await dbRun(pool,
        'INSERT INTO vendor_users (venue_id, email, password_hash, name, role) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [req.vendorUser!.venue_id, email.trim().toLowerCase(), hash, name || null, role]
      );
      res.status(201).json({ id: result.lastId, email, name, role });
    } catch (err: any) {
      if (err.message?.includes('unique')) {
        res.status(400).json({ error: 'Email already in use' });
        return;
      }
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
