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
  const token = await storage.getItem('auth_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- Auth ---
export async function registerConsumer(email: string, password: string, phone?: string) {
  const { data } = await api.post('/api/auth/consumer/register', { email, password, phone });
  return data;
}

export async function loginConsumer(email: string, password: string) {
  const { data } = await api.post('/api/auth/consumer/login', { email, password });
  return data;
}

export async function getMe() {
  const { data } = await api.get('/api/me');
  return data;
}

export async function updateProfile(updates: { name?: string; phone?: string; avatar_url?: string }) {
  const { data } = await api.put('/api/me', updates);
  return data;
}

// --- Venues ---
export async function getVenues(params?: {
  city?: string;
  cuisine?: string;
  search?: string;
  lat?: number;
  lng?: number;
  radius?: number;
  limit?: number;
  offset?: number;
}) {
  const { data } = await api.get('/api/venues', { params });
  return data;
}

export async function getVenueBySlug(slug: string) {
  const { data } = await api.get(`/api/venues/${slug}`);
  return data;
}

export async function getVenueMenu(slug: string) {
  const { data } = await api.get(`/api/venues/${slug}/menu`);
  return data;
}

export async function getVenueReviews(slug: string, limit = 20, offset = 0) {
  const { data } = await api.get(`/api/venues/${slug}/reviews`, { params: { limit, offset } });
  return data;
}

// --- Deals ---
export async function getDeals(params?: {
  city?: string;
  cuisine?: string;
  offer_type?: string;
  limit?: number;
  offset?: number;
}) {
  const { data } = await api.get('/api/deals', { params });
  return data;
}

export async function getNearbyDeals(lat: number, lng: number, radius = 10) {
  const { data } = await api.get('/api/deals/nearby', { params: { lat, lng, radius } });
  return data;
}

export async function claimDeal(dealId: number, timeslotId?: number) {
  const { data } = await api.post(`/api/deals/${dealId}/claim`, { timeslot_id: timeslotId });
  return data;
}

// --- My Deals ---
export async function getMyDeals(status?: string) {
  const { data } = await api.get('/api/my-deals', { params: status ? { status } : {} });
  return data;
}

export async function cancelClaim(claimId: number) {
  const { data } = await api.delete(`/api/my-deals/${claimId}/cancel`);
  return data;
}

// --- Wallet ---
export async function getWalletBalance() {
  const { data } = await api.get('/api/wallet');
  return data;
}

export async function getWalletTransactions(limit = 20, offset = 0) {
  const { data } = await api.get('/api/wallet/transactions', { params: { limit, offset } });
  return data;
}

export async function topUpWallet(amountCents: number) {
  const { data } = await api.post('/api/wallet/topup', { amount_cents: amountCents });
  return data;
}

// --- Orders ---
export async function createOrder(order: {
  venue_id: number;
  payment_method: 'wallet' | 'stripe';
  pickup_time?: string;
  special_instructions?: string;
  claimed_offer_id?: number;
  items: Array<{
    menu_item_id: number;
    quantity: number;
    modifiers?: any[];
    notes?: string;
  }>;
}) {
  const { data } = await api.post('/api/orders', order);
  return data;
}

export async function getOrder(orderId: number) {
  const { data } = await api.get(`/api/orders/${orderId}`);
  return data;
}

export async function getOrderHistory() {
  const { data } = await api.get('/api/orders');
  return data;
}

// --- Favourites ---
export async function addFavourite(venueId: number) {
  const { data } = await api.post(`/api/favourites/${venueId}`);
  return data;
}

export async function removeFavourite(venueId: number) {
  const { data } = await api.delete(`/api/favourites/${venueId}`);
  return data;
}

export async function getFavourites() {
  const { data } = await api.get('/api/favourites');
  return data;
}

// --- Reviews ---
export async function submitReview(venueId: number, rating: number, comment?: string, redemptionId?: number) {
  const { data } = await api.post('/api/reviews', {
    venue_id: venueId,
    rating,
    comment,
    redemption_id: redemptionId,
  });
  return data;
}

// --- Notifications ---
export async function getNotifications() {
  const { data } = await api.get('/api/notifications');
  return data;
}

export async function markNotificationRead(notificationId: number) {
  const { data } = await api.put(`/api/notifications/${notificationId}/read`);
  return data;
}

// --- Loyalty ---
export async function getLoyalty() {
  const { data } = await api.get('/api/loyalty');
  return data;
}

// --- Referral ---
export async function getReferral() {
  const { data } = await api.get('/api/referral');
  return data;
}

export default api;
