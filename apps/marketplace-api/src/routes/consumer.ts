import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { authenticateToken, requireConsumer } from '../middleware/auth';
import { validateOfferForClaiming, generateQrToken, generateShortCode } from '../services/offerService';
import { checkClaimAbuse } from '../services/fraudDetectionService';
import { isConsumerRestricted } from '../services/trustService';
import { log as auditLog } from '../services/auditService';

export default function consumerRoutes(pool: Pool) {
  const router = Router();

  // --- Claim a deal ---
  router.post('/api/deals/:id/claim', authenticateToken, requireConsumer, async (req: Request, res: Response) => {
    const offerId = parseInt(req.params.id as string, 10);
    const consumerId = req.consumer!.id;
    const { timeslot_id } = req.body;

    try {
      // Trust score gate — blocks if restricted
      const restricted = await isConsumerRestricted(pool, consumerId);
      if (restricted) {
        return res.status(403).json({ error: 'Account is restricted from claiming deals' });
      }

      // Abuse check — may also flag high no-show rate (non-blocking aside from trust gate)
      const abuseCheck = await checkClaimAbuse(pool, consumerId);
      if (abuseCheck.reasons.includes('consumer_restricted') || abuseCheck.reasons.includes('trust_score_below_threshold')) {
        return res.status(403).json({ error: 'Account is restricted from claiming deals', reasons: abuseCheck.reasons });
      }

      const validation = await validateOfferForClaiming(pool, offerId, consumerId);
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const qrToken = generateQrToken();
      const shortCode = generateShortCode();
      const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000); // 4 hours

      const result = await dbRun(
        pool,
        `INSERT INTO claimed_offers (offer_id, consumer_id, timeslot_id, qr_token, short_code, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'claimed', $6) RETURNING id`,
        [offerId, consumerId, timeslot_id || null, qrToken, shortCode, expiresAt]
      );

      const claim = await dbGet(pool, 'SELECT * FROM claimed_offers WHERE id = $1', [result.lastId]);

      // Audit log — fire-and-forget
      auditLog(
        pool, 'consumer', consumerId, 'deal_claimed', 'claimed_offer', result.lastId ?? null,
        { offer_id: offerId, timeslot_id: timeslot_id || null },
        req.ip,
        req.headers['x-device-fingerprint'] as string | undefined
      ).catch(() => {});

      res.status(201).json({ claim });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- My deals ---
  router.get('/api/my-deals', requireConsumer, async (req: Request, res: Response) => {
    try {
      const { status } = req.query;
      let sql = `SELECT co.*, o.title as offer_title, o.discount_type, o.discount_value,
                        o.offer_type, v.name as venue_name, v.slug as venue_slug, v.image_url as venue_image
                 FROM claimed_offers co
                 JOIN offers o ON co.offer_id = o.id
                 JOIN venues v ON o.venue_id = v.id
                 WHERE co.consumer_id = $1`;
      const params: any[] = [req.consumer!.id];

      if (status) {
        sql += ` AND co.status = $2`;
        params.push(status);
      }
      sql += ' ORDER BY co.claimed_at DESC';

      const claims = await dbAll(pool, sql, params);
      res.json({ claims });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Cancel a claim ---
  router.delete('/api/my-deals/:id/cancel', requireConsumer, async (req: Request, res: Response) => {
    try {
      const claim = await dbGet(
        pool,
        `SELECT * FROM claimed_offers WHERE id = $1 AND consumer_id = $2`,
        [req.params.id, req.consumer!.id]
      );
      if (!claim) {
        return res.status(404).json({ error: 'Claim not found' });
      }
      if (claim.status !== 'claimed') {
        return res.status(400).json({ error: 'Can only cancel active claims' });
      }
      await dbRun(
        pool,
        `UPDATE claimed_offers SET status = 'cancelled' WHERE id = $1`,
        [req.params.id]
      );
      res.json({ status: 'cancelled' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Favourites ---
  router.post('/api/favourites/:venueId', requireConsumer, async (req: Request, res: Response) => {
    try {
      await dbRun(
        pool,
        `INSERT INTO favourites (consumer_id, venue_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [req.consumer!.id, req.params.venueId]
      );
      res.status(201).json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/api/favourites/:venueId', requireConsumer, async (req: Request, res: Response) => {
    try {
      await dbRun(
        pool,
        'DELETE FROM favourites WHERE consumer_id = $1 AND venue_id = $2',
        [req.consumer!.id, req.params.venueId]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/api/favourites', requireConsumer, async (req: Request, res: Response) => {
    try {
      const venues = await dbAll(
        pool,
        `SELECT v.id, v.slug, v.name, v.image_url, v.city, v.avg_rating, v.cuisine_tags
         FROM favourites f JOIN venues v ON f.venue_id = v.id
         WHERE f.consumer_id = $1 ORDER BY f.created_at DESC`,
        [req.consumer!.id]
      );
      res.json({ venues });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Reviews ---
  router.post('/api/reviews', requireConsumer, async (req: Request, res: Response) => {
    const { venue_id, redemption_id, rating, comment } = req.body;
    if (!venue_id || !rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'venue_id and rating (1-5) are required' });
    }
    try {
      // Verify redemption if provided
      if (redemption_id) {
        const redemption = await dbGet(
          pool,
          'SELECT id FROM redemptions WHERE id = $1 AND consumer_id = $2',
          [redemption_id, req.consumer!.id]
        );
        if (!redemption) {
          return res.status(400).json({ error: 'Invalid redemption' });
        }
      }

      const result = await dbRun(
        pool,
        `INSERT INTO reviews (consumer_id, venue_id, redemption_id, rating, comment)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [req.consumer!.id, venue_id, redemption_id || null, rating, comment || null]
      );

      // Update venue rating
      await dbRun(
        pool,
        `UPDATE venues SET
           avg_rating = (SELECT COALESCE(AVG(rating), 0) FROM reviews WHERE venue_id = $1),
           review_count = (SELECT COUNT(*) FROM reviews WHERE venue_id = $1)
         WHERE id = $1`,
        [venue_id]
      );

      res.status(201).json({ id: result.lastId });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Notifications ---
  router.get('/api/notifications', requireConsumer, async (req: Request, res: Response) => {
    try {
      const notifications = await dbAll(
        pool,
        `SELECT id, type, title, body, data, sent_at, read_at
         FROM push_notifications WHERE consumer_id = $1
         ORDER BY sent_at DESC LIMIT 50`,
        [req.consumer!.id]
      );
      res.json({ notifications });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/api/notifications/:id/read', requireConsumer, async (req: Request, res: Response) => {
    try {
      await dbRun(
        pool,
        `UPDATE push_notifications SET read_at = NOW() WHERE id = $1 AND consumer_id = $2`,
        [req.params.id, req.consumer!.id]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Loyalty ---
  router.get('/api/loyalty', requireConsumer, async (req: Request, res: Response) => {
    try {
      const loyalty = await dbGet(
        pool,
        'SELECT points_balance, lifetime_points FROM loyalty_points WHERE consumer_id = $1',
        [req.consumer!.id]
      );
      const transactions = await dbAll(
        pool,
        `SELECT lt.type, lt.points, lt.source, lt.created_at
         FROM loyalty_transactions lt JOIN loyalty_points lp ON lt.loyalty_id = lp.id
         WHERE lp.consumer_id = $1 ORDER BY lt.created_at DESC LIMIT 20`,
        [req.consumer!.id]
      );
      res.json({ ...loyalty, transactions });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Referral ---
  router.get('/api/referral', requireConsumer, async (req: Request, res: Response) => {
    try {
      const referral = await dbGet(
        pool,
        'SELECT code, uses_count, reward_points_per_use FROM referral_codes WHERE consumer_id = $1',
        [req.consumer!.id]
      );
      res.json(referral || { code: null, uses_count: 0 });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
