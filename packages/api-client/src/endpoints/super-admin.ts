import type { AxiosInstance } from 'axios';
import type {
  Tenant,
  MarketplaceVendor,
  VendorOffer,
  VendorListing,
} from '@tkawa/shared-types';

/**
 * Super Admin API — uses a separate AxiosInstance with super-admin auth.
 * All paths are relative to the server root (not /api/).
 */
export function createSuperAdminAPI(client: AxiosInstance) {
  return {
    // Tenants
    getTenants: (params?: Record<string, any>) =>
      client.get<Tenant[]>('/api/saas/tenants', { params }),
    getTenant: (id: number) =>
      client.get<Tenant>(`/api/saas/tenants/${id}`),
    createTenant: (data: Partial<Tenant>) =>
      client.post<Tenant>('/api/saas/tenants', data),
    updateTenant: (id: number, data: Partial<Tenant>) =>
      client.put<Tenant>(`/api/saas/tenants/${id}`, data),
    deleteTenant: (id: number) =>
      client.delete(`/api/saas/tenants/${id}`),

    // Menu OCR import for tenant
    menuImportPreview: (tenantId: number, formData: FormData) =>
      client.post(`/api/saas/tenants/${tenantId}/menu-import-preview`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    menuImportCommit: (tenantId: number, payload: any) =>
      client.post(`/api/saas/tenants/${tenantId}/menu-import-commit`, payload),
  };
}

/**
 * Super Admin Marketplace API — manages vendors, offers, listings, consumers,
 * redemptions, and analytics from the platform admin perspective.
 */
export function createSuperAdminMarketplaceAPI(client: AxiosInstance) {
  return {
    getVendors: (params?: Record<string, any>) =>
      client.get<MarketplaceVendor[]>('/api/super-admin/marketplace/vendors', { params }),
    getPendingCount: () =>
      client.get<{ count: number }>('/api/super-admin/marketplace/vendors/pending-count'),
    getVendor: (id: number) =>
      client.get<MarketplaceVendor>(`/api/super-admin/marketplace/vendors/${id}`),
    approveVendor: (id: number, notes?: string) =>
      client.post(`/api/super-admin/marketplace/vendors/${id}/approve`, { notes }),
    rejectVendor: (id: number, notes?: string) =>
      client.post(`/api/super-admin/marketplace/vendors/${id}/reject`, { notes }),
    suspendVendor: (id: number, notes?: string) =>
      client.post(`/api/super-admin/marketplace/vendors/${id}/suspend`, { notes }),
    reinstateVendor: (id: number) =>
      client.post(`/api/super-admin/marketplace/vendors/${id}/reinstate`),
    updateVendor: (id: number, data: Partial<MarketplaceVendor>) =>
      client.put(`/api/super-admin/marketplace/vendors/${id}`, data),
    setCommission: (id: number, rate: number) =>
      client.put(`/api/super-admin/marketplace/vendors/${id}/commission`, { commission_rate: rate }),
    pauseOffer: (offerId: number, reason?: string) =>
      client.post(`/api/super-admin/marketplace/offers/${offerId}/pause`, { reason }),
    hideListing: (listingId: number, reason?: string) =>
      client.post(`/api/super-admin/marketplace/listings/${listingId}/hide`, { reason }),
    getConsumers: (params?: Record<string, any>) =>
      client.get<any[]>('/api/super-admin/marketplace/consumers', { params }),
    disableConsumer: (id: number) =>
      client.post(`/api/super-admin/marketplace/consumers/${id}/disable`),
    getRedemptions: (params?: Record<string, any>) =>
      client.get<any[]>('/api/super-admin/marketplace/redemptions', { params }),
    getSyncHealth: () =>
      client.get<any>('/api/super-admin/marketplace/sync-health'),
    getAnalytics: () =>
      client.get<any>('/api/super-admin/marketplace/analytics'),
  };
}
