/**
 * Alert Service
 * Manage system alerts and notifications
 */

class AlertService {
  constructor(db, notificationService = null) {
    this.db = db;
    this.notificationService = notificationService;
  }

  /**
   * Create an alert
   */
  async createAlert(tenantId, alertType, severity, title, message) {
    return new Promise((resolve, reject) => {
      // Check if similar unresolved alert exists
      this.db.get(`SELECT id FROM system_alerts 
        WHERE tenant_id ${tenantId ? '= ?' : 'IS NULL'}
          AND alert_type = ?
          AND resolved = 0
        LIMIT 1`,
        tenantId ? [tenantId, alertType] : [alertType],
        (err, existing) => {
          if (err) {
            return reject(err);
          }

          // Don't create duplicate alerts
          if (existing) {
            return resolve(existing.id);
          }

          this.db.run(`INSERT INTO system_alerts 
            (tenant_id, alert_type, severity, title, message)
            VALUES (?, ?, ?, ?, ?)`,
            [tenantId, alertType, severity, title, message],
            async (err, result) => {
              if (err) {
                return reject(err);
              }

              const alertId = result.lastID;

              // Send notification for critical alerts
              if (severity === 'critical' && this.notificationService) {
                await this.notifyAdmins(alertId, tenantId, title, message);
              }

              resolve(alertId);
            }
          );
        }
      );
    });
  }

  /**
   * Resolve an alert
   */
  async resolveAlert(alertId, resolvedBy) {
    return new Promise((resolve, reject) => {
      this.db.run(`UPDATE system_alerts 
        SET resolved = 1, 
            resolved_at = CURRENT_TIMESTAMP,
            resolved_by = ?
        WHERE id = ?`,
        [resolvedBy, alertId],
        function(err) {
          if (err) {
            return reject(err);
          }
          if (this.changes === 0) {
            return reject(new Error('Alert not found'));
          }
          resolve();
        }
      );
    });
  }

  /**
   * Auto-resolve alerts when conditions normalize
   */
  async autoResolveAlert(tenantId, alertType) {
    return new Promise((resolve, reject) => {
      this.db.run(`UPDATE system_alerts 
        SET resolved = 1, 
            resolved_at = CURRENT_TIMESTAMP
        WHERE tenant_id ${tenantId ? '= ?' : 'IS NULL'}
          AND alert_type = ?
          AND resolved = 0`,
        tenantId ? [tenantId, alertType] : [alertType],
        function(err) {
          if (err) {
            return reject(err);
          }
          resolve(this.changes);
        }
      );
    });
  }

  /**
   * Get active alerts for a tenant or system-wide
   */
  async getActiveAlerts(tenantId = null) {
    return new Promise((resolve, reject) => {
      const query = tenantId
        ? `SELECT * FROM system_alerts WHERE tenant_id = ? AND resolved = 0 ORDER BY 
            CASE severity 
              WHEN 'critical' THEN 1
              WHEN 'warning' THEN 2
              WHEN 'info' THEN 3
            END,
            created_at DESC`
        : `SELECT * FROM system_alerts WHERE tenant_id IS NULL AND resolved = 0 ORDER BY 
            CASE severity 
              WHEN 'critical' THEN 1
              WHEN 'warning' THEN 2
              WHEN 'info' THEN 3
            END,
            created_at DESC`;

      const params = tenantId ? [tenantId] : [];

      this.db.all(query, params, (err, alerts) => {
        if (err) {
          return reject(err);
        }
        resolve(alerts || []);
      });
    });
  }

