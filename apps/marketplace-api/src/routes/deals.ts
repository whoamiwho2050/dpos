import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbAll } from '../db/helpers';

export default function dealRoutes(pool: Pool) {
  const router = Router();

  // --- Nearby deals (public) — must be registered before /api/deals to avoid :slug conflict ---
  router.get('/api/deals/nearby', async (req: Request, res: Response) => {
    const { lat, lng, radius = '10' } = req.query;
    if (!lat || !lng) {
      res.status(400).json({ error: 'lat and lng are required' });
      return;
    }
    try {
      const deals = await dbAll(
        pool,
        `SELECT o.id, o.title, o.description, o.discount_type, o.discount_value,
                o.offer_type, o.min_spend_cents,
                v.id as venue_id, v.slug, v.name as venue_name, v.image_url as venue_image,
                v.city, v.lat, v.lng, v.avg_rating,
                (6371 * acos(
                  cos(radians($1)) * cos(radians(v.lat)) *
                  cos(radians(v.lng) - radians($2)) +
                  sin(radians($1)) * sin(radians(v.lat))
                )) as distance_km
         FROM offers o
         JOIN venues v ON o.venue_id = v.id
         WHERE o.status = 'active' AND v.is_published = TRUE
         AND v.lat IS NOT NULL AND v.lng IS NOT NULL
         AND (o.valid_until IS NULL OR o.valid_until > NOW())
         AND (6371 * acos(
           cos(radians($1)) * cos(radians(v.lat)) *
           cos(radians(v.lng) - radians($2)) +
           sin(radians($1)) * sin(radians(v.lat))
         )) <= $3
         ORDER BY distance_km ASC
         LIMIT 50`,
        [parseFloat(lat as string), parseFloat(lng as string), parseFloat(radius as string)]
      );
      res.json({ deals });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Browse deals (public) ---
  router.get('/api/deals', async (req: Request, res: Response) => {
    try {
      const { city, cuisine, offer_type, limit = '20', offset = '0' } = req.query;
      let sql = `SELECT o.id, o.title, o.description, o.discount_type, o.discount_value,
                        o.offer_type, o.min_spend_cents, o.valid_from, o.valid_until,
                        v.id as venue_id, v.slug, v.name as venue_name, v.image_url as venue_image,
                        v.city, v.cuisine_tags, v.avg_rating
                 FROM offers o
                 JOIN venues v ON o.venue_id = v.id
                 WHERE o.status = 'active' AND v.is_published = TRUE
                 AND (o.valid_until IS NULL OR o.valid_until > NOW())`;
      const params: any[] = [];
      let paramIdx = 1;

      if (city) {
        sql += ` AND LOWER(v.city) = LOWER($${paramIdx++})`;
        params.push(city);
      }
      if (cuisine) {
        sql += ` AND $${paramIdx++} = ANY(v.cuisine_tags)`;
        params.push(cuisine);
      }
      if (offer_type) {
        sql += ` AND o.offer_type IN ($${paramIdx++}, 'both')`;
        params.push(offer_type);
      }

      sql += ` ORDER BY o.created_at DESC LIMIT $${paramIdx++} OFFSET $${paramIdx++}`;
      params.push(parseInt(limit as string, 10), parseInt(offset as string, 10));

      const deals = await dbAll(pool, sql, params);
      res.json({ deals });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
