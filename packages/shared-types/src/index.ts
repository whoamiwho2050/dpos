// ---------------------------------------------------------------------------
// @tkawa/shared-types — barrel export
// ---------------------------------------------------------------------------

// ── Model types ──────────────────────────────────────────────────────────────

export type {
  Tenant,
  TenantBranding,
  TenantSettings,
  OnboardingChecklist,
  TenantUser,
  TenantUsage,
  TenantDatabase,
  TenantFeatureOverride,
  Subscription,
  PlatformSettings,
  TenantNote,
  RestaurantSettings,
  Location,
} from './models/tenant';

export type {
  User,
  Role,
  Permission,
  RolePermission,
  UserPermission,
  SuperAdmin,
} from './models/user';

export type {
  MenuItem,
  MenuCategory,
  Modifier,
  ModifierGroup,
  MenuItemModifier,
  MenuItemModifierGroup,
  DietaryTag,
  MenuItemTag,
  ComboMeal,
  ComboMealItem,
  Course,
  MenuBundle,
  MenuBundleItem,
  DailySpecial,
  MenuItemRecommendation,
  MenuItemComponent,
  MenuItemRecipe,
} from './models/menu';

export type {
  Order,
  OrderItem,
  OrderItemModifier,
  OrderSplit,
  OrderSplitItem,
  OrderCourse,
  OrderLock,
  HeldOrder,
  GroupOrder,
  GroupOrderItem,
  TableTransfer,
} from './models/order';

export type {
  Payment,
  Refund,
  RefundItem,
  GiftCard,
  GiftCardTransaction,
  Discount,
} from './models/payment';

export type {
  Stock,
  StockCategory,
  StockBatch,
  StockTransaction,
  MenuItemIngredient,
  Supplier,
} from './models/stock';

export type {
  KitchenItem,
  KitchenItemBOM,
  KitchenStation,
  Recipe,
  RecipeIngredient,
  PrepList,
  PrepListItem,
  WasteLog,
  PrepCount,
  KitchenItemBatch,
  InventoryTransaction,
  ParLevelSchedule,
  SpecialOccasion,
  OccasionParOverride,
  SalesDayPattern,
} from './models/kitchen';

export type {
  RestaurantArea,
  RestaurantTable,
  TableSession,
  Reservation,
  Waitlist,
} from './models/table';

export type {
  Customer,
  LoyaltyPoints,
  LoyaltyTransaction,
  CustomerSavedAddress,
  CustomerFavorite,
  CustomerPreference,
  CustomerSegment,
  CustomerReview,
} from './models/customer';

export type {
  Terminal,
  TerminalSession,
  TerminalActivity,
  OfflineSyncQueue,
} from './models/terminal';

export type {
  Shift,
  CashMovement,
  Schedule,
  ClockEvent,
  UserActivity,
  Availability,
} from './models/staff';

export type {
  Delivery,
  DeliveryZone,
} from './models/delivery';

export type {
  MarketplaceVendor,
  VendorListing,
  VendorOffer,
  OfferRedemption,
  ConsumerUser,
  ConsumerWalletTxn,
  WalletAccount,
  ReferralCode,
  ReferralUse,
  MarketplaceSyncLog,
} from './models/marketplace';

export type {
  Invoice,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatusLog,
  PurchaseOrderAmendment,
} from './models/invoice';

export type {
  SystemHealthMetric,
  SystemAlert,
  SuperAdminAuditLog,
  SupportTicket,
  Announcement,
  AnnouncementRead,
  Report,
  ApiKey,
  Webhook,
  PrintJob,
} from './models/system';

export type {
  DeviceSyncState,
  SyncChangeLog,
  SyncConflict,
  SyncVersionCounter,
} from './models/sync';

export type {
  ChecklistTemplate,
  ChecklistTemplateItem,
  ChecklistInstance,
  ChecklistInstanceItem,
  ChecklistGenerationLog,
} from './models/checklist';

export type {
  Campaign,
  Segment,
  PrintStation,
  PrintStationCategory,
} from './models/campaign';

// ── API types ────────────────────────────────────────────────────────────────

export type {
  PaginatedResponse,
  ApiError,
  SuccessResponse,
  ListQueryParams,
} from './api/common';

export type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  PinLoginRequest,
  RefreshTokenRequest,
  RefreshTokenResponse,
  ChangePasswordRequest,
  CustomerLoginRequest,
  CustomerRegisterRequest,
} from './api/auth';

export type {
  CreateMenuItemRequest,
  UpdateMenuItemRequest,
  MenuItemResponse,
  CreateMenuCategoryRequest,
  UpdateMenuCategoryRequest,
  MenuCategoryResponse,
  CreateModifierRequest,
  CreateModifierGroupRequest,
  Toggle86Request,
} from './api/menu';

export type {
  CreateOrderRequest,
  CreateOrderItemRequest,
  UpdateOrderStatusRequest,
  OrderResponse,
  OrderItemResponse,
  SplitOrderRequest,
  SplitOrderResponse,
  VoidOrderItemRequest,
  TransferTableRequest,
  MergeOrdersRequest,
  AddOrderItemsRequest,
  FireCourseRequest,
} from './api/orders';

export type {
  CreateStockRequest,
  UpdateStockRequest,
  RestockRequest,
  StockAdjustmentRequest,
  StockTransactionResponse,
  StockAlertResponse,
  StockResponse,
} from './api/stock';

export type {
  SyncChange,
  SyncPullRequest,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  ConflictResolution,
} from './api/sync';

// ── Event types ──────────────────────────────────────────────────────────────

export type {
  OrderCreatedEvent,
  OrderStatusChangedEvent,
  OrderItemVoidedEvent,
  OrderCourseFireEvent,
  OrderEvents,
  TerminalLockEvent,
  TerminalEvents,
  KitchenOrderEvent,
  KitchenEvents,
  TableStatusEvent,
  TableEvents,
  MenuEvents,
  StockEvents,
  ServerToClientEvents,
  ClientToServerEvents,
} from './events';
