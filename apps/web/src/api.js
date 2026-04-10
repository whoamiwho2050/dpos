import axios from 'axios';
import Cookies from 'js-cookie';
import { API_BASE_URL, SERVER_URL } from './config';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Stable device ID — generated once per browser, persisted in localStorage
function getDeviceId() {
  const key = 'tkawa_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `browser-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

// Attach auth token + tenant from cookies (server resolves tenant from JWT or X-Tenant-ID)
api.interceptors.request.use((config) => {
  const token = Cookies.get('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const tid = Cookies.get('tenant_id');
  if (tid) {
    config.headers['X-Tenant-ID'] = tid;
  }
  config.headers['X-Device-ID'] = getDeviceId();
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      Cookies.remove('auth_token');
      if (window.location.pathname !== '/login' &&
          !window.location.pathname.startsWith('/super-admin') &&
          !window.location.pathname.startsWith('/order')) {
        window.location.href = '/login';
      }
    }
    // Handle suspended/cancelled tenant — redirect to suspended page
    if (error.response?.status === 403 && error.response?.data?.subscription_status) {
      const status = error.response.data.subscription_status;
      if ((status === 'suspended' || status === 'cancelled') &&
          !window.location.pathname.startsWith('/suspended') &&
          !window.location.pathname.startsWith('/super-admin') &&
          !window.location.pathname.startsWith('/login')) {
        window.location.href = '/suspended';
      }
    }
    return Promise.reject(error);
  }
);

// Menu Items API
export const menuItemsAPI = {
  getAll: (params) => api.get('/menu-items', { params }),
  getAvailable: () => api.get('/menu-items/available'),
  getById: (id) => api.get(`/menu-items/${id}`),
  create: (data) => api.post('/menu-items', data),
  update: (id, data) => api.put(`/menu-items/${id}`, data),
  delete: (id) => api.delete(`/menu-items/${id}`),
  checkStock: (id) => api.get(`/menu-items/${id}/stock-check`),
  getTags: (id) => api.get(`/menu-items/${id}/tags`),
  setTags: (id, tag_ids) => api.post(`/menu-items/${id}/tags`, { tag_ids }),
  getModifierGroups: (id) => api.get(`/menu-items/${id}/modifier-groups`),
  setModifierGroups: (id, group_ids) => api.post(`/menu-items/${id}/modifier-groups`, { group_ids }),
  mark86d: (id) => api.post(`/menu-items/${id}/86`),
  unmark86d: (id) => api.post(`/menu-items/${id}/un86`),
  uploadImage: (id, formData) => api.post(`/menu-items/${id}/image`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  lookupByBarcode: (barcode) => api.get(`/menu-items/barcode/${encodeURIComponent(barcode)}`),
  importPreview: (formData) =>
    api.post('/menu-items/import-preview', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  importCommit: (payload) => api.post('/menu-items/import-commit', payload),
};

// Menu Categories API
export const menuCategoriesAPI = {
  getAll: (params) => api.get('/menu-categories', { params }),
  getById: (id) => api.get(`/menu-categories/${id}`),
  create: (data) => api.post('/menu-categories', data),
  update: (id, data) => api.put(`/menu-categories/${id}`, data),
  delete: (id) => api.delete(`/menu-categories/${id}`),
  reorder: (orders) => api.put('/menu-categories/reorder', { orders }),
};

// Dietary Tags API
export const dietaryTagsAPI = {
  getAll: () => api.get('/dietary-tags'),
  create: (data) => api.post('/dietary-tags', data),
  delete: (id) => api.delete(`/dietary-tags/${id}`),
};

// Modifier Groups API
export const modifierGroupsAPI = {
  getAll: () => api.get('/modifier-groups'),
  create: (data) => api.post('/modifier-groups', data),
  update: (id, data) => api.put(`/modifier-groups/${id}`, data),
  delete: (id) => api.delete(`/modifier-groups/${id}`),
};

// Combo Meals API
export const comboMealsAPI = {
  getAll: () => api.get('/combo-meals'),
  getById: (id) => api.get(`/combo-meals/${id}`),
  create: (data) => api.post('/combo-meals', data),
  update: (id, data) => api.put(`/combo-meals/${id}`, data),
  delete: (id) => api.delete(`/combo-meals/${id}`),
};

// Courses API
export const coursesAPI = {
  getAll: () => api.get('/courses'),
  create: (data) => api.post('/courses', data),
  update: (id, data) => api.put(`/courses/${id}`, data),
  delete: (id) => api.delete(`/courses/${id}`),
  getForOrder: (orderId) => api.get(`/orders/${orderId}/courses`),
  fireCourse: (orderId, courseId, call_type) => api.post(`/orders/${orderId}/courses/${courseId}/fire`, { call_type }),
  updateStatus: (orderId, courseId, status) => api.put(`/orders/${orderId}/courses/${courseId}/status`, { status }),
};

// Print Stations API
export const printStationsAPI = {
  getAll: () => api.get('/print-stations'),
  create: (data) => api.post('/print-stations', data),
  update: (id, data) => api.put(`/print-stations/${id}`, data),
  delete: (id) => api.delete(`/print-stations/${id}`),
  getCategories: (id) => api.get(`/print-stations/${id}/categories`),
  updateCategories: (id, category_ids) => api.put(`/print-stations/${id}/categories`, { category_ids }),
  testPrint: (id) => api.post(`/print-stations/${id}/test`),
  getStationOrders: (stationId) => api.get(`/stations/${stationId}/orders`),
};

// Print Jobs API
export const printJobsAPI = {
  getAll: (params) => api.get('/print-jobs', { params }),
  retry: (id) => api.post(`/print-jobs/${id}/retry`),
};

// Modifiers API
export const modifiersAPI = {
  getAll: () => api.get('/modifiers'),
  create: (data) => api.post('/modifiers', data),
  update: (id, data) => api.put(`/modifiers/${id}`, data),
  delete: (id) => api.delete(`/modifiers/${id}`),
};

// Stock API
export const stockAPI = {
  getAll: () => api.get('/stock'),
  getLowStock: () => api.get('/stock/low-stock'),
  getById: (id) => api.get(`/stock/${id}`),
  create: (data) => api.post('/stock', data),
  update: (id, data) => api.put(`/stock/${id}`, data),
  restock: (id, data) => api.post(`/stock/${id}/restock`, data),
  delete: (id) => api.delete(`/stock/${id}`),
  getTransactions: (params) => api.get('/stock/transactions', { params }),
  getItemTransactions: (id, params) => api.get(`/stock/${id}/transactions`, { params }),
  getValuation: () => api.get('/stock/valuation'),
  getValuationByCategory: () => api.get('/stock/valuation/by-category'),
  getCOGS: (params) => api.get('/stock/cogs', { params }),
  getCategories: () => api.get('/stock/categories'),
  createCategory: (data) => api.post('/stock/categories', data),
  deleteCategory: (id) => api.delete(`/stock/categories/${id}`),
  getExpiring: (params) => api.get('/stock/expiring', { params }),
  getExpired: () => api.get('/stock/expired'),
  getBatches: (id) => api.get(`/stock/${id}/batches`),
  createBatch: (id, data) => api.post(`/stock/${id}/batches`, data),
  adjust: (id, data) => api.post(`/stock/${id}/adjust`, data),
  getReorderSuggestions: () => api.get('/stock/reorder-suggestions'),
  lookupByBarcode: (barcode) => api.get(`/stock/barcode/${encodeURIComponent(barcode)}`),
};

// Orders API
export const ordersAPI = {
  getAll: (params) => api.get('/orders', { params }),
  getActive: () => api.get('/orders/active'),
  getHistory: (params) => api.get('/orders/history', { params }),
  getById: (id) => api.get(`/orders/${id}`),
  create: (data) => api.post('/orders', data),
  addItems: (orderId, items) => api.post(`/orders/${orderId}/items`, { items }),
  voidItem: (orderId, itemId, reason) => api.delete(`/orders/${orderId}/items/${itemId}`, { data: { reason } }),
  cancelOrder: (orderId, reason) => api.put(`/orders/${orderId}/cancel`, { reason }),
  updateStatus: (orderId, status) => {
    return api.put(`/orders/${orderId}/status`, { status }).catch(err => {
      // Handle conflict errors (409)
      if (err.response?.status === 409) {
        const error = new Error(err.response?.data?.message || 'Order is being modified on another terminal');
        error.conflict = true;
        error.response = err.response;
        throw error;
      }
      throw err;
    });
  },
  refund: (orderId, data) => api.post(`/orders/${orderId}/refund`, data),
  getRefunds: (orderId) => api.get(`/orders/${orderId}/refunds`),
  split: (orderId, splits) => api.post(`/orders/${orderId}/split`, { splits }),
  getSplits: (orderId) => api.get(`/orders/${orderId}/splits`),
  paySplit: (orderId, splitId, payments) => api.post(`/orders/${orderId}/splits/${splitId}/payment`, { payments }),
  transfer: (orderId, data) => api.post(`/orders/${orderId}/transfer`, data),
  merge: (orderId, data) => api.post(`/orders/${orderId}/merge`, data),
  refireItem: (orderId, itemId, reason) => api.post(`/orders/${orderId}/items/${itemId}/refire`, { reason }),
  reprint: (orderId, station_id) => api.post(`/orders/${orderId}/reprint`, { station_id }),
  openItem: (orderId, data) => api.post(`/orders/${orderId}/open-item`, data),
  processPayment: (orderId, payments) => api.post(`/orders/${orderId}/payment`, { payments }),
};

// Restaurant Areas API
export const areasAPI = {
  getAll: () => api.get('/areas'),
  create: (data) => api.post('/areas', data),
  update: (id, data) => api.put(`/areas/${id}`, data),
  delete: (id) => api.delete(`/areas/${id}`),
};

// Restaurant Tables API
export const tablesAPI = {
  getAll: (params) => api.get('/tables', { params }),
  getById: (id) => api.get(`/tables/${id}`),
  create: (data) => api.post('/tables', data),
  update: (id, data) => api.put(`/tables/${id}`, data),
  delete: (id) => api.delete(`/tables/${id}`),
  updateStatus: (id, status) => api.put(`/tables/${id}/status`, { status }),
  open: (id, covers) => api.post(`/tables/${id}/open`, { covers }),
  close: (id) => api.post(`/tables/${id}/close`),
  transfer: (id, to_table_id) => api.post(`/tables/${id}/transfer`, { to_table_id }),
  merge: (id, merge_table_id) => api.post(`/tables/${id}/merge`, { merge_table_id }),
  getOrder: (id) => api.get(`/tables/${id}/order`),
};

// Reservations API
export const reservationsAPI = {
  getAll: (params) => api.get('/reservations', { params }),
  create: (data) => api.post('/reservations', data),
  update: (id, data) => api.put(`/reservations/${id}`, data),
  delete: (id) => api.delete(`/reservations/${id}`),
  seat: (id) => api.post(`/reservations/${id}/seat`),
  complete: (id) => api.post(`/reservations/${id}/complete`),
  cancel: (id) => api.post(`/reservations/${id}/cancel`),
  noShow: (id) => api.post(`/reservations/${id}/no-show`),
};

// Suppliers API
export const suppliersAPI = {
  getAll: (params) => api.get('/suppliers', { params }),
  getById: (id) => api.get(`/suppliers/${id}`),
  create: (data) => api.post('/suppliers', data),
  update: (id, data) => api.put(`/suppliers/${id}`, data),
  delete: (id) => api.delete(`/suppliers/${id}`),
  getStats: (id) => api.get(`/suppliers/${id}/stats`),
};

// Discounts API
export const discountsAPI = {
  getAll: (params) => api.get('/discounts', { params }),
  getById: (id) => api.get(`/discounts/${id}`),
  create: (data) => api.post('/discounts', data),
  update: (id, data) => api.put(`/discounts/${id}`, data),
  delete: (id) => api.delete(`/discounts/${id}`),
};

// Refunds API
export const refundsAPI = {
  getAll: (params) => api.get('/refunds', { params }),
  getByOrder: (orderId) => api.get(`/orders/${orderId}/refunds`),
};

// Shifts API
export const shiftsAPI = {
  open: (data) => api.post('/shifts/open', data),
  close: (data) => api.post('/shifts/close', data),
  getCurrent: () => api.get('/shifts/current'),
  addCashMovement: (data) => api.post('/shifts/current/cash-movement', data),
  getReport: (id, type) => api.get(`/shifts/${id}/report`, { params: { type } }),
  getAll: (params) => api.get('/shifts', { params }),
};

// Staff API
export const staffAPI = {
  getPerformance: (params) => api.get('/staff/performance', { params }),
  getStats: (id, params) => api.get(`/staff/${id}/stats`, { params }),
};

// Audit Logs API
export const auditLogsAPI = {
  getAll: (params) => api.get('/audit-logs', { params }),
};

// Delivery API
export const deliveryAPI = {
  create: (orderId, data) => api.post(`/orders/${orderId}/delivery`, data),
  updateStatus: (id, data) => api.put(`/deliveries/${id}/status`, data),
  assignDriver: (id, driver_id, driver_name) => api.put(`/deliveries/${id}/status`, { status: 'assigned', driver_id, driver_name }),
  getAll: (params) => api.get('/deliveries', { params }),
};

// Gift Cards API
export const giftCardsAPI = {
  getAll: (params) => api.get('/gift-cards', { params }),
  issue: (data) => api.post('/gift-cards', data),
  redeem: (id, data) => api.post(`/gift-cards/${id}/redeem`, data),
  checkBalance: (cardNumber) => api.get(`/gift-cards/${cardNumber}`),
};

// Waitlist API
export const waitlistAPI = {
  add: (data) => api.post('/waitlist', data),
  getAll: (params) => api.get('/waitlist', { params }),
  seat: (id) => api.put(`/waitlist/${id}/seat`),
};

// Held Orders API
export const heldOrdersAPI = {
  save: (data) => api.post('/held-orders', data),
  getAll: () => api.get('/held-orders'),
  delete: (id) => api.delete(`/held-orders/${id}`),
};

// Sync API (PWA/Offline)
export const syncAPI = {
  getMenu: () => api.get('/sync/menu'),
  syncOrders: (orders) => api.post('/sync/orders', { orders }),
  check: () => api.get('/sync/check'),
};

// Receipt API
export const receiptAPI = {
  getData: (orderId) => api.get(`/orders/${orderId}/receipt-data`),
  getPDF: (orderId) => api.get(`/orders/${orderId}/receipt`, { responseType: 'blob' }),
};

// Tax & Advanced Reports API
export const reportsAPI = {
  sales: (params) => api.get('/reports/sales', { params }),
  inventory: (params) => api.get('/reports/inventory', { params }),
  customers: (params) => api.get('/reports/customers', { params }),
  payments: (params) => api.get('/reports/payments', { params }),
  tax: (params) => api.get('/reports/tax', { params }),
  profitLoss: (params) => api.get('/reports/profit-loss', { params }),
  hourlySales: (params) => api.get('/reports/hourly-sales', { params }),
  productMix: (params) => api.get('/reports/product-mix', { params }),
  voidWaste: (params) => api.get('/reports/void-waste', { params }),
  salesCSV: (params) => api.get('/reports/sales', { params: { ...params, format: 'csv' }, responseType: 'blob' }),
};

// Accounting Export API
export const accountingAPI = {
  xeroJournal: (params) => api.get('/export/xero-journal', { params, responseType: 'blob' }),
};

// Public API (no auth — but passes X-Tenant-ID so localhost dev works)
// In production the tenant is resolved from the subdomain; the header is a fallback for local dev.
const publicAxios = axios.create();
publicAxios.interceptors.request.use((config) => {
  const tid = Cookies.get('tenant_id');
  if (tid) config.headers['X-Tenant-ID'] = tid;
  const ctoken = Cookies.get('customer_token');
  if (ctoken) config.headers.Authorization = `Bearer ${ctoken}`;
  return config;
});

export const publicAPI = {
  getMenu: () => publicAxios.get(`${API_BASE_URL}/public/menu`),
  getRestaurant: () => publicAxios.get(`${API_BASE_URL}/public/restaurant`),
  placeOrder: (data) => publicAxios.post(`${API_BASE_URL}/public/orders`, data),
  trackOrder: (orderNumber) => publicAxios.get(`${API_BASE_URL}/public/orders/${orderNumber}/status`),
  getTableMenu: (tableId) => publicAxios.get(`${API_BASE_URL}/public/tables/${tableId}/menu`),
  placeTableOrder: (tableId, data) => publicAxios.post(`${API_BASE_URL}/public/tables/${tableId}/order`, data),
  callWaiter: (tableId) => publicAxios.post(`${API_BASE_URL}/public/tables/${tableId}/call-waiter`),
  getDeliveryZones: () => publicAxios.get(`${API_BASE_URL}/public/delivery-zones`),
  calculateDeliveryFee: (data) => publicAxios.post(`${API_BASE_URL}/public/delivery-zones/calculate-fee`, data),
  getMenuRecommendations: (itemId, opts = {}) => publicAxios.get(`${API_BASE_URL}/public/menu/recommendations`, { params: { item_id: itemId, types: opts.types, limit: opts.limit } }),
  getCartRecommendations: (itemIds, limit) => publicAxios.get(`${API_BASE_URL}/public/menu/cart-recommendations`, { params: { item_ids: itemIds.join(','), limit } }),
  getPairings: (itemId) => publicAxios.get(`${API_BASE_URL}/public/menu/pairings`, { params: { item_id: itemId } }),
  getMenuBundles: () => publicAxios.get(`${API_BASE_URL}/public/menu/bundles`),
  getMenuSpecials: () => publicAxios.get(`${API_BASE_URL}/public/menu/specials`),
  getTenantBranding: (slug) => publicAxios.get(`${API_BASE_URL}/public/tenant/${slug}/branding`),
  getMenuTrending: () => publicAxios.get(`${API_BASE_URL}/public/menu/trending`),
  submitFeedback: (orderNumber, data) => publicAxios.post(`${API_BASE_URL}/public/orders/${orderNumber}/feedback`, data),
  getPaymentConfig: () => publicAxios.get(`${API_BASE_URL}/public/payments/config`),
  createPaymentIntent: (data) => publicAxios.post(`${API_BASE_URL}/public/payments/create-intent`, data),
  confirmPayment: (data) => publicAxios.post(`${API_BASE_URL}/public/payments/confirm`, data),
  createGroupOrder: (data) => publicAxios.post(`${API_BASE_URL}/public/group-orders`, data),
  getGroupOrder: (code) => publicAxios.get(`${API_BASE_URL}/public/group-orders/${code}`),
  addGroupOrderItems: (code, data) => publicAxios.post(`${API_BASE_URL}/public/group-orders/${code}/items`, data),
  checkoutGroupOrder: (code, data) => publicAxios.post(`${API_BASE_URL}/public/group-orders/${code}/checkout`, data),
};

// Customer API (authenticated - uses api instance which includes auth token)
export const customerAPI = {
  register: (data) => publicAxios.post(`${API_BASE_URL}/public/customers/register`, data),
  login: (data) => publicAxios.post(`${API_BASE_URL}/public/customers/login`, data),
  getProfile: () => api.get('/public/customers/me'),
  updateProfile: (data) => api.put('/public/customers/me', data),
  getAddresses: () => api.get('/public/customers/me/addresses'),
  addAddress: (data) => api.post('/public/customers/me/addresses', data),
  getFavorites: () => api.get('/public/customers/me/favorites'),
  addFavorite: (menuItemId) => api.post('/public/customers/me/favorites', { menu_item_id: menuItemId }),
  removeFavorite: (menuItemId) => api.delete(`/public/customers/me/favorites/${menuItemId}`),
  getOrders: (params) => api.get('/public/customers/me/orders', { params }),
  getOrder: (orderId) => api.get(`/public/customers/me/orders/${orderId}`),
  getLoyalty: () => api.get('/public/customers/me/loyalty'),
  redeemPoints: (data) => api.post('/public/customers/me/loyalty/redeem', data),
};

// Scheduling API
export const schedulingAPI = {
  getAll: (params) => api.get('/schedules', { params }),
  create: (data) => api.post('/schedules', data),
  update: (id, data) => api.put(`/schedules/${id}`, data),
  delete: (id) => api.delete(`/schedules/${id}`),
  getAvailability: (userId) => api.get(`/availability/${userId}`),
  setAvailability: (userId, availability) => api.put(`/availability/${userId}`, { availability }),
  clockIn: () => api.post('/clock/in'),
  clockOut: () => api.post('/clock/out'),
  getLaborCost: (params) => api.get('/labor/cost', { params }),
};

// Locations API
export const locationsAPI = {
  getAll: () => api.get('/locations'),
  create: (data) => api.post('/locations', data),
  update: (id, data) => api.put(`/locations/${id}`, data),
  delete: (id) => api.delete(`/locations/${id}`),
};

// CRM API
export const segmentsAPI = {
  getAll: () => api.get('/segments'),
  create: (data) => api.post('/segments', data),
};

export const campaignsAPI = {
  getAll: () => api.get('/campaigns'),
  create: (data) => api.post('/campaigns', data),
  send: (id) => api.post(`/campaigns/${id}/send`),
};

export const customerRecommendationsAPI = {
  get: (customerId) => api.get(`/customers/${customerId}/recommendations`),
};

// API Keys & Webhooks
export const apiKeysAPI = {
  getAll: () => api.get('/api-keys'),
  create: (data) => api.post('/api-keys', data),
  delete: (id) => api.delete(`/api-keys/${id}`),
};

export const webhooksAPI = {
  getAll: () => api.get('/webhooks'),
  create: (data) => api.post('/webhooks', data),
  delete: (id) => api.delete(`/webhooks/${id}`),
};

// Super Admin API - separate instance for super admin authentication
export const superAdminApi = axios.create({
  baseURL: SERVER_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach super admin token from cookies on every request
superAdminApi.interceptors.request.use((config) => {
  const token = Cookies.get('super_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

superAdminApi.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      Cookies.remove('super_admin_token');
      Cookies.remove('super_admin_user');
      if (
        window.location.pathname.startsWith('/super-admin') &&
        window.location.pathname !== '/super-admin/login'
      ) {
        window.location.href = '/super-admin/login';
      }
    }
    return Promise.reject(error);
  }
);

/** Super Admin: menu OCR import for a tenant (multipart + JSON commit). */
export const superAdminMenuImportAPI = {
  importPreview: (tenantId, formData) =>
    superAdminApi.post(`/api/saas/tenants/${tenantId}/menu-import-preview`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  importCommit: (tenantId, payload) =>
    superAdminApi.post(`/api/saas/tenants/${tenantId}/menu-import-commit`, payload),
};

// ── Marketplace Vendor Portal API ─────────────────────────────────────────────
// Uses a separate axios instance so vendor JWTs don't conflict with POS auth tokens.

export const vendorPortalApi = axios.create({
  baseURL: SERVER_URL,
  headers: { 'Content-Type': 'application/json' },
});

vendorPortalApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('vendor_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

vendorPortalApi.interceptors.response.use(
  (r) => r,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('vendor_token');
      localStorage.removeItem('vendor_user');
      if (window.location.pathname.startsWith('/vendor-portal') &&
          window.location.pathname !== '/vendor-portal/login') {
        window.location.href = '/vendor-portal/login';
      }
    }
    return Promise.reject(error);
  }
);

export const vendorAuthAPI = {
  signup: (data) => vendorPortalApi.post('/api/marketplace/vendors/signup', data),
  login: (data) => vendorPortalApi.post('/api/marketplace/vendors/login', data),
  me: () => vendorPortalApi.get('/api/marketplace/vendors/me'),
  updateProfile: (vendorId, data) => vendorPortalApi.put(`/api/marketplace/vendors/${vendorId}`, data),
};

export const vendorListingsAPI = {
  getAll: (vendorId) => vendorPortalApi.get(`/api/marketplace/vendors/${vendorId}/listings`),
  create: (vendorId, data) => vendorPortalApi.post(`/api/marketplace/vendors/${vendorId}/listings`, data),
  update: (vendorId, id, data) => vendorPortalApi.put(`/api/marketplace/vendors/${vendorId}/listings/${id}`, data),
  remove: (vendorId, id) => vendorPortalApi.delete(`/api/marketplace/vendors/${vendorId}/listings/${id}`),
};

export const vendorOffersAPI = {
  getAll: (vendorId) => vendorPortalApi.get(`/api/marketplace/vendors/${vendorId}/offers`),
  create: (vendorId, data) => vendorPortalApi.post(`/api/marketplace/vendors/${vendorId}/offers`, data),
  update: (vendorId, id, data) => vendorPortalApi.put(`/api/marketplace/vendors/${vendorId}/offers/${id}`, data),
  remove: (vendorId, id) => vendorPortalApi.delete(`/api/marketplace/vendors/${vendorId}/offers/${id}`),
};

export const vendorDashboardAPI = {
  stats: (vendorId) => vendorPortalApi.get(`/api/marketplace/vendors/${vendorId}/dashboard`),
};

// ── Superadmin Marketplace API ────────────────────────────────────────────────

export const superAdminMarketplaceAPI = {
  getVendors: (params) => superAdminApi.get('/api/super-admin/marketplace/vendors', { params }),
  getPendingCount: () => superAdminApi.get('/api/super-admin/marketplace/vendors/pending-count'),
  getVendor: (id) => superAdminApi.get(`/api/super-admin/marketplace/vendors/${id}`),
  approveVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/approve`, { notes }),
  rejectVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/reject`, { notes }),
  suspendVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/suspend`, { notes }),
  reinstateVendor: (id) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/reinstate`),
  updateVendor: (id, data) => superAdminApi.put(`/api/super-admin/marketplace/vendors/${id}`, data),
  setCommission: (id, rate) => superAdminApi.put(`/api/super-admin/marketplace/vendors/${id}/commission`, { commission_rate: rate }),
  pauseOffer: (offerId, reason) => superAdminApi.post(`/api/super-admin/marketplace/offers/${offerId}/pause`, { reason }),
  hideListing: (listingId, reason) => superAdminApi.post(`/api/super-admin/marketplace/listings/${listingId}/hide`, { reason }),
  getConsumers: (params) => superAdminApi.get('/api/super-admin/marketplace/consumers', { params }),
  disableConsumer: (id) => superAdminApi.post(`/api/super-admin/marketplace/consumers/${id}/disable`),
  getRedemptions: (params) => superAdminApi.get('/api/super-admin/marketplace/redemptions', { params }),
  getSyncHealth: () => superAdminApi.get('/api/super-admin/marketplace/sync-health'),
  getAnalytics: () => superAdminApi.get('/api/super-admin/marketplace/analytics'),
};

// Recommendation management (admin, authenticated)
export const recommendationsAPI = {
  getForItem: (itemId) => api.get(`/menu-items/${itemId}/recommendations`),
  create: (itemId, data) => api.post(`/menu-items/${itemId}/recommendations`, data),
  update: (itemId, recId, data) => api.put(`/menu-items/${itemId}/recommendations/${recId}`, data),
  remove: (itemId, recId) => api.delete(`/menu-items/${itemId}/recommendations/${recId}`),
};

// Kitchen Stations API
export const kitchenStationsAPI = {
  getAll: () => api.get('/kitchen-stations'),
  create: (data) => api.post('/kitchen-stations', data),
  update: (id, data) => api.put(`/kitchen-stations/${id}`, data),
};

// Recipes API
export const recipesAPI = {
  getAll: (params) => api.get('/recipes', { params }),
  getById: (id) => api.get(`/recipes/${id}`),
  create: (data) => api.post('/recipes', data),
  update: (id, data) => api.put(`/recipes/${id}`, data),
  remove: (id) => api.delete(`/recipes/${id}`),
  linkToMenuItem: (menuItemId, data) => api.post(`/menu-items/${menuItemId}/recipes`, data),
  unlinkFromMenuItem: (menuItemId, recipeId) => api.delete(`/menu-items/${menuItemId}/recipes/${recipeId}`),
  uploadImage: (id, file) => { const fd = new FormData(); fd.append('image', file); return api.post(`/recipes/${id}/image`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }); },
  costBreakdown: (id) => api.get(`/recipes/${id}/cost-breakdown`),
  duplicate: (id) => api.post(`/recipes/${id}/duplicate`),
};

// Prep Lists API
export const prepListsAPI = {
  getAll: (params) => api.get('/prep-lists', { params }),
  getById: (id) => api.get(`/prep-lists/${id}`),
  generate: (data) => api.post('/prep-lists/generate', data),
  create: (data) => api.post('/prep-lists', data),
  update: (id, data) => api.put(`/prep-lists/${id}`, data),
  updateItem: (listId, itemId, data) => api.put(`/prep-lists/${listId}/items/${itemId}`, data),
  completeItem: (listId, itemId, data) => api.post(`/prep-lists/${listId}/complete-item`, { item_id: itemId, ...data }),
};

// Waste Log API
export const wasteLogAPI = {
  create: (data) => api.post('/waste-log', data),
  getAll: (params) => api.get('/waste-log', { params }),
  getSummary: (params) => api.get('/waste-log/summary', { params }),
};

// Prep Counts (On-Hand) API
export const prepCountsAPI = {
  record: (data) => api.post('/prep-counts', data),
  getLatest: (params) => api.get('/prep-counts', { params }),
};

// Food Cost Variance API
export const varianceAPI = {
  get: (params) => api.get('/reports/food-cost-variance', { params }),
};

// Checklists API
export const checklistsAPI = {
  getTemplates: (params) => api.get('/checklist-templates', { params }),
  getTemplate: (id) => api.get(`/checklist-templates/${id}`),
  createTemplate: (data) => api.post('/checklist-templates', data),
  updateTemplate: (id, data) => api.put(`/checklist-templates/${id}`, data),
  deleteTemplate: (id) => api.delete(`/checklist-templates/${id}`),
  generate: (data) => api.post('/checklists/generate', data),
  redistribute: (data) => api.post('/checklists/redistribute', data),
  getGenerationLog: (params) => api.get('/checklists/generation-log', { params }),
  getAll: (params) => api.get('/checklists', { params }),
  getById: (id) => api.get(`/checklists/${id}`),
  updateItem: (checklistId, itemId, data) => api.put(`/checklists/${checklistId}/items/${itemId}`, data),
  approve: (id, data) => api.post(`/checklists/${id}/approve`, data),
  acknowledgeCritical: (id) => api.post(`/checklists/${id}/acknowledge-critical`),
};

// Seed Data Import (tenant self-service)
export const seedDataAPI = {
  importForTenant: (opts) => api.post('/tenant/import-seed-data', opts),
};

// Advanced Par Levels & Occasions API
export const parLevelAPI = {
  getSchedule: (itemId) => api.get(`/kitchen-items/${itemId}/par-schedule`),
  setSchedule: (itemId, schedule) => api.put(`/kitchen-items/${itemId}/par-schedule`, { schedule }),
  getEffectivePar: (itemId, date) => api.get(`/kitchen-items/${itemId}/effective-par`, { params: { date } }),
  suggestSchedules: () => api.get('/kitchen-items/suggest-par-schedule'),
  // Occasions
  getOccasions: (params) => api.get('/occasions', { params }),
  createOccasion: (data) => api.post('/occasions', data),
  updateOccasion: (id, data) => api.put(`/occasions/${id}`, data),
  deleteOccasion: (id) => api.delete(`/occasions/${id}`),
  getOccasionOverrides: (id) => api.get(`/occasions/${id}/overrides`),
  setOccasionOverrides: (id, overrides) => api.put(`/occasions/${id}/overrides`, { overrides }),
  seedDefaults: () => api.post('/occasions/seed-defaults'),
  // Sales patterns
  computePatterns: (weeks) => api.post('/sales-patterns/compute', null, { params: { weeks } }),
  getPatterns: (dayOfWeek) => api.get(`/sales-patterns/${dayOfWeek}`),
  // Smart forecast preview
  getForecast: (date, buffer) => api.get('/prep-forecast', { params: { date, buffer } }),
};

// Unified Kitchen Items API (BOM model)
export const kitchenItemsAPI = {
  getAll: (params) => api.get('/kitchen-items', { params }),
  getById: (id) => api.get(`/kitchen-items/${id}`),
  create: (data) => api.post('/kitchen-items', data),
  update: (id, data) => api.put(`/kitchen-items/${id}`, data),
  remove: (id) => api.delete(`/kitchen-items/${id}`),
  adjust: (id, data) => api.post(`/kitchen-items/${id}/adjust`, data),
  // BOM management
  addBOM: (id, data) => api.post(`/kitchen-items/${id}/bom`, data),
  removeBOM: (id, childId) => api.delete(`/kitchen-items/${id}/bom/${childId}`),
  // Cost & availability
  getCost: (id) => api.get(`/kitchen-items/${id}/cost`),
  recalculateAllCosts: () => api.post('/kitchen-items/recalculate-costs'),
  explodeBOM: (id, qty) => api.get(`/kitchen-items/${id}/explode`, { params: { quantity: qty } }),
  checkAvailability: (id, qty) => api.get(`/kitchen-items/${id}/availability`, { params: { quantity: qty } }),
  // Prep production
  completePrepProduction: (id, data) => api.post(`/kitchen-items/${id}/prep`, data),
  // Transactions
  getTransactions: (id, params) => api.get(`/kitchen-items/${id}/transactions`, { params }),
  // Reorder suggestions (demand-driven)
  getReorderSuggestions: (params) => api.get('/kitchen-items/reorder-suggestions', { params }),
  // Menu item components
  getMenuItemComponents: (menuItemId) => api.get(`/menu-items/${menuItemId}/components`),
  setMenuItemComponents: (menuItemId, components) => api.put(`/menu-items/${menuItemId}/components`, { components }),
  getMenuItemFoodCost: (menuItemId) => api.get(`/menu-items/${menuItemId}/food-cost`),
};

export const inventoryCountsAPI = {
  getAll: (params) => api.get('/inventory-counts', { params }),
  getById: (id) => api.get(`/inventory-counts/${id}`),
  create: (data) => api.post('/inventory-counts', data),
  submitLines: (id, lines) => api.put(`/inventory-counts/${id}/lines`, { lines }),
  approve: (id) => api.post(`/inventory-counts/${id}/approve`),
  reject: (id, notes) => api.post(`/inventory-counts/${id}/reject`, { notes }),
};

// Advanced Purchasing API (chef workflow)
export const purchasingAPI = {
  getDashboard: () => api.get('/purchasing/dashboard'),
  getSupplierSchedule: (id) => api.get(`/purchasing/supplier/${id}/schedule`),
  getSupplierItems: (id) => api.get(`/purchasing/supplier/${id}/items`),
  getSupplierOrders: (id) => api.get(`/purchasing/supplier/${id}/orders`),
  getSupplierPerformance: (id) => api.get(`/purchasing/supplier/${id}/performance`),
  buildOrder: (data) => api.post('/purchasing/build-order', data),
  sendOrder: (poId, data) => api.post(`/purchasing/send-order/${poId}`, data),
  getOrderPreview: (poId) => api.get(`/purchasing/preview/${poId}`),
  getPlainText: (poId) => api.get(`/purchasing/plaintext/${poId}`),
  receive: (poId, data) => api.post(`/purchasing/receive/${poId}`, data),
  reconcile: (poId) => api.post(`/purchasing/reconcile/${poId}`),
  getPriceHistory: (itemId) => api.get(`/purchasing/price-history/${itemId}`),
  amendOrder: (poId, data) => api.post(`/purchasing/amend/${poId}`, data),
};

// Purchase Orders API (legacy, kept for backward compat)
export const purchaseOrdersAPI = {
  getAll: (params) => api.get('/purchase-orders', { params }),
  getById: (id) => api.get(`/purchase-orders/${id}`),
  create: (data) => api.post('/purchase-orders', data),
  suggest: () => api.post('/purchase-orders/suggest'),
  autoDraft: () => api.post('/purchase-orders/auto-draft'),
  update: (id, data) => api.put(`/purchase-orders/${id}`, data),
  updateStatus: (id, status) => api.put(`/purchase-orders/${id}/status`, { status }),
  receive: (id, items) => api.post(`/purchase-orders/${id}/receive`, { items }),
};

export default api;
