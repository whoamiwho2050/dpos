/**
 * Plan feature gates and resource limits.
 *
 * Ported from server/middleware/featureGate.js so both server and client
 * can reference the same source of truth.
 */

// ---------------------------------------------------------------------------
// Resource limits per plan
// ---------------------------------------------------------------------------

export interface PlanLimits {
  max_users: number;
  max_menu_items: number;
  max_orders_per_month: number;
  max_tables: number;
  max_terminals: number;
  max_stock_items: number;
}

/** -1 means unlimited */
export const PLAN_LIMITS: Record<'basic' | 'pro' | 'enterprise', PlanLimits> = {
  basic: {
    max_users: 2,
    max_menu_items: 100,
    max_orders_per_month: 500,
    max_tables: 20,
    max_terminals: 1,
    max_stock_items: 200,
  },
  pro: {
    max_users: 10,
    max_menu_items: -1,
    max_orders_per_month: -1,
    max_tables: -1,
    max_terminals: 5,
    max_stock_items: -1,
  },
  enterprise: {
    max_users: -1,
    max_menu_items: -1,
    max_orders_per_month: -1,
    max_tables: -1,
    max_terminals: -1,
    max_stock_items: -1,
  },
};

// ---------------------------------------------------------------------------
// Feature flags per plan
// ---------------------------------------------------------------------------

export interface PlanFeatures {
  pos_access: boolean;
  menu_basic: boolean;
  menu_advanced: boolean;
  orders_basic: boolean;
  orders_advanced: boolean;
  reports_basic: boolean;
  reports_advanced: boolean;
  online_ordering: boolean;
  custom_branding: boolean;
  custom_domain: boolean;
  api_access: boolean;
  users_limited: boolean;
  users_standard: boolean;
  users_unlimited: boolean;
  loyalty_program: boolean;
  delivery_management: boolean;
  advanced_analytics: boolean;
  custom_integrations: boolean;
  dedicated_support: boolean;
}

export const PLAN_FEATURES: Record<'basic' | 'pro' | 'enterprise', PlanFeatures> = {
  basic: {
    pos_access: true,
    menu_basic: true,
    menu_advanced: false,
    orders_basic: true,
    orders_advanced: false,
    reports_basic: true,
    reports_advanced: false,
    online_ordering: false,
    custom_branding: false,
    custom_domain: false,
    api_access: false,
    users_limited: true,
    users_standard: false,
    users_unlimited: false,
    loyalty_program: false,
    delivery_management: false,
    advanced_analytics: false,
    custom_integrations: false,
    dedicated_support: false,
  },
  pro: {
    pos_access: true,
    menu_basic: true,
    menu_advanced: true,
    orders_basic: true,
    orders_advanced: true,
    reports_basic: true,
    reports_advanced: true,
    online_ordering: true,
    custom_branding: true,
    custom_domain: false,
    api_access: false,
    users_limited: false,
    users_standard: true,
    users_unlimited: false,
    loyalty_program: true,
    delivery_management: true,
    advanced_analytics: false,
    custom_integrations: false,
    dedicated_support: false,
  },
  enterprise: {
    pos_access: true,
    menu_basic: true,
    menu_advanced: true,
    orders_basic: true,
    orders_advanced: true,
    reports_basic: true,
    reports_advanced: true,
    online_ordering: true,
    custom_branding: true,
    custom_domain: true,
    api_access: true,
    users_limited: false,
    users_standard: false,
    users_unlimited: true,
    loyalty_program: true,
    delivery_management: true,
    advanced_analytics: true,
    custom_integrations: true,
    dedicated_support: true,
  },
};

/**
 * Look up the resource limits for a plan. Falls back to basic if unknown.
 */
export function getPlanLimits(plan: string): PlanLimits {
  return (
    PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS] ?? PLAN_LIMITS.basic
  );
}

/**
 * Check whether a given feature flag is enabled for a plan.
 */
export function hasFeature(plan: string, feature: string): boolean {
  const features =
    PLAN_FEATURES[plan as keyof typeof PLAN_FEATURES] ?? PLAN_FEATURES.basic;
  return (features as Record<string, boolean>)[feature] ?? false;
}
