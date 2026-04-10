import { superAdminApi } from '../api';

export function useMarketplaceAdmin() {
  return {
    // Tenant-venue bridge
    getTenantVenue: (tenantId) => superAdminApi.get(`/api/super-admin/marketplace/tenant/${tenantId}/venue`),
    enableMarketplace: (tenantId) => superAdminApi.post(`/api/super-admin/marketplace/tenants/${tenantId}/enable`),
    importMenu: (tenantId) => superAdminApi.post(`/api/super-admin/marketplace/tenants/${tenantId}/import-menu`),
    upgradeVendor: (data) => superAdminApi.post('/api/super-admin/marketplace/upgrade-vendor', data),
    impersonateVenue: (venueId) => superAdminApi.post(`/api/super-admin/marketplace/venues/${venueId}/impersonate`),

    // Existing marketplace admin APIs (already in superAdminMarketplaceAPI but centralized here)
    getVendors: (params) => superAdminApi.get('/api/super-admin/marketplace/vendors', { params }),
    getVendor: (id) => superAdminApi.get(`/api/super-admin/marketplace/vendors/${id}`),
    approveVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/approve`, { notes }),
    suspendVendor: (id, notes) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/suspend`, { notes }),
    reinstateVendor: (id) => superAdminApi.post(`/api/super-admin/marketplace/vendors/${id}/reinstate`),
    pauseOffer: (offerId, reason) => superAdminApi.post(`/api/super-admin/marketplace/offers/${offerId}/pause`, { reason }),
    getAnalytics: () => superAdminApi.get('/api/super-admin/marketplace/analytics'),
    getSyncHealth: () => superAdminApi.get('/api/super-admin/marketplace/sync-health'),
  };
}
