// ---------------------------------------------------------------------------
// @tkawa/api-client — barrel export
// ---------------------------------------------------------------------------

// Core client factory
export { createClient } from './client';
export type { TkawaClientConfig } from './client';

// Auth
export { createAuthAPI } from './endpoints/auth';

// Menu
export {
  createMenuItemsAPI,
  createMenuCategoriesAPI,
  createDietaryTagsAPI,
  createModifierGroupsAPI,
  createModifiersAPI,
  createComboMealsAPI,
  createCoursesAPI,
  createRecommendationsAPI,
} from './endpoints/menu';

// Orders
export {
  createOrdersAPI,
  createRefundsAPI,
  createHeldOrdersAPI,
  createReceiptAPI,
  createDiscountsAPI,
} from './endpoints/orders';

// Stock & Suppliers
export {
  createStockAPI,
  createSuppliersAPI,
} from './endpoints/stock';

// Tables, Areas, Reservations, Waitlist
export {
  createAreasAPI,
  createTablesAPI,
  createReservationsAPI,
  createWaitlistAPI,
} from './endpoints/tables';

// Customers & Segments
export {
  createSegmentsAPI,
  createCustomerRecommendationsAPI,
} from './endpoints/customers';

// Payments & Gift Cards
export { createGiftCardsAPI } from './endpoints/payments';

// Reports, Accounting, Staff, Audit
export {
  createReportsAPI,
  createAccountingAPI,
  createStaffAPI,
  createAuditLogsAPI,
} from './endpoints/reports';

// Shifts
export { createShiftsAPI } from './endpoints/shifts';

// Delivery
export { createDeliveryAPI } from './endpoints/delivery';

// Staff scheduling & locations
export {
  createSchedulingAPI,
  createLocationsAPI,
} from './endpoints/staff';

// Print stations & jobs
export {
  createPrintStationsAPI,
  createPrintJobsAPI,
} from './endpoints/terminals';

// Kitchen: stations, items, recipes, prep, waste, checklists, par levels
export {
  createKitchenStationsAPI,
  createKitchenItemsAPI,
  createRecipesAPI,
  createPrepListsAPI,
  createWasteLogAPI,
  createPrepCountsAPI,
  createVarianceAPI,
  createChecklistsAPI,
  createParLevelAPI,
} from './endpoints/kitchen';

// Purchasing
export {
  createPurchasingAPI,
  createPurchaseOrdersAPI,
} from './endpoints/purchasing';

// Invoices
export { createInvoicesAPI } from './endpoints/invoices';

// Marketplace (vendor portal)
export {
  createVendorAuthAPI,
  createVendorListingsAPI,
  createVendorOffersAPI,
  createVendorDashboardAPI,
} from './endpoints/marketplace';

// Sync (PWA / offline)
export { createSyncAPI } from './endpoints/sync';

// Public (unauthenticated storefront)
export { createPublicAPI } from './endpoints/public';

// Customer auth (register, login, profile)
export { createCustomerAPI } from './endpoints/customer-auth';

// Super Admin
export {
  createSuperAdminAPI,
  createSuperAdminMarketplaceAPI,
} from './endpoints/super-admin';

// Campaigns
export { createCampaignsAPI } from './endpoints/campaigns';

// Settings (API keys, webhooks, seed data)
export {
  createApiKeysAPI,
  createWebhooksAPI,
  createSeedDataAPI,
} from './endpoints/settings';
