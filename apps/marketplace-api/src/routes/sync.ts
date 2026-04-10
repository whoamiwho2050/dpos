import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import jwt from 'jsonwebtoken';
import { dbGet, dbRun, dbAll } from '../db/helpers';
import { requireSyncKey, signVendorToken } from '../middleware/auth';
import { computeDiscountCents } from '../services/offerService';
import { config } from '../config';

export default function syncRoutes(pool: Pool) {
  const router = Router();
  router.use(requireSyncKey);

  // --- Incremental menu update from POS ---
  router.post('/api/sync/menu', async (req: Request, res: Response) => {
    const { tkawa_tenant_id, categories, items } = req.body;
    try {
      const venue = await dbGet(pool, 'SELECT id FROM venues WHERE tkawa_tenant_id = $1', [tkawa_tenant_id]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not linked to this tenant' });
        return;
      }

      // Upsert categories
      if (categories) {
        for (const cat of categories) {
          const existing = await dbGet(pool,
            'SELECT id FROM menu_categories WHERE venue_id = $1 AND pos_category_id = $2',
            [venue.id, cat.pos_id]
          );
          if (existing) {
            await dbRun(pool,
              'UPDATE menu_categories SET name = $1, sort_order = $2 WHERE id = $3',
              [cat.name, cat.sort_order || 0, existing.id]
            );
          } else {
            await dbRun(pool,
              'INSERT INTO menu_categories (venue_id, name, sort_order, pos_category_id) VALUES ($1, $2, $3, $4)',
              [venue.id, cat.name, cat.sort_order || 0, cat.pos_id]
            );
          }
        }
      }

      // Upsert items
      if (items) {
        for (const item of items) {
          const catRow = item.pos_category_id
            ? await dbGet(pool, 'SELECT id FROM menu_categories WHERE venue_id = $1 AND pos_category_id = $2', [venue.id, item.pos_category_id])
            : null;
          const existing = await dbGet(pool,
            'SELECT id FROM menu_items WHERE venue_id = $1 AND pos_item_id = $2',
            [venue.id, item.pos_id]
          );
          if (existing) {
            await dbRun(pool,
              `UPDATE menu_items SET name = $1, description = $2, price_cents = $3,
               category_id = $4, dietary_tags = $5, is_available = $6, updated_at = NOW()
               WHERE id = $7`,
              [item.name, item.description, item.price_cents, catRow?.id || null,
               item.dietary_tags || [], item.is_available ?? true, existing.id]
            );
          } else {
            await dbRun(pool,
              `INSERT INTO menu_items (venue_id, category_id, name, description, price_cents, dietary_tags, is_available, pos_item_id)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [venue.id, catRow?.id || null, item.name, item.description, item.price_cents,
               item.dietary_tags || [], item.is_available ?? true, item.pos_id]
            );
          }
        }
      }

      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Full menu re-sync ---
  router.post('/api/sync/menu/full', async (req: Request, res: Response) => {
    const { tkawa_tenant_id } = req.body;
    try {
      const venue = await dbGet(pool, 'SELECT id FROM venues WHERE tkawa_tenant_id = $1', [tkawa_tenant_id]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not linked' });
        return;
      }
      // Full sync: delegate to the incremental endpoint pattern
      res.json({ success: true, message: 'Use POST /api/sync/menu for incremental updates' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Item availability (86'd) ---
  router.post('/api/sync/availability', async (req: Request, res: Response) => {
    const { tkawa_tenant_id, pos_item_id, is_available } = req.body;
    try {
      const venue = await dbGet(pool, 'SELECT id FROM venues WHERE tkawa_tenant_id = $1', [tkawa_tenant_id]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not linked' });
        return;
      }
      await dbRun(pool,
        'UPDATE menu_items SET is_available = $1, updated_at = NOW() WHERE venue_id = $2 AND pos_item_id = $3',
        [is_available, venue.id, pos_item_id]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Order status update from POS ---
  router.post('/api/sync/order-status', async (req: Request, res: Response) => {
    const { pos_order_id, status } = req.body;
    try {
      await dbRun(pool,
        'UPDATE takeaway_orders SET status = $1, updated_at = NOW() WHERE pos_order_id = $2',
        [status, pos_order_id]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Redemption event from POS ---
  router.post('/api/sync/redemption', async (req: Request, res: Response) => {
    const { qr_token, bill_amount_cents, pos_order_id } = req.body;
    const client = await pool.connect();
    try {
      const claim = await dbGet(pool,
        `SELECT co.*, o.venue_id, o.discount_type, o.discount_value
         FROM claimed_offers co JOIN offers o ON co.offer_id = o.id
         WHERE co.qr_token = $1 AND co.status = 'claimed'`,
        [qr_token]
      );
      if (!claim) {
        res.status(404).json({ error: 'Claim not found' });
        return;
      }

      const discountCents = computeDiscountCents(claim, bill_amount_cents || 0);

      await client.query('BEGIN');
      await client.query(`UPDATE claimed_offers SET status = 'redeemed', redeemed_at = NOW() WHERE id = $1`, [claim.id]);
      await client.query(`UPDATE offers SET redemption_count = redemption_count + 1 WHERE id = $1`, [claim.offer_id]);
      await client.query(
        `INSERT INTO redemptions (claimed_offer_id, venue_id, consumer_id, bill_amount_cents, discount_applied_cents, redemption_type, pos_order_id)
         VALUES ($1, $2, $3, $4, $5, 'dine_in', $6)`,
        [claim.id, claim.venue_id, claim.consumer_id, bill_amount_cents, discountCents, pos_order_id || null]
      );
      await client.query('COMMIT');

      res.json({ success: true, discount_applied_cents: discountCents });
    } catch (err: any) {
      await client.query('ROLLBACK');
      res.status(500).json({ error: err.message });
    } finally {
      client.release();
    }
  });

  // --- Sale completion from POS ---
  router.post('/api/sync/sale-complete', async (req: Request, res: Response) => {
    const { pos_order_id, total_amount_cents } = req.body;
    try {
      await dbRun(pool,
        'UPDATE takeaway_orders SET status = $1, total_cents = COALESCE($2, total_cents), updated_at = NOW() WHERE pos_order_id = $3',
        ['collected', total_amount_cents, pos_order_id]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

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
      let vendorUser = await dbGet(pool,
        `SELECT id, email FROM vendor_users WHERE venue_id = $1 AND role = 'owner' LIMIT 1`,
        [venue.id]
      );
      if (!vendorUser) {
        const email = `pos-tenant-${tkawa_tenant_id}@tkawa.internal`;
        await dbRun(pool,
          `INSERT INTO vendor_users (venue_id, email, password_hash, role, name)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (email) DO UPDATE SET venue_id = $1`,
          [venue.id, email, 'pos-linked-no-password', 'owner', venue.name || 'POS Venue']
        );
        vendorUser = await dbGet(pool, 'SELECT id, email FROM vendor_users WHERE email = $1', [email]);
        if (!vendorUser) { res.status(500).json({ error: 'Failed to create vendor user' }); return; }
      }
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

  // --- Provision a new venue linked to a POS tenant ---
  router.post('/api/sync/provision-venue', async (req: Request, res: Response) => {
    const { tkawa_tenant_id, name, address, city, state, postcode } = req.body;
    if (!tkawa_tenant_id) {
      res.status(400).json({ error: 'tkawa_tenant_id is required' });
      return;
    }
    try {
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
      // Create venue_trust row for the new venue
      if (result.lastId) {
        await dbRun(pool,
          'INSERT INTO venue_trust (venue_id) VALUES ($1) ON CONFLICT DO NOTHING',
          [result.lastId]
        );
      }
      res.json({ venue_id: result.lastId, already_existed: false });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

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

  // --- Provision a marketplace admin JWT for SuperAdmin portal ---
  router.post('/api/sync/admin-token', async (req: Request, res: Response) => {
    const { superadmin_id, email } = req.body;
    if (!superadmin_id || !email) {
      res.status(400).json({ error: 'superadmin_id and email are required' });
      return;
    }
    try {
      let admin = await dbGet(pool, 'SELECT id, email FROM admin_users WHERE email = $1', [email]);
      if (!admin) {
        await dbRun(pool,
          `INSERT INTO admin_users (email, password_hash, role, name)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (email) DO UPDATE SET role = 'super_admin'`,
          [email, 'pos-superadmin-no-password', 'super_admin', 'SuperAdmin ' + superadmin_id]
        );
        admin = await dbGet(pool, 'SELECT id, email FROM admin_users WHERE email = $1', [email]);
        if (!admin) { res.status(500).json({ error: 'Failed to create admin user' }); return; }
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

  return router;
}
