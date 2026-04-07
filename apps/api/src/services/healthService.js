/**
 * Health Service
 * Monitor system health metrics and generate alerts
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

class HealthService {
  constructor(db) {
    this.db = db;
    this.monitoringInterval = null;
    this.metrics = {
      database_size: { warning: 100 * 1024 * 1024, critical: 500 * 1024 * 1024 }, // 100MB, 500MB
      response_time: { warning: 1000, critical: 3000 }, // 1s, 3s
      error_rate: { warning: 0.05, critical: 0.1 }, // 5%, 10%
      // Node heap pressure (heapUsed / heapTotal). Do not use (totalmem - freemem) / totalmem:
      // on macOS/Linux the OS keeps almost all RAM for caches, so "system used" often reads
      // ~95–99% on a healthy machine and spams false critical alerts.
      memory_usage: { warning: 0.85, critical: 0.95 },
      disk_usage: { warning: 0.8, critical: 0.9 } // 80%, 90%
    };
  }

  /**
   * Start monitoring system health
   */
  startMonitoring(intervalMs = 60000) { // Default: 1 minute
    if (this.monitoringInterval) {
      this.stopMonitoring();
    }

    this.monitoringInterval = setInterval(() => {
      this.collectSystemMetrics();
      this.collectTenantMetrics();
    }, intervalMs);

    // Initial collection
    this.collectSystemMetrics();
    this.collectTenantMetrics();
  }

  /**
   * Stop monitoring
   */
  stopMonitoring() {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
  }

  /**
   * Collect system-wide metrics
   */
  async collectSystemMetrics() {
    try {
      // Database size
      const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '../database.sqlite');
      try {
        const stats = fs.statSync(dbPath);
        await this.recordMetric(null, 'database_size', stats.size, 
          this.metrics.database_size.warning, 
          this.metrics.database_size.critical);
      } catch (e) {
        // Database might be in memory or not exist
      }

      // Process heap utilization (this API server), not OS-wide "used RAM"
      const mu = process.memoryUsage();
      const heapTotal = Math.max(mu.heapTotal, 1);
      const memoryUsage = mu.heapUsed / heapTotal;

      await this.recordMetric(null, 'memory_usage', memoryUsage,
        this.metrics.memory_usage.warning,
        this.metrics.memory_usage.critical);

      // Disk usage
      const diskStats = this.getDiskUsage();
      if (diskStats) {
        await this.recordMetric(null, 'disk_usage', diskStats.usage,
          this.metrics.disk_usage.warning,
          this.metrics.disk_usage.critical);
      }

      // CPU load (simplified)
      const loadAvg = os.loadavg();
      const cpuCount = os.cpus().length;
      const cpuUsage = loadAvg[0] / cpuCount;
      
      await this.recordMetric(null, 'cpu_usage', cpuUsage, 0.8, 0.9);

    } catch (error) {
      console.error('Error collecting system metrics:', error);
    }
  }

  /**
   * Collect per-tenant metrics
   */
  async collectTenantMetrics() {
    return new Promise((resolve, reject) => {
      this.db.all(`SELECT id FROM tenants WHERE subscription_status IN ('active', 'trial')`, 
        async (err, tenants) => {
          if (err) {
            console.error('Error fetching tenants for health monitoring:', err);
            return reject(err);
          }

          for (const tenant of tenants || []) {
            try {
              await this.collectTenantHealth(tenant.id);
            } catch (error) {
              console.error(`Error collecting health for tenant ${tenant.id}:`, error);
            }
          }

          resolve();
        }
      );
    });
  }

  /**
   * Collect health metrics for a specific tenant
   */
  async collectTenantHealth(tenantId) {
    return new Promise((resolve, reject) => {
      // Get tenant database size (if using separate databases)
      this.db.get(`SELECT database_path FROM tenant_databases WHERE tenant_id = ?`, 
        [tenantId], async (err, dbInfo) => {
          if (err) {
            return reject(err);
          }

          if (dbInfo && dbInfo.database_path) {
            try {
              const stats = fs.statSync(dbInfo.database_path);
              await this.recordMetric(tenantId, 'database_size', stats.size, 
                50 * 1024 * 1024, // 50MB warning
                200 * 1024 * 1024); // 200MB critical
            } catch (e) {
              // Database file might not exist
            }
          }

          // Get order count for this month (usage metric)
          this.db.get(`SELECT COUNT(*) as count FROM orders 
            WHERE tenant_id = ? AND created_at >= date('now', 'start of month')`,
            [tenantId], async (err, orderData) => {
              if (err) {
                return reject(err);
              }

              // Record order count as usage metric
              await this.recordMetric(tenantId, 'orders_count', orderData.count || 0, null, null);

              resolve();
            }
          );
        }
      );
    });
  }

  /**
   * Record a health metric
   */
  async recordMetric(tenantId, metricType, metricValue, thresholdWarning, thresholdCritical) {
    return new Promise((resolve, reject) => {
      let status = 'healthy';
      if (thresholdCritical && metricValue >= thresholdCritical) {
        status = 'critical';
      } else if (thresholdWarning && metricValue >= thresholdWarning) {
        status = 'warning';
      }

      this.db.run(`INSERT INTO system_health_metrics 
        (tenant_id, metric_type, metric_value, threshold_warning, threshold_critical, status)
        VALUES (?, ?, ?, ?, ?, ?)`,
        [tenantId, metricType, metricValue, thresholdWarning, thresholdCritical, status],
        async (err) => {
          if (err) {
            return reject(err);
          }

          // Create alert if critical
          if (status === 'critical') {
            await this.createAlert(tenantId, 'health_critical', 'critical',
              `Critical: ${metricType}`,
              `${metricType} is at critical level: ${metricValue}`);
          }

          resolve();
        }
      );
    });
  }

  /**
   * Create a system alert
   */
  async createAlert(tenantId, alertType, severity, title, message) {
    return new Promise((resolve, reject) => {
      // Check if alert already exists (not resolved)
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
            function(err) {
              if (err) {
                return reject(err);
              }
              resolve(this.lastID);
            }
          );
        }
      );
    });
  }

  /**
   * Get disk usage (simplified - returns usage ratio)
   */
  getDiskUsage() {
    try {
      // This is a simplified version - in production, use a proper disk usage library
      const stats = fs.statSync(process.cwd());
      // For now, return null as we can't easily get disk usage in Node.js without additional packages
      return null;
    } catch (e) {
      return null;
    }
  }

  /**
   * Check for usage limit violations
   */
  async checkUsageLimits(tenantId) {
    return new Promise((resolve, reject) => {
      // Get tenant plan and limits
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
            [tenantId], (err, orderData) => {
              if (err) {
                return reject(err);
              }

              if (orderData.count >= limits.max_orders_per_month) {
                this.createAlert(tenantId, 'usage_limit', 'warning',
                  'Usage Limit Reached',
                  `Tenant has reached monthly order limit: ${orderData.count}/${limits.max_orders_per_month}`);
              }
            }
          );
        }

        // Check user count
        if (limits.max_users > 0) {
          this.db.get(`SELECT COUNT(*) as count FROM tenant_users WHERE tenant_id = ?`,
            [tenantId], (err, userData) => {
              if (err) {
                return reject(err);
              }

              if (userData.count >= limits.max_users) {
                this.createAlert(tenantId, 'usage_limit', 'warning',
                  'User Limit Reached',
                  `Tenant has reached user limit: ${userData.count}/${limits.max_users}`);
              }
            }
          );
        }

        resolve();
      });
    });
  }
}

module.exports = HealthService;
