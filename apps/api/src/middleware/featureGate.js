/**
 * Feature Gate Middleware
 * Checks if tenant's plan includes required feature AND respects
 * per-tenant feature overrides set by Super Admin.
 * Usage: requireFeature('advanced_reports', 'pro')
 */

const PLAN_FEATURES = {
  basic: [
    'pos.access',
    'menu.basic',
    'orders.basic',
    'reports.basic',
    'users.limited'
  ],
  pro: [
    'pos.access',
    'menu.basic',
    'menu.advanced',
    'orders.basic',
    'orders.advanced',
    'reports.basic',
    'reports.advanced',
    'online_ordering',
    'custom_branding',
    'users.standard',
    'loyalty_program',
    'delivery_management'
  ],
  enterprise: [
    'pos.access',
    'menu.basic',
    'menu.advanced',
    'orders.basic',
    'orders.advanced',
    'reports.basic',
    'reports.advanced',
    'online_ordering',
    'custom_branding',
    'custom_domain',
    'api_access',
    'users.unlimited',
    'loyalty_program',
    'delivery_management',
    'advanced_analytics',
    'custom_integrations',
    'dedicated_support'
  ]
};

/**
 * Returns a middleware that requires a feature key (and optionally a minimum plan).
 * Accepts a `db` parameter so it can query tenant_feature_overrides.
 */
const requireFeature = (featureKey, minPlan = 'basic', db = null) => {
  return async (req, res, next) => {
    if (!req.tenant) {
      return next();
    }

    const tenantPlan = req.tenant.plan || 'basic';
    const planHierarchy = { basic: 1, pro: 2, enterprise: 3 };
    const minPlanLevel = planHierarchy[minPlan] || 1;
    const tenantPlanLevel = planHierarchy[tenantPlan] || 1;

    if (tenantPlanLevel < minPlanLevel) {
      return res.status(403).json({
        error: 'Feature not available',
        message: `This feature requires a ${minPlan} plan or higher. Your current plan is ${tenantPlan}.`,
        required_plan: minPlan,
        current_plan: tenantPlan,
        feature: featureKey
      });
    }

    const tenantFeatures = PLAN_FEATURES[tenantPlan] || PLAN_FEATURES.basic;
    if (!tenantFeatures.includes(featureKey)) {
      return res.status(403).json({
        error: 'Feature not available',
        message: `This feature is not included in your ${tenantPlan} plan.`,
        required_plan: minPlan,
        current_plan: tenantPlan,
        feature: featureKey
      });
    }

    // Check per-tenant overrides from the database (Super Admin can disable features)
    if (db && req.tenant.id) {
      try {
        const override = await new Promise((resolve, reject) => {
          db.get(
            `SELECT enabled FROM tenant_feature_overrides WHERE tenant_id = ? AND feature_key = ?`,
            [req.tenant.id, featureKey],
            (err, row) => { if (err) reject(err); else resolve(row); }
          );
        });
        if (override && override.enabled === 0) {
          return res.status(403).json({
            error: 'Feature disabled',
            message: 'This feature has been disabled for your account by the administrator.',
            feature: featureKey
          });
        }
      } catch (e) {
        // DB error should not block — fall through and allow access
      }
    }

    next();
  };
};

/**
 * Check if a feature is available for a tenant (sync check against plan only).
 * For DB-aware checks including overrides, use hasFeatureAsync.
 */
const hasFeature = (tenant, featureKey) => {
  if (!tenant) return false;
  const plan = tenant.plan || 'basic';
  const features = PLAN_FEATURES[plan] || PLAN_FEATURES.basic;
  return features.includes(featureKey);
};

/**
 * Async check that also considers per-tenant overrides from the database.
 */
const hasFeatureAsync = (db, tenant, featureKey) => {
  return new Promise((resolve) => {
    if (!tenant) return resolve(false);
    const plan = tenant.plan || 'basic';
    const features = PLAN_FEATURES[plan] || PLAN_FEATURES.basic;
    if (!features.includes(featureKey)) return resolve(false);

    if (!db || !tenant.id) return resolve(true);

    db.get(
      `SELECT enabled FROM tenant_feature_overrides WHERE tenant_id = ? AND feature_key = ?`,
      [tenant.id, featureKey],
      (err, row) => {
        if (err || !row) return resolve(true);
        resolve(row.enabled !== 0);
      }
    );
  });
};

const getPlanLimits = (plan) => {
  const limits = {
    basic: {
      max_users: 2,
      max_orders_per_month: 500,
      max_menu_items: 100,
      max_tables: 20
    },
    pro: {
      max_users: 10,
      max_orders_per_month: -1,
      max_menu_items: -1,
      max_tables: -1
    },
    enterprise: {
      max_users: -1,
      max_orders_per_month: -1,
      max_menu_items: -1,
      max_tables: -1
    }
  };
  return limits[plan] || limits.basic;
};

module.exports = {
  requireFeature,
  hasFeature,
  hasFeatureAsync,
  getPlanLimits,
  PLAN_FEATURES
};
