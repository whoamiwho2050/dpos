/**
 * Analytics API Routes
 * Revenue, usage, growth, and churn analytics
 */

const express = require('express');
const router = express.Router();
const authenticateSuperAdmin = require('../middleware/superAdminAuth');

module.exports = (db, authenticateToken, requireRole, authenticateSuperAdmin) => {
  // Get revenue analytics
  router.get('/api/saas/analytics/revenue', authenticateSuperAdmin, (req, res) => {
    const { period = 'month', months = 12 } = req.query;

    // Get subscription revenue
    db.all(`SELECT 
      DATE(sub.current_period_start) as period_start,
      sub.plan,
      COUNT(*) as tenant_count,
      SUM(sub.amount) as revenue
    FROM subscriptions sub
    WHERE sub.status = 'active' 
      AND sub.current_period_start >= date('now', '-' || ? || ' months')
    GROUP BY DATE(sub.current_period_start), sub.plan
    ORDER BY period_start DESC`, [months], (err, subscriptionData) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Calculate MRR (Monthly Recurring Revenue)
      db.get(`SELECT 
        SUM(CASE WHEN plan = 'basic' THEN 29
                 WHEN plan = 'pro' THEN 79
                 WHEN plan = 'enterprise' THEN 299
                 ELSE 0 END) as mrr
      FROM tenants
      WHERE subscription_status = 'active'`, (err, mrrData) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Calculate ARR (Annual Recurring Revenue)
        const arr = (mrrData.mrr || 0) * 12;

        // Get revenue by plan
        db.all(`SELECT 
          plan,
          COUNT(*) as count,
          SUM(CASE WHEN plan = 'basic' THEN 29
                   WHEN plan = 'pro' THEN 79
                   WHEN plan = 'enterprise' THEN 299
                   ELSE 0 END) as monthly_revenue
        FROM tenants
        WHERE subscription_status = 'active'
        GROUP BY plan`, (err, planRevenue) => {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          res.json({
            mrr: mrrData.mrr || 0,
            arr: arr,
            by_plan: planRevenue || [],
            trends: subscriptionData || []
          });
        });
      });
    });
  });

  // Get usage trends across tenants
  router.get('/api/saas/analytics/usage', authenticateSuperAdmin, (req, res) => {
    const { period = 'month', months = 6 } = req.query;

    db.all(`SELECT 
      DATE(created_at) as date,
      COUNT(*) as orders_count,
      COUNT(DISTINCT tenant_id) as active_tenants,
      SUM(total_amount) as total_revenue
    FROM orders
    WHERE created_at >= date('now', '-' || ? || ' months')
    GROUP BY DATE(created_at)
    ORDER BY date DESC`, [months], (err, usageData) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get usage by tenant
      db.all(`SELECT 
        t.id,
        t.name,
        t.plan,
        COUNT(o.id) as orders_count,
        SUM(o.total_amount) as revenue,
        COUNT(DISTINCT DATE(o.created_at)) as active_days
      FROM tenants t
      LEFT JOIN orders o ON t.id = o.tenant_id 
        AND o.created_at >= date('now', '-' || ? || ' months')
      WHERE t.subscription_status = 'active'
      GROUP BY t.id
      ORDER BY orders_count DESC
      LIMIT 20`, [months], (err, tenantUsage) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        res.json({
          trends: usageData || [],
          top_tenants: tenantUsage || []
        });
      });
    });
  });

  // Get tenant growth metrics
  router.get('/api/saas/analytics/tenants/growth', authenticateSuperAdmin, (req, res) => {
    const { months = 12 } = req.query;

    db.all(`SELECT 
      DATE(created_at) as date,
      COUNT(*) as new_tenants,
      SUM(CASE WHEN subscription_status = 'active' THEN 1 ELSE 0 END) as active_count,
      SUM(CASE WHEN subscription_status = 'trial' THEN 1 ELSE 0 END) as trial_count
    FROM tenants
    WHERE created_at >= date('now', '-' || ? || ' months')
    GROUP BY DATE(created_at)
    ORDER BY date DESC`, [months], (err, growthData) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get current totals
      db.get(`SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN subscription_status = 'active' THEN 1 ELSE 0 END) as active,
        SUM(CASE WHEN subscription_status = 'trial' THEN 1 ELSE 0 END) as trial,
        SUM(CASE WHEN subscription_status = 'suspended' THEN 1 ELSE 0 END) as suspended
      FROM tenants`, (err, totals) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        res.json({
          trends: growthData || [],
          current: totals || {}
        });
      });
    });
  });

  // Get churn analysis
  router.get('/api/saas/analytics/churn', authenticateSuperAdmin, (req, res) => {
    const { months = 12 } = req.query;

    // Get churned tenants (suspended or cancelled)
    db.all(`SELECT 
      DATE(updated_at) as churn_date,
      COUNT(*) as churned_count,
      plan
    FROM tenants
    WHERE (subscription_status = 'suspended' OR subscription_status = 'cancelled')
      AND updated_at >= date('now', '-' || ? || ' months')
    GROUP BY DATE(updated_at), plan
    ORDER BY churn_date DESC`, [months], (err, churnData) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get trial expiration churn
      db.all(`SELECT 
        DATE(trial_ends_at) as expiration_date,
        COUNT(*) as expired_count,
        SUM(CASE WHEN subscription_status = 'active' THEN 1 ELSE 0 END) as converted,
        SUM(CASE WHEN subscription_status = 'suspended' THEN 1 ELSE 0 END) as churned
      FROM tenants
      WHERE trial_ends_at >= date('now', '-' || ? || ' months')
        AND trial_ends_at <= date('now')
      GROUP BY DATE(trial_ends_at)
      ORDER BY expiration_date DESC`, [months], (err, trialChurn) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Calculate churn rate
        db.get(`SELECT 
          COUNT(*) as total_active,
          SUM(CASE WHEN subscription_status = 'suspended' OR subscription_status = 'cancelled' THEN 1 ELSE 0 END) as total_churned
        FROM tenants
        WHERE created_at >= date('now', '-' || ? || ' months')`, [months], (err, churnRate) => {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          const total = churnRate.total_active || 0;
          const churned = churnRate.total_churned || 0;
          const churnRatePercent = total > 0 ? ((churned / total) * 100).toFixed(2) : 0;

          res.json({
            churn_trends: churnData || [],
            trial_expirations: trialChurn || [],
            churn_rate: parseFloat(churnRatePercent),
            total_active: total,
            total_churned: churned
          });
        });
      });
    });
  });

  // Get system health trends
  router.get('/api/saas/analytics/health', authenticateToken, requireRole('admin'), (req, res) => {
    const { days = 30 } = req.query;

    db.all(`SELECT 
      DATE(recorded_at) as date,
      metric_type,
      AVG(metric_value) as avg_value,
      MAX(metric_value) as max_value,
      MIN(metric_value) as min_value,
      COUNT(*) as sample_count
    FROM system_health_metrics
    WHERE recorded_at >= date('now', '-' || ? || ' days')
    GROUP BY DATE(recorded_at), metric_type
    ORDER BY date DESC, metric_type`, [days], (err, healthData) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get alert trends
      db.all(`SELECT 
        DATE(created_at) as date,
        alert_type,
        severity,
        COUNT(*) as alert_count
      FROM system_alerts
      WHERE created_at >= date('now', '-' || ? || ' days')
      GROUP BY DATE(created_at), alert_type, severity
      ORDER BY date DESC`, [days], (err, alertData) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        res.json({
          metrics: healthData || [],
          alerts: alertData || []
        });
      });
    });
  });

  return router;
};