  /**
   * Notify super admins about critical alerts
   */
  async notifyAdmins(alertId, tenantId, title, message) {
    if (!this.notificationService) {
      return;
    }

    // Get all super admin users
    this.db.all(`SELECT email, username FROM users WHERE role = 'admin'`, 
      async (err, admins) => {
        if (err || !admins || admins.length === 0) {
          return;
        }

        // Get tenant name if applicable
        let tenantName = 'System';
        if (tenantId) {
          this.db.get(`SELECT name FROM tenants WHERE id = ?`, [tenantId], 
            (err, tenant) => {
              if (!err && tenant) {
                tenantName = tenant.name;
              }

              // Send email to each admin
              admins.forEach(admin => {
                if (admin.email) {
                  this.notificationService.sendEmail(
                    admin.email,
                    `[CRITICAL ALERT] ${title}`,
                    `<h2>Critical System Alert</h2>
                    <p><strong>Tenant:</strong> ${tenantName}</p>
                    <p><strong>Alert:</strong> ${title}</p>
                    <p><strong>Message:</strong> ${message}</p>
                    <p><strong>Alert ID:</strong> ${alertId}</p>
                    <p>Please review this alert in the Super Admin dashboard.</p>`
                  ).catch(err => {
                    console.error(`Failed to send alert email to ${admin.email}:`, err);
                  });
                }
              });
            }
          );
        } else {
          // System-wide alert
          admins.forEach(admin => {
            if (admin.email) {
              this.notificationService.sendEmail(
                admin.email,
                `[CRITICAL ALERT] ${title}`,
                `<h2>Critical System Alert</h2>
                <p><strong>Alert:</strong> ${title}</p>
                <p><strong>Message:</strong> ${message}</p>
                <p><strong>Alert ID:</strong> ${alertId}</p>
                <p>Please review this alert in the Super Admin dashboard.</p>`
              ).catch(err => {
                console.error(`Failed to send alert email to ${admin.email}:`, err);
              });
            }
          });
        }
      }
    );
  }

  /**
   * Check for subscription expiring alerts
   */
  async checkExpiringSubscriptions() {
    return new Promise((resolve, reject) => {
      // Check for trials expiring in 3 days
      const threeDaysFromNow = new Date();
      threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

      this.db.all(`SELECT id, name, trial_ends_at FROM tenants 
        WHERE subscription_status = 'trial'
          AND trial_ends_at <= ?
          AND trial_ends_at >= date('now')`,
        [threeDaysFromNow.toISOString()],
        async (err, expiringTenants) => {
          if (err) {
            return reject(err);
          }

          for (const tenant of expiringTenants || []) {
            await this.createAlert(
              tenant.id,
              'subscription_expiring',
              'warning',
              'Trial Expiring Soon',
              `Trial for ${tenant.name} expires on ${new Date(tenant.trial_ends_at).toLocaleDateString()}`
            );
          }

          resolve(expiringTenants?.length || 0);
        }
      );
    });
  }

  /**
   * Check for usage limit violations
   */
  async checkUsageLimits(tenantId) {
    return new Promise((resolve, reject) => {
      // Get tenant plan
      this.db.get(`SELECT plan FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
        if (err) {
          return reject(err);
        }
        if (!tenant) {
          return resolve();
        }

        const { getPlanLimits } = require('../middleware/featureGate');
        const limits = getPlanLimits(tenant.plan);

        // Check orders this month
        if (limits.max_orders_per_month > 0) {
          this.db.get(`SELECT COUNT(*) as count FROM orders 
            WHERE tenant_id = ? AND created_at >= date('now', 'start of month')`,
            [tenantId], async (err, orderData) => {
              if (err) {
                return reject(err);
              }

              const usagePercent = (orderData.count / limits.max_orders_per_month) * 100;

              if (orderData.count >= limits.max_orders_per_month) {
                await this.createAlert(tenantId, 'usage_limit', 'critical',
                  'Usage Limit Exceeded',
                  `Tenant has exceeded monthly order limit: ${orderData.count}/${limits.max_orders_per_month}`);
              } else if (usagePercent >= 80) {
                await this.createAlert(tenantId, 'usage_limit', 'warning',
                  'Usage Limit Warning',
                  `Tenant is approaching monthly order limit: ${orderData.count}/${limits.max_orders_per_month} (${usagePercent.toFixed(1)}%)`);
              }
            }
          );
        }

        resolve();
      });
    });
  }
}

module.exports = AlertService;
