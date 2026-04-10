import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { requireAdmin, signVendorToken } from '../middleware/auth';
import { getAuditLog } from '../services/auditService';

export default function adminRoutes(pool: Pool) {
  const router = Router();
  router.use('/api/admin', requireAdmin);

  // --- List venues ---
  router.get('/api/admin/venues', async (req: Request, res: Response) => {
    try {
      const { status, search, tkawa_tenant_id, vendor_type, limit = '50', offset = '0' } = req.query;

      // Build WHERE clause shared by list and count queries
      let where = ' WHERE 1=1';
      const filterParams: any[] = [];
      let idx = 1;

      if (status === 'published') { where += ' AND v.is_published = TRUE'; }
      if (status === 'unpublished') { where += ' AND v.is_published = FALSE'; }
      if (tkawa_tenant_id) {
        where += ` AND v.tkawa_tenant_id = $${idx++}`;
        filterParams.push(parseInt(tkawa_tenant_id as string, 10));
      }
      if (vendor_type === 'pos') { where += ' AND v.is_tkawa_pos = TRUE'; }
      if (vendor_type === 'standalone') { where += ' AND v.is_tkawa_pos = FALSE'; }
      if (search) {
        where += ` AND (LOWER(v.name) LIKE $${idx} OR LOWER(v.city) LIKE $${idx})`;
        filterParams.push(`%${(search as string).toLowerCase()}%`);
        idx++;
      }

      const listParams = [...filterParams, parseInt(limit as string, 10), parseInt(offset as string, 10)];
      const sql = `SELECT v.*,
                          vt.trust_score, vt.abn_verified,
                          COUNT(DISTINCT o.id) FILTER (WHERE o.status = 'active') as active_offer_count,
                          COUNT(DISTINCT o.id) as offer_count,
                          COUNT(DISTINCT r.id) as redemption_count
                   FROM venues v
                   LEFT JOIN venue_trust vt ON v.id = vt.venue_id
                   LEFT JOIN offers o ON o.venue_id = v.id
                   LEFT JOIN redemptions r ON r.venue_id = v.id
                   ${where}
                   GROUP BY v.id, vt.trust_score, vt.abn_verified
                   ORDER BY v.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`;

      const [venues, total] = await Promise.all([
        dbAll(pool, sql, listParams),
        dbGet(pool, `SELECT COUNT(*) as cnt FROM venues v ${where}`, filterParams),
      ]);
      res.json({ venues, total: parseInt(total?.cnt || '0', 10) });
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

  // --- Venue detail with stats ---
  router.get('/api/admin/venues/:id', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool,
        `SELECT v.*, vt.trust_score, vt.abn_verified
         FROM venues v LEFT JOIN venue_trust vt ON v.id = vt.venue_id
         WHERE v.id = $1`, [req.params.id]);
      if (!venue) { res.status(404).json({ error: 'Venue not found' }); return; }
      const [offers, stats, team] = await Promise.all([
        dbAll(pool, 'SELECT id, title, discount_type, discount_value, status, created_at FROM offers WHERE venue_id = $1 ORDER BY created_at DESC LIMIT 20', [venue.id]),
        dbGet(pool, `SELECT COUNT(*) as total_redemptions, COALESCE(SUM(bill_amount_cents), 0) as total_revenue FROM redemptions WHERE venue_id = $1`, [venue.id]),
        dbAll(pool, 'SELECT id, name, email, role, created_at FROM vendor_users WHERE venue_id = $1', [venue.id]),
      ]);
      res.json({ venue, offers, stats, team });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // --- Link TKawa tenant to venue ---
  router.put('/api/admin/venues/:id/link-tenant', async (req: Request, res: Response) => {
    const { tkawa_tenant_id } = req.body;
    if (!tkawa_tenant_id) { res.status(400).json({ error: 'tkawa_tenant_id is required' }); return; }
    try {
      const existing = await dbGet(pool, 'SELECT id, name FROM venues WHERE tkawa_tenant_id = $1 AND id != $2', [tkawa_tenant_id, req.params.id]);
      if (existing) { res.status(409).json({ error: `Tenant already linked to venue "${existing.name}" (id: ${existing.id})` }); return; }
      await dbRun(pool, 'UPDATE venues SET tkawa_tenant_id = $1, is_tkawa_pos = TRUE, updated_at = NOW() WHERE id = $2', [tkawa_tenant_id, req.params.id]);
      await dbRun(pool, `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id, metadata) VALUES ('admin', $1, 'venue_linked', 'venue', $2, $3)`,
        [req.adminUser!.id, req.params.id, JSON.stringify({ tkawa_tenant_id })]);
      res.json({ success: true });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // --- Unlink TKawa tenant from venue ---
  router.put('/api/admin/venues/:id/unlink-tenant', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT tkawa_tenant_id FROM venues WHERE id = $1', [req.params.id]);
      await dbRun(pool, 'UPDATE venues SET tkawa_tenant_id = NULL, is_tkawa_pos = FALSE, updated_at = NOW() WHERE id = $1', [req.params.id]);
      await dbRun(pool, `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id, metadata) VALUES ('admin', $1, 'venue_unlinked', 'venue', $2, $3)`,
        [req.adminUser!.id, req.params.id, JSON.stringify({ previous_tenant_id: venue?.tkawa_tenant_id })]);
      res.json({ success: true });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // --- Impersonate venue (returns a vendor JWT for that venue) ---
  router.post('/api/admin/venues/:id/impersonate', async (req: Request, res: Response) => {
    try {
      const venue = await dbGet(pool, 'SELECT id, name FROM venues WHERE id = $1', [req.params.id]);
      if (!venue) { res.status(404).json({ error: 'Venue not found' }); return; }
      let vendorUser = await dbGet(pool, `SELECT id, email FROM vendor_users WHERE venue_id = $1 AND role = 'owner' LIMIT 1`, [venue.id]);
      if (!vendorUser) {
        const email = `admin-impersonate-${venue.id}@tkawa.internal`;
        await dbRun(pool,
          `INSERT INTO vendor_users (venue_id, email, password_hash, role, name) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO UPDATE SET venue_id = $1`,
          [venue.id, email, 'admin-impersonation', 'owner', venue.name]);
        vendorUser = await dbGet(pool, 'SELECT id, email FROM vendor_users WHERE email = $1', [email]);
        if (!vendorUser) { res.status(500).json({ error: 'Failed to create vendor user' }); return; }
      }
      const token = signVendorToken({ id: vendorUser.id, email: vendorUser.email, venue_id: venue.id, role: 'owner' });
      await dbRun(pool, `INSERT INTO audit_log (actor_type, actor_id, action, resource_type, resource_id) VALUES ('admin', $1, 'impersonation_started', 'venue', $2)`,
        [req.adminUser!.id, req.params.id]);
      res.json({ token, venue_name: venue.name });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  return router;
}
