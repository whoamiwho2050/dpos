import type { AxiosInstance } from 'axios';
import type {
  MenuItem,
  Order,
  GroupOrder,
  DeliveryZone,
} from '@tkawa/shared-types';

/**
 * Public API — unauthenticated endpoints.
 *
 * The caller should provide a separate AxiosInstance that does NOT attach
 * the admin auth token but does send X-Tenant-ID (and optionally the
 * customer_token).
 */
export function createPublicAPI(client: AxiosInstance) {
  return {
    getMenu: () =>
      client.get<MenuItem[]>('/public/menu'),
    getRestaurant: () =>
      client.get<any>('/public/restaurant'),
    placeOrder: (data: any) =>
      client.post<Order>('/public/orders', data),
    trackOrder: (orderNumber: string) =>
      client.get<any>(`/public/orders/${orderNumber}/status`),
    getTableMenu: (tableId: number) =>
      client.get<MenuItem[]>(`/public/tables/${tableId}/menu`),
    placeTableOrder: (tableId: number, data: any) =>
      client.post<Order>(`/public/tables/${tableId}/order`, data),
    callWaiter: (tableId: number) =>
      client.post(`/public/tables/${tableId}/call-waiter`),
    getDeliveryZones: () =>
      client.get<DeliveryZone[]>('/public/delivery-zones'),
    calculateDeliveryFee: (data: { address: string; [key: string]: any }) =>
      client.post<any>('/public/delivery-zones/calculate-fee', data),
    getMenuRecommendations: (itemId: number, opts?: { types?: string; limit?: number }) =>
      client.get<any[]>('/public/menu/recommendations', {
        params: { item_id: itemId, types: opts?.types, limit: opts?.limit },
      }),
    getCartRecommendations: (itemIds: number[], limit?: number) =>
      client.get<any[]>('/public/menu/cart-recommendations', {
        params: { item_ids: itemIds.join(','), limit },
      }),
    getPairings: (itemId: number) =>
      client.get<any[]>('/public/menu/pairings', { params: { item_id: itemId } }),
    getMenuBundles: () =>
      client.get<any[]>('/public/menu/bundles'),
    getMenuSpecials: () =>
      client.get<any[]>('/public/menu/specials'),
    getTenantBranding: (slug: string) =>
      client.get<any>(`/public/tenant/${slug}/branding`),
    getMenuTrending: () =>
      client.get<any[]>('/public/menu/trending'),
    submitFeedback: (orderNumber: string, data: any) =>
      client.post(`/public/orders/${orderNumber}/feedback`, data),
    getPaymentConfig: () =>
      client.get<any>('/public/payments/config'),
    createPaymentIntent: (data: any) =>
      client.post<any>('/public/payments/create-intent', data),
    confirmPayment: (data: any) =>
      client.post<any>('/public/payments/confirm', data),
    // Group orders
    createGroupOrder: (data: any) =>
      client.post<GroupOrder>('/public/group-orders', data),
    getGroupOrder: (code: string) =>
      client.get<GroupOrder>(`/public/group-orders/${code}`),
    addGroupOrderItems: (code: string, data: any) =>
      client.post(`/public/group-orders/${code}/items`, data),
    checkoutGroupOrder: (code: string, data: any) =>
      client.post(`/public/group-orders/${code}/checkout`, data),
  };
}
