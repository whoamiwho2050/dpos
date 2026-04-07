/**
 * System Health API Routes
 * Monitor system health metrics and alerts
 */

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

module.exports = (db, authenticateToken, requireRole, authenticateSuperAdmin) => {
  // Get system-wide health metrics
  router.get('/api/saas/health/system', authenticateSuperAdmin, (req, res) => {
    const { hours = 24 } = req.query;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    // Get recent metrics
    db.all(`SELECT * FROM system_health_metrics 
      WHERE tenant_id IS NULL AND recorded_at >= ?
      ORDER BY recorded_at DESC
      LIMIT 100`, [since], (err, metrics) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get current system status
      db.get(`SELECT 
        COUNT(*) as total_tenants,
        SUM(CASE WHEN subscription_status = 'active' THEN 1 ELSE 0 END) as active_tenants,
        SUM(CASE WHEN subscription_status = 'trial' THEN 1 ELSE 0 END) as trial_tenants,
        SUM(CASE WHEN subscription_status = 'suspended' THEN 1 ELSE 0 END) as suspended_tenants
      FROM tenants`, (err, tenantStats) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Get active alerts
        db.all(`SELECT * FROM system_alerts 
          WHERE resolved = 0 AND tenant_id IS NULL
          ORDER BY 
            CASE severity 
              WHEN 'critical' THEN 1
              WHEN 'warning' THEN 2
              WHEN 'info' THEN 3
            END,
            created_at DESC`, (err, alerts) => {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          // Calculate database size
          const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'database.sqlite');
          let dbSize = 0;
          try {
            const stats = fs.statSync(dbPath);
            dbSize = stats.size;
          } catch (e) {
            // Database file might not exist or be in memory
          }

          res.json({
            status: alerts.some(a => a.severity === 'critical') ? 'critical' : 
                   alerts.some(a => a.severity === 'warning') ? 'warning' : 'healthy',
            tenants: tenantStats,
            metrics: metrics,
            alerts: alerts,
            database_size: dbSize,
            database_size_mb: (dbSize / 1024 / 1024).toFixed(2)
          });
        });
      });
    });
  });

  // Get health metrics per tenant
  router.get('/api/saas/health/tenants', authenticateSuperAdmin, (req, res) => {
    const { hours = 24 } = req.query;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    db.all(`SELECT 
      t.id,
      t.name,
      t.slug,
      t.plan,
      t.subscription_status,
      COUNT(DISTINCT shm.id) as metric_count,
      MAX(shm.recorded_at) as last_metric_at,
      COUNT(DISTINCT CASE WHEN shm.status = 'critical' THEN shm.id END) as critical_metrics,
      COUNT(DISTINCT CASE WHEN shm.status = 'warning' THEN shm.id END) as warning_metrics
    FROM tenants t
    LEFT JOIN system_health_metrics shm ON t.id = shm.tenant_id AND shm.recorded_at >= ?
    GROUP BY t.id
    ORDER BY critical_metrics DESC, warning_metrics DESC, t.name`, [since], (err, tenants) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(tenants || []);
    });
  });

  // Get specific tenant health
  router.get('/api/saas/health/tenants/:id', authenticateToken, requireRole('admin'), (req, res) => {
    const tenantId = req.params.id;
    const { hours = 24 } = req.query;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    // Get tenant info
    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!tenant) {
        return res.status(404).json({ error: 'Tenant not found' });
      }

      // Get health metrics
      db.all(`SELECT * FROM system_health_metrics 
        WHERE tenant_id = ? AND recorded_at >= ?
        ORDER BY recorded_at DESC`, [tenantId, since], (err, metrics) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Get alerts
        db.all(`SELECT * FROM system_alerts 
          WHERE tenant_id = ? AND resolved = 0
          ORDER BY 
            CASE severity 
              WHEN 'critical' THEN 1
              WHEN 'warning' THEN 2
              WHEN 'info' THEN 3
            END,
            created_at DESC`, [tenantId], (err, alerts) => {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          // Get usage metrics
          db.get(`SELECT 
            COUNT(*) as orders_count,
            COUNT(DISTINCT customer_id) as customers_count,
            COUNT(DISTINCT user_id) as users_count
          FROM orders
          WHERE tenant_id = ? AND created_at >= date('now', '-30 days')`, [tenantId], (err, usage) => {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            res.json({
              tenant: tenant,
              metrics: metrics || [],
              alerts: alerts || [],
              usage: usage || {},
              status: alerts.some(a => a.severity === 'critical') ? 'critical' : 
                     alerts.some(a => a.severity === 'warning') ? 'warning' : 'healthy'
            });
          });
        });
      });
    });
  });

  // Record health metric (internal use, can be called by health service)
  router.post('/api/saas/health/metrics', authenticateSuperAdmin, (req, res) => {
    const { tenant_id, metric_type, metric_value, threshold_warning, threshold_critical } = req.body;

    if (!metric_type || metric_value === undefined) {
      return res.status(400).json({ error: 'metric_type and metric_value are required' });
    }

    let status = 'healthy';
    if (threshold_critical && metric_value >= threshold_critical) {
      status = 'critical';
    } else if (threshold_warning && metric_value >= threshold_warning) {
      status = 'warning';
    }

    db.run(`INSERT INTO system_health_metrics 
      (tenant_id, metric_type, metric_value, threshold_warning, threshold_critical, status)
      VALUES (?, ?, ?, ?, ?, ?)`,
      [tenant_id || null, metric_type, metric_value, threshold_warning, threshold_critical, status],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Create alert if critical
        if (status === 'critical') {
          db.run(`INSERT INTO system_alerts 
            (tenant_id, alert_type, severity, title, message)
            VALUES (?, ?, 'critical', ?, ?)`,
            [tenant_id || null, 'health_critical', 
             `Critical: ${metric_type}`, 
             `${metric_type} is at critical level: ${metric_value}`]);
        }

        res.status(201).json({ id: this.lastID, status });
      }
    );
  });

  // Get active system alerts
  router.get('/api/saas/health/alerts', authenticateSuperAdmin, (req, res) => {
    const { tenant_id, severity, resolved } = req.query;

    let query = `SELECT 
      sa.*,
      t.name as tenant_name,
      t.slug as tenant_slug,
      u.username as resolved_by_username
    FROM system_alerts sa
    LEFT JOIN tenants t ON sa.tenant_id = t.id
    LEFT JOIN users u ON sa.resolved_by = u.id
    WHERE 1=1`;
    const params = [];

    if (tenant_id) {
      query += ` AND sa.tenant_id = ?`;
      params.push(tenant_id);
    }
    if (severity) {
      query += ` AND sa.severity = ?`;
      params.push(severity);
    }
    if (resolved !== undefined) {
      query += ` AND sa.resolved = ?`;
      params.push(resolved === 'true' ? 1 : 0);
    }

    query += ` ORDER BY 
      CASE sa.severity 
        WHEN 'critical' THEN 1
        WHEN 'warning' THEN 2
        WHEN 'info' THEN 3
      END,
      sa.created_at DESC`;

    db.all(query, params, (err, alerts) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(alerts || []);
    });
  });

  // Resolve alert
  router.post('/api/saas/health/alerts/:id/resolve', authenticateSuperAdmin, (req, res) => {
    const alertId = req.params.id;
    const adminId = req.superAdmin?.id;

    db.run(`UPDATE system_alerts 
      SET resolved = 1, 
          resolved_at = CURRENT_TIMESTAMP,
          resolved_by = ?
      WHERE id = ?`,
      [adminId, alertId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Alert not found' });
        }

        res.json({ message: 'Alert resolved successfully' });
      }
    );
  });

  return router;
};
