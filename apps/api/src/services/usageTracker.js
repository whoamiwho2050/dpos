/**
 * Usage Tracker Service
 * Tracks usage metrics per tenant for billing and plan enforcement
 */

class UsageTracker {
  constructor(db) {
    this.db = db;
  }

  /**
   * Track usage metric
   */
  async trackMetric(tenantId, metric, value = 1, period = null) {
    if (!period) {
      // Default to current month
      const now = new Date();
      period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }

    return new Promise((resolve, reject) => {
      // Check if record exists
      this.db.get(`SELECT * FROM tenant_usage WHERE tenant_id = ? AND metric = ? AND period = ?`,
        [tenantId, metric, period],
        (err, existing) => {
          if (err) {
            return reject(err);
          }

          if (existing) {
            // Update existing record
            this.db.run(`UPDATE tenant_usage SET value = value + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [value, existing.id],
              (err) => {
                if (err) return reject(err);
                resolve();
              }
            );
          } else {
            // Create new record
            this.db.run(`INSERT INTO tenant_usage (tenant_id, metric, period, value) VALUES (?, ?, ?, ?)`,
              [tenantId, metric, period, value],
              (err) => {
                if (err) return reject(err);
                resolve();
              }
            );
          }
        }
      );
    });
  }

  /**
   * Get usage for a tenant
   */
  async getUsage(tenantId, period = null) {
    if (!period) {
      const now = new Date();
      period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }

    return new Promise((resolve, reject) => {
      this.db.all(`SELECT * FROM tenant_usage WHERE tenant_id = ? AND period = ?`,
        [tenantId, period],
        (err, rows) => {
          if (err) {
            return reject(err);
          }

          const usage = {};
          rows.forEach(row => {
            usage[row.metric] = row.value;
          });

          resolve(usage);
        }
      );
    });
  }

  /**
   * Track order creation
   */
  async trackOrder(tenantId, orderAmount = 0) {
    await this.trackMetric(tenantId, 'orders_count', 1);
    await this.trackMetric(tenantId, 'orders_total', orderAmount);
  }

  /**
   * Track user creation
   */
  async trackUser(tenantId) {
    await this.trackMetric(tenantId, 'users_count', 1);
  }

  /**
   * Track menu item creation
   */
  async trackMenuItem(tenantId) {
    await this.trackMetric(tenantId, 'menu_items_count', 1);
  }

  /**
   * Get current month usage
   */
  async getCurrentMonthUsage(tenantId) {
    return await this.getUsage(tenantId);
  }

  /**
   * Check if tenant has exceeded plan limits
   */
  async checkPlanLimits(tenantId) {
    return new Promise((resolve, reject) => {
      // Get tenant plan
      this.db.get(`SELECT plan FROM tenants WHERE id = ?`, [tenantId], async (err, tenant) => {
        if (err) {
          return reject(err);
        }

        if (!tenant) {
          return reject(new Error('Tenant not found'));
        }

        const plan = tenant.plan || 'basic';
        const limits = this.getPlanLimits(plan);
        const usage = await this.getCurrentMonthUsage(tenantId);

        const violations = [];

        // Check user limit
        if (limits.max_users > 0 && (usage.users_count || 0) >= limits.max_users) {
          violations.push({
            metric: 'users_count',
            limit: limits.max_users,
            current: usage.users_count || 0,
            message: `User limit reached (${limits.max_users} users)`
          });
        }

        // Check order limit
        if (limits.max_orders_per_month > 0 && (usage.orders_count || 0) >= limits.max_orders_per_month) {
          violations.push({
            metric: 'orders_count',
            limit: limits.max_orders_per_month,
            current: usage.orders_count || 0,
            message: `Monthly order limit reached (${limits.max_orders_per_month} orders)`
          });
        }

        // Check menu items limit
        if (limits.max_menu_items > 0 && (usage.menu_items_count || 0) >= limits.max_menu_items) {
          violations.push({
            metric: 'menu_items_count',
            limit: limits.max_menu_items,
            current: usage.menu_items_count || 0,
            message: `Menu items limit reached (${limits.max_menu_items} items)`
          });
        }

        resolve({
          plan,
          limits,
          usage,
          violations,
          exceeded: violations.length > 0
        });
      });
    });
  }

  /**
   * Get plan limits
   */
  getPlanLimits(plan) {
    const limits = {
      basic: {
        max_users: 2,
        max_orders_per_month: 500,
        max_menu_items: 100,
        max_tables: 20
      },
      pro: {
        max_users: 10,
        max_orders_per_month: -1, // unlimited
        max_menu_items: -1, // unlimited
        max_tables: -1 // unlimited
      },
      enterprise: {
        max_users: -1, // unlimited
        max_orders_per_month: -1, // unlimited
        max_menu_items: -1, // unlimited
        max_tables: -1 // unlimited
      }
    };
    return limits[plan] || limits.basic;
  }
}

module.exports = UsageTracker;
