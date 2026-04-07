import type { AxiosInstance } from 'axios';
import type {
  Customer,
  CustomerSavedAddress,
  CustomerFavorite,
  LoyaltyPoints,
  Order,
  CustomerRegisterRequest,
  CustomerLoginRequest,
} from '@tkawa/shared-types';

/**
 * Customer-facing API — register/login use the public client,
 * while profile endpoints use the authenticated client.
 *
 * The caller can supply two different AxiosInstances or the same one
 * depending on how auth is wired.
 */
export function createCustomerAPI(
  publicClient: AxiosInstance,
  authClient: AxiosInstance,
) {
  return {
    // Public (unauthenticated)
    register: (data: CustomerRegisterRequest) =>
      publicClient.post<{ token: string; customer: Customer }>('/public/customers/register', data),
    login: (data: CustomerLoginRequest) =>
      publicClient.post<{ token: string; customer: Customer }>('/public/customers/login', data),

    // Authenticated (customer token)
    getProfile: () =>
      authClient.get<Customer>('/public/customers/me'),
    updateProfile: (data: Partial<Customer>) =>
      authClient.put<Customer>('/public/customers/me', data),
    getAddresses: () =>
      authClient.get<CustomerSavedAddress[]>('/public/customers/me/addresses'),
    addAddress: (data: Partial<CustomerSavedAddress>) =>
      authClient.post<CustomerSavedAddress>('/public/customers/me/addresses', data),
    getFavorites: () =>
      authClient.get<CustomerFavorite[]>('/public/customers/me/favorites'),
    addFavorite: (menuItemId: number) =>
      authClient.post('/public/customers/me/favorites', { menu_item_id: menuItemId }),
    removeFavorite: (menuItemId: number) =>
      authClient.delete(`/public/customers/me/favorites/${menuItemId}`),
    getOrders: (params?: Record<string, any>) =>
      authClient.get<Order[]>('/public/customers/me/orders', { params }),
    getOrder: (orderId: number) =>
      authClient.get<Order>(`/public/customers/me/orders/${orderId}`),
    getLoyalty: () =>
      authClient.get<LoyaltyPoints>('/public/customers/me/loyalty'),
    redeemPoints: (data: { points: number; [key: string]: any }) =>
      authClient.post('/public/customers/me/loyalty/redeem', data),
  };
}
