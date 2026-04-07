// ---------------------------------------------------------------------------
// Tenant & Platform Models
// Source: schema.js — tenants, tenant_users, tenant_usage, tenant_databases,
//         tenant_feature_overrides, subscriptions, platform_settings,
//         tenant_notes, announcement_reads, restaurant_settings, locations
// ---------------------------------------------------------------------------

/** JSON structure stored in tenants.branding_json */
export interface TenantBranding {
  primaryColor?: string;
  secondaryColor?: string;
  logoUrl?: string;
  faviconUrl?: string;
  fontFamily?: string;
}

/** JSON structure stored in tenants.settings_json */
export interface TenantSettings {
  currency?: string;
  currencySymbol?: string;
  taxRate?: number;
  taxInclusive?: boolean;
  timezone?: string;
  locale?: string;
  [key: string]: unknown;
}

/** JSON structure stored in tenants.onboarding_checklist */
export interface OnboardingChecklist {
  [step: string]: boolean;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  plan: string;
  subscription_status: string;
  trial_ends_at: string | null;
  subscription_ends_at: string | null;
  custom_domain: string | null;
  branding_json: TenantBranding | null;
  settings_json: TenantSettings | null;
  onboarding_status: string;
  onboarding_checklist: OnboardingChecklist | null;
  deleted_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  business_type: string;
  phone: string | null;
  address: string | null;
  contact_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenantUser {
  id: number;
  tenant_id: number;
  user_id: number;
  role: string | null;
  is_owner: boolean;
  invited_by: number | null;
  created_at: string;
}

export interface TenantUsage {
  id: number;
  tenant_id: number;
  metric: string;
  period: string;
  value: number;
  created_at: string;
}

export interface TenantDatabase {
  id: number;
  tenant_id: number;
  database_path: string;
  created_at: string;
}

export interface TenantFeatureOverride {
  id: number;
  tenant_id: number;
  feature_key: string;
  enabled: boolean;
  reason: string | null;
  expires_at: string | null;
  created_by: number | null;
  created_at: string;
}

export interface Subscription {
  id: number;
  tenant_id: number;
  plan: string;
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
  amount: number | null;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface PlatformSettings {
  key: string;
  value: string | null;
  updated_by: number | null;
  updated_at: string;
}

export interface TenantNote {
  id: number;
  tenant_id: number;
  admin_id: number;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface RestaurantSettings {
  id: number;
  key: string;
  value: string | null;
  updated_at: string;
}

export interface Location {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
  tax_rate: number;
  currency: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
}
