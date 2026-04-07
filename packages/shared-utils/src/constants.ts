// ---------------------------------------------------------------------------
// Permission keys (from schema.js seed data)
// ---------------------------------------------------------------------------

export const PERMISSIONS = {
  // Operations
  POS_ACCESS: 'pos.access',
  TABLES_ACCESS: 'tables.access',
  ORDERS_ACCESS: 'orders.access',
  KITCHEN_ACCESS: 'kitchen.access',
  DASHBOARD_ACCESS: 'dashboard.access',

  // Management
  MENU_VIEW: 'menu.view',
  MENU_EDIT: 'menu.edit',
  STOCK_VIEW: 'stock.view',
  STOCK_EDIT: 'stock.edit',
  SUPPLIERS_ACCESS: 'suppliers.access',
  CUSTOMERS_ACCESS: 'customers.access',
  LOYALTY_ACCESS: 'loyalty.access',

  // Reports
  REPORTS_ACCESS: 'reports.access',
  INVOICES_ACCESS: 'invoices.access',
  INVOICES_APPROVE: 'invoices.approve',

  // Admin
  USERS_MANAGE: 'users.manage',
  ROLES_MANAGE: 'roles.manage',
  SETTINGS_ACCESS: 'settings.access',
  PRINTERS_MANAGE: 'printers.manage',
  BACKUP_MANAGE: 'backup.manage',

  // POS-specific
  POS_VOID_ORDER: 'pos.void_order',
  POS_APPLY_DISCOUNT: 'pos.apply_discount',
  POS_REFUND: 'pos.refund',
  POS_OPEN_PRICE: 'pos.open_price',

  // Shifts
  SHIFTS_MANAGE: 'shifts.manage',

  // Tables
  TABLES_TRANSFER: 'tables.transfer',

  // Menu
  MENU_86_ITEM: 'menu.86_item',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** All permission key values as an array */
export const ALL_PERMISSION_KEYS: PermissionKey[] = Object.values(PERMISSIONS);

// ---------------------------------------------------------------------------
// Order statuses
// ---------------------------------------------------------------------------

export const ORDER_STATUSES = {
  PENDING: 'pending',
  PREPARING: 'preparing',
  READY: 'ready',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
} as const;

export type OrderStatus = (typeof ORDER_STATUSES)[keyof typeof ORDER_STATUSES];

export const ALL_ORDER_STATUSES: OrderStatus[] = Object.values(ORDER_STATUSES);

// ---------------------------------------------------------------------------
// Payment methods
// ---------------------------------------------------------------------------

export const PAYMENT_METHODS = {
  CASH: 'cash',
  CARD: 'card',
  MOBILE: 'mobile',
  GIFT_CARD: 'gift_card',
  SPLIT: 'split',
} as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS];

export const ALL_PAYMENT_METHODS: PaymentMethod[] = Object.values(PAYMENT_METHODS);

// ---------------------------------------------------------------------------
// Subscription plans
// ---------------------------------------------------------------------------

export const SUBSCRIPTION_PLANS = {
  BASIC: 'basic',
  PRO: 'pro',
  ENTERPRISE: 'enterprise',
} as const;

export type SubscriptionPlan =
  (typeof SUBSCRIPTION_PLANS)[keyof typeof SUBSCRIPTION_PLANS];

export const ALL_SUBSCRIPTION_PLANS: SubscriptionPlan[] =
  Object.values(SUBSCRIPTION_PLANS);

// ---------------------------------------------------------------------------
// Subscription statuses
// ---------------------------------------------------------------------------

export const SUBSCRIPTION_STATUSES = {
  TRIAL: 'trial',
  ACTIVE: 'active',
  SUSPENDED: 'suspended',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
} as const;

export type SubscriptionStatus =
  (typeof SUBSCRIPTION_STATUSES)[keyof typeof SUBSCRIPTION_STATUSES];

export const ALL_SUBSCRIPTION_STATUSES: SubscriptionStatus[] =
  Object.values(SUBSCRIPTION_STATUSES);

// ---------------------------------------------------------------------------
// Order types
// ---------------------------------------------------------------------------

export const ORDER_TYPES = {
  DINE_IN: 'dine_in',
  TAKEAWAY: 'takeaway',
  DELIVERY: 'delivery',
  ONLINE: 'online',
} as const;

export type OrderType = (typeof ORDER_TYPES)[keyof typeof ORDER_TYPES];

export const ALL_ORDER_TYPES: OrderType[] = Object.values(ORDER_TYPES);

// ---------------------------------------------------------------------------
// Table statuses
// ---------------------------------------------------------------------------

export const TABLE_STATUSES = {
  AVAILABLE: 'available',
  OCCUPIED: 'occupied',
  RESERVED: 'reserved',
  BLOCKED: 'blocked',
} as const;

export type TableStatus = (typeof TABLE_STATUSES)[keyof typeof TABLE_STATUSES];

export const ALL_TABLE_STATUSES: TableStatus[] = Object.values(TABLE_STATUSES);

// ---------------------------------------------------------------------------
// Terminal device types
// ---------------------------------------------------------------------------

export const TERMINAL_DEVICE_TYPES = {
  BROWSER: 'browser',
  IOS: 'ios',
  ANDROID: 'android',
  WINDOWS: 'windows',
} as const;

export type TerminalDeviceType =
  (typeof TERMINAL_DEVICE_TYPES)[keyof typeof TERMINAL_DEVICE_TYPES];

export const ALL_TERMINAL_DEVICE_TYPES: TerminalDeviceType[] =
  Object.values(TERMINAL_DEVICE_TYPES);

// ---------------------------------------------------------------------------
// Loyalty tiers
// ---------------------------------------------------------------------------

export const LOYALTY_TIERS = {
  BRONZE: 'bronze',
  SILVER: 'silver',
  GOLD: 'gold',
  PLATINUM: 'platinum',
} as const;

export type LoyaltyTier = (typeof LOYALTY_TIERS)[keyof typeof LOYALTY_TIERS];

export const ALL_LOYALTY_TIERS: LoyaltyTier[] = Object.values(LOYALTY_TIERS);

// ---------------------------------------------------------------------------
// Shift statuses
// ---------------------------------------------------------------------------

export const SHIFT_STATUSES = {
  OPEN: 'open',
  CLOSED: 'closed',
} as const;

export type ShiftStatus = (typeof SHIFT_STATUSES)[keyof typeof SHIFT_STATUSES];

export const ALL_SHIFT_STATUSES: ShiftStatus[] = Object.values(SHIFT_STATUSES);

// ---------------------------------------------------------------------------
// Delivery statuses
// ---------------------------------------------------------------------------

export const DELIVERY_STATUSES = {
  PENDING: 'pending',
  ASSIGNED: 'assigned',
  PICKED_UP: 'picked_up',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
} as const;

export type DeliveryStatus =
  (typeof DELIVERY_STATUSES)[keyof typeof DELIVERY_STATUSES];

export const ALL_DELIVERY_STATUSES: DeliveryStatus[] =
  Object.values(DELIVERY_STATUSES);
