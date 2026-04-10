import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll } from '../db/helpers';

export default function venueRoutes(pool: Pool) {
  const router = Router();

  // --- List venues (public) ---
  router.get('/api/venues', async (req: Request, res: Response) => {
    try {
      const { city, cuisine, search, lat, lng, radius, limit = '20', offset = '0' } = req.query;
      let sql = `SELECT id, slug, name, description, cuisine_tags, city, state, address,
                        lat, lng, image_url, logo_url, avg_rating, review_count
                 FROM venues WHERE is_published = TRUE`;
      const params: any[] = [];
      let paramIdx = 1;

      if (city) {
        sql += ` AND LOWER(city) = LOWER($${paramIdx++})`;
        params.push(city);
      }
      if (cuisine) {
        sql += ` AND $${paramIdx++} = ANY(cuisine_tags)`;
        params.push(cuisine);
      }
      if (search) {
        sql += ` AND (LOWER(name) LIKE $${paramIdx} OR LOWER(description) LIKE $${paramIdx})`;
        params.push(`%${(search as string).toLowerCase()}%`);
        paramIdx++;
      }
      if (lat && lng && radius) {
        // Haversine approximation for distance filter (km)
        sql += ` AND (
          6371 * acos(
            cos(radians($${paramIdx})) * cos(radians(lat)) *
            cos(radians(lng) - radians($${paramIdx + 1})) +
            sin(radians($${paramIdx})) * sin(radians(lat))
          )
        ) <= $${paramIdx + 2}`;
        params.push(parseFloat(lat as string), parseFloat(lng as string), parseFloat(radius as string));
        paramIdx += 3;
      }

      sql += ` ORDER BY avg_rating DESC, review_count DESC LIMIT $${paramIdx++} OFFSET $${paramIdx++}`;
      params.push(parseInt(limit as string, 10), parseInt(offset as string, 10));

      const venues = await dbAll(pool, sql, params);

      // Count total
      let countSql = 'SELECT COUNT(*) as total FROM venues WHERE is_published = TRUE';
      const countParams: any[] = [];
      let cIdx = 1;
      if (city) { countSql += ` AND LOWER(city) = LOWER($${cIdx++})`; countParams.push(city); }
      if (cuisine) { countSql += ` AND $${cIdx++} = ANY(cuisine_tags)`; countParams.push(cuisine); }
      const countRow = await dbGet(pool, countSql, countParams);

      res.json({ venues, total: parseInt(countRow?.total || '0', 10) });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Venue detail (public) ---
  router.get('/api/venues/:slug', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(
        pool,
        `SELECT id, slug, name, description, cuisine_tags, address, city, state, postcode,
                lat, lng, phone, email, image_url, logo_url, opening_hours,
                avg_rating, review_count
         FROM venues WHERE slug = $1 AND is_published = TRUE`,
        [req.params.slug]
      );
      if (!venue) {
        res.status(404).json({ error: 'Venue not found' });
        return;
      }

      // Get active offers for this venue
      const offers = await dbAll(
        pool,
        `SELECT id, title, description, discount_type, discount_value, offer_type,
                min_spend_cents, valid_from, valid_until
         FROM offers WHERE venue_id = $1 AND status = 'active'
         AND (valid_until IS NULL OR valid_until > NOW())
         ORDER BY created_at DESC`,
        [venue.id]
      );

      res.json({ ...venue, offers });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Venue menu (public) ---
  router.get('/api/venues/:slug/menu', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT id FROM venues WHERE slug = $1 AND is_published = TRUE', [req.params.slug]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not found' });
        return;
      }

      const categories = await dbAll(
        pool,
        `SELECT id, name, sort_order FROM menu_categories
         WHERE venue_id = $1 AND is_visible = TRUE ORDER BY sort_order`,
        [venue.id]
      );

      const items = await dbAll(
        pool,
        `SELECT mi.id, mi.category_id, mi.name, mi.description,
                COALESCE(mi.marketplace_price_cents, mi.price_cents) as price_cents,
                mi.image_url, mi.dietary_tags
         FROM menu_items mi
         WHERE mi.venue_id = $1 AND mi.is_available = TRUE AND mi.is_visible_marketplace = TRUE
         ORDER BY mi.sort_order`,
        [venue.id]
      );

      // Group items by category
      const result = categories.map((cat: any) => ({
        ...cat,
        items: items.filter((item: any) => item.category_id === cat.id),
      }));

      res.json({ categories: result });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Venue reviews (public) ---
  router.get('/api/venues/:slug/reviews', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT id FROM venues WHERE slug = $1', [req.params.slug]);
      if (!venue) {
        res.status(404).json({ error: 'Venue not found' });
        return;
      }

      const { limit = '20', offset = '0' } = req.query;
      const reviews = await dbAll(
        pool,
        `SELECT r.id, r.rating, r.comment, r.created_at,
                c.name as consumer_name
         FROM reviews r JOIN consumers c ON r.consumer_id = c.id
         WHERE r.venue_id = $1
         ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`,
        [venue.id, parseInt(limit as string, 10), parseInt(offset as string, 10)]
      );

      res.json({ reviews });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
