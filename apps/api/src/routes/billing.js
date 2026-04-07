/**
 * Super Admin billing overview — aggregates tenants + subscriptions (DB + optional Stripe).
 */

const express = require('express');
const router = express.Router();

module.exports = (db, authenticateSuperAdmin) => {
  router.get('/api/saas/billing/overview', authenticateSuperAdmin, (req, res) => {
    const out = {
      mrr_estimate: 0,
      arr_estimate: 0,
      tenants_by_status: {},
      tenants_by_plan: {},
      subscription_rows: 0,
      past_due_tenants: [],
      trial_expiring_soon: [],
      stripe_configured: !!process.env.STRIPE_SECRET_KEY,
    };

    db.get(
      `SELECT COALESCE(SUM(amount), 0) as mrr FROM subscriptions 
       WHERE status IN ('active', 'trialing')`,
      [],
      (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        const mrr = Number(row?.mrr || 0);
        out.mrr_estimate = mrr;
        out.arr_estimate = mrr * 12;

        db.all(
          `SELECT subscription_status as st, COUNT(*) as c FROM tenants GROUP BY subscription_status`,
          [],
          (e2, statusRows) => {
            if (e2) return res.status(500).json({ error: e2.message });
            (statusRows || []).forEach((r) => {
              out.tenants_by_status[r.st || 'unknown'] = r.c;
            });

            db.all(
              `SELECT plan, COUNT(*) as c FROM tenants GROUP BY plan`,
              [],
              (e3, planRows) => {
                if (e3) return res.status(500).json({ error: e3.message });
                (planRows || []).forEach((r) => {
                  out.tenants_by_plan[r.plan || 'basic'] = r.c;
                });

                db.get(`SELECT COUNT(*) as n FROM subscriptions`, [], (e4, subN) => {
                  if (e4) return res.status(500).json({ error: e4.message });
                  out.subscription_rows = subN?.n || 0;

                  db.all(
                    `SELECT t.id, t.name, t.slug, t.plan, t.subscription_status, s.status as sub_status, s.amount
                     FROM tenants t
                     INNER JOIN subscriptions s ON s.tenant_id = t.id
                     WHERE s.status IN ('past_due', 'unpaid', 'incomplete')
                     ORDER BY t.name
                     LIMIT 50`,
                    [],
                    (e5, pastDue) => {
                      if (e5) return res.status(500).json({ error: e5.message });
                      out.past_due_tenants = pastDue || [];

                      const soon = new Date();
                      soon.setDate(soon.getDate() + 7);
                      db.all(
                        `SELECT id, name, slug, trial_ends_at, plan FROM tenants 
                         WHERE subscription_status = 'trial' AND trial_ends_at IS NOT NULL 
                         AND date(trial_ends_at) <= date(?) AND date(trial_ends_at) >= date('now')
                         ORDER BY trial_ends_at ASC LIMIT 30`,
                        [soon.toISOString()],
                        (e6, trials) => {
                          if (e6) return res.status(500).json({ error: e6.message });
                          out.trial_expiring_soon = trials || [];
                          res.json(out);
                        }
                      );
                    }
                  );
                });
              }
            );
          }
        );
      }
    );
  });

  return router;
};
