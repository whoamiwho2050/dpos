import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { requireAdmin } from '../middleware/auth';
import { getAuditLog } from '../services/auditService';

export default function adminRoutes(pool: Pool) {
  const router = Router();
  router.use(requireAdmin);

  // --- List venues ---
  router.get('/api/admin/venues', async (req: Request, res: Response) => {
    try {
      const { status, search, limit = '20', offset = '0' } = req.query;
      let sql = 'SELECT v.*, vt.trust_score, vt.abn_verified FROM venues v LEFT JOIN venue_trust vt ON v.id = vt.venue_id WHERE 1=1';
      const params: any[] = [];
      let idx = 1;

      if (status === 'published') { sql += ' AND v.is_published = TRUE'; }
      if (status === 'unpublished') { sql += ' AND v.is_published = FALSE'; }
      if (search) {
        sql += ` AND LOWER(v.name) LIKE $${idx++}`;
        params.push(`%${(search as string).toLowerCase()}%`);
      }
      sql += ` ORDER BY v.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`;
      params.push(parseInt(limit as string, 10), parseInt(offset as string, 10));

      const venues = await dbAll(pool, sql, params);
      res.json({ venues });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Approve venue ---
  router.put('/api/admin/venues/:id/approve', async (req: Request, res: Response) => {
    try {
      await dbRun(pool, 'UPDATE venues SET is_published = TRUE, updated_at = NOW() WHERE id = $1', [req.params.id]);
      await dbRun(pool, 'UPDATE venue_trust SET verified_at = NOW() WHERE venue_id = $1', [req.params.id]);
      await dbRun(pool,
        `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id) VALUES ('admin', $1, 'venue_approved', 'venue', $2)`,
        [req.adminUser!.id, req.params.id]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Suspend venue ---
  router.put('/api/admin/venues/:id/suspend', async (req: Request, res: Response) => {
    try {
      await dbRun(pool, 'UPDATE venues SET is_published = FALSE, updated_at = NOW() WHERE id = $1', [req.params.id]);
      await dbRun(pool,
        `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id, metadata) VALUES ('admin', $1, 'venue_suspended', 'venue', $2, $3)`,
        [req.adminUser!.id, req.params.id, JSON.stringify({ reason: req.body.reason || '' })]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Platform analytics ---
  router.get('/api/admin/analytics', async (_req: Request, res: Response) => {
    try {
      const [venues, consumers, redemptions, revenue] = await Promise.all([
        dbGet(pool, 'SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE is_published) as published FROM venues'),
        dbGet(pool, 'SELECT COUNT(*) as total FROM consumers'),
        dbGet(pool, 'SELECT COUNT(*) as total FROM redemptions'),
        dbGet(pool, 'SELECT COALESCE(SUM(bill_amount_cents), 0) as total FROM redemptions'),
      ]);
      res.json({
        venues: { total: parseInt(venues?.total || '0', 10), published: parseInt(venues?.published || '0', 10) },
        consumers: parseInt(consumers?.total || '0', 10),
        total_redemptions: parseInt(redemptions?.total || '0', 10),
        total_revenue_cents: parseInt(revenue?.total || '0', 10),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Subscription management ---
  router.get('/api/admin/subscriptions', async (_req: Request, res: Response) => {
    try {
      const subs = await dbAll(pool,
        `SELECT vs.*, v.name as venue_name, v.slug FROM venue_subscriptions vs JOIN venues v ON vs.venue_id = v.id ORDER BY vs.created_at DESC`
      );
      res.json({ subscriptions: subs });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Consumer management ---
  router.get('/api/admin/consumers', async (req: Request, res: Response) => {
    try {
      const { limit = '20', offset = '0' } = req.query;
      const consumers = await dbAll(pool,
        `SELECT c.id, c.email, c.name, c.phone, c.created_at, ct.trust_score, ct.no_show_count, ct.chargeback_count
         FROM consumers c LEFT JOIN consumer_trust ct ON c.id = ct.consumer_id
         ORDER BY c.created_at DESC LIMIT $1 OFFSET $2`,
        [parseInt(limit as string, 10), parseInt(offset as string, 10)]
      );
      res.json({ consumers });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Audit log ---
  router.get('/api/admin/audit-log', async (req: Request, res: Response) => {
    try {
      const {
        actor_type, actor_id, action, resource_type, resource_id,
        limit = '50', offset = '0',
      } = req.query;

      const result = await getAuditLog(pool, {
        actorType: actor_type as any,
        actorId: actor_id ? parseInt(actor_id as string, 10) : undefined,
        action: action as string | undefined,
        resourceType: resource_type as string | undefined,
        resourceId: resource_id ? parseInt(resource_id as string, 10) : undefined,
        limit: parseInt(limit as string, 10),
        offset: parseInt(offset as string, 10),
      });

      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Fraud alerts ---
  // Returns flagged consumers, flagged venues, and recent anomaly audit entries.
  router.get('/api/admin/fraud-alerts', async (_req: Request, res: Response) => {
    try {
      const [flaggedConsumers, flaggedVenues, recentAnomalies] = await Promise.all([
        dbAll(pool,
          `SELECT c.id, c.email, c.name, ct.trust_score, ct.flags, ct.no_show_count, ct.chargeback_count, ct.restricted_until
           FROM consumer_trust ct JOIN consumers c ON ct.consumer_id = c.id
           WHERE array_length(ct.flags, 1) > 0 OR ct.trust_score < 50
           ORDER BY ct.trust_score ASC LIMIT 50`
        ),
        dbAll(pool,
          `SELECT v.id, v.name, v.slug, vt.trust_score, vt.flags, vt.suspended_until, vt.abn_verified
           FROM venue_trust vt JOIN venues v ON vt.venue_id = v.id
           WHERE array_length(vt.flags, 1) > 0 OR vt.suspended_until > NOW()
           ORDER BY vt.trust_score ASC LIMIT 50`
        ),
        dbAll(pool,
          `SELECT * FROM audit_log
           WHERE action IN ('multi_account_signal', 'redemption_anomaly_flagged')
           ORDER BY created_at DESC LIMIT 100`
        ),
      ]);

      res.json({ flagged_consumers: flaggedConsumers, flagged_venues: flaggedVenues, recent_anomalies: recentAnomalies });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
