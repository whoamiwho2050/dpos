import type { AxiosInstance } from 'axios';
import type {
  MarketplaceVendor,
  VendorListing,
  VendorOffer,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Vendor Auth (uses vendor portal client)
// ---------------------------------------------------------------------------
export function createVendorAuthAPI(client: AxiosInstance) {
  return {
    signup: (data: any) =>
      client.post<MarketplaceVendor>('/api/marketplace/vendors/signup', data),
    login: (data: { email: string; password: string }) =>
      client.post<{ token: string; vendor: MarketplaceVendor }>('/api/marketplace/vendors/login', data),
    me: () =>
      client.get<MarketplaceVendor>('/api/marketplace/vendors/me'),
    updateProfile: (vendorId: number, data: Partial<MarketplaceVendor>) =>
      client.put<MarketplaceVendor>(`/api/marketplace/vendors/${vendorId}`, data),
  };
}

// ---------------------------------------------------------------------------
// Vendor Listings
// ---------------------------------------------------------------------------
export function createVendorListingsAPI(client: AxiosInstance) {
  return {
    getAll: (vendorId: number) =>
      client.get<VendorListing[]>(`/api/marketplace/vendors/${vendorId}/listings`),
    create: (vendorId: number, data: Partial<VendorListing>) =>
      client.post<VendorListing>(`/api/marketplace/vendors/${vendorId}/listings`, data),
    update: (vendorId: number, id: number, data: Partial<VendorListing>) =>
      client.put<VendorListing>(`/api/marketplace/vendors/${vendorId}/listings/${id}`, data),
    remove: (vendorId: number, id: number) =>
      client.delete(`/api/marketplace/vendors/${vendorId}/listings/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Vendor Offers
// ---------------------------------------------------------------------------
export function createVendorOffersAPI(client: AxiosInstance) {
  return {
    getAll: (vendorId: number) =>
      client.get<VendorOffer[]>(`/api/marketplace/vendors/${vendorId}/offers`),
    create: (vendorId: number, data: Partial<VendorOffer>) =>
      client.post<VendorOffer>(`/api/marketplace/vendors/${vendorId}/offers`, data),
    update: (vendorId: number, id: number, data: Partial<VendorOffer>) =>
      client.put<VendorOffer>(`/api/marketplace/vendors/${vendorId}/offers/${id}`, data),
    remove: (vendorId: number, id: number) =>
      client.delete(`/api/marketplace/vendors/${vendorId}/offers/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Vendor Dashboard
// ---------------------------------------------------------------------------
export function createVendorDashboardAPI(client: AxiosInstance) {
  return {
    stats: (vendorId: number) =>
      client.get<any>(`/api/marketplace/vendors/${vendorId}/dashboard`),
  };
}
