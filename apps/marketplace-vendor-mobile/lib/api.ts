import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import * as storage from './storage';

// Default port kept in sync with @tkawa/config (packages/config/ports.js): MARKETPLACE_API=4100
const BASE_URL = __DEV__
  ? 'http://localhost:4100'
  : 'https://api.tkawa.com.au';

const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT to every request
api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await storage.getItem('vendor_auth_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- Auth ---
export async function loginVendor(email: string, password: string) {
  const { data } = await api.post('/api/vendor/auth/login', { email, password });
  return data;
}

export async function getVendorMe() {
  const { data } = await api.get('/api/vendor/me');
  return data;
}

// --- Analytics / Dashboard ---
export async function getVendorAnalytics() {
  const { data } = await api.get('/api/vendor/analytics');
  return data;
}

// --- Redemptions ---
export async function scanRedemption(qrToken: string) {
  const { data } = await api.post('/api/vendor/redemptions/scan', { qr_token: qrToken });
  return data;
}

export async function confirmRedemption(claimedOfferId: number, billAmountCents: number) {
  const { data } = await api.post('/api/vendor/redemptions/confirm', {
    claimed_offer_id: claimedOfferId,
    bill_amount_cents: billAmountCents,
  });
  return data;
}

export async function getRedemptions(limit = 20, offset = 0) {
  const { data } = await api.get('/api/vendor/redemptions', { params: { limit, offset } });
  return data;
}

// --- Orders ---
export async function getVendorOrders(status?: string) {
  const { data } = await api.get('/api/vendor/orders', { params: status ? { status } : {} });
  return data;
}

export async function updateOrderStatus(
  orderId: number,
  status: 'confirmed' | 'preparing' | 'ready' | 'collected' | 'cancelled'
) {
  const { data } = await api.put(`/api/vendor/orders/${orderId}/status`, { status });
  return data;
}

// --- Offers ---
export async function getVendorOffers() {
  const { data } = await api.get('/api/vendor/offers');
  return data;
}

export async function toggleOffer(offerId: number) {
  const { data } = await api.put(`/api/vendor/offers/${offerId}/toggle`);
  return data;
}

// --- Notifications ---
export async function getVendorNotifications() {
  const { data } = await api.get('/api/vendor/notifications');
  return data;
}

export async function markVendorNotificationRead(notificationId: number) {
  const { data } = await api.put(`/api/vendor/notifications/${notificationId}/read`);
  return data;
}

export default api;
