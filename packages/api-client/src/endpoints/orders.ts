import type { AxiosInstance } from 'axios';
import type {
  Order,
  OrderItem,
  OrderSplit,
  Refund,
  HeldOrder,
  GroupOrder,
  CreateOrderRequest,
  AddOrderItemsRequest,
  UpdateOrderStatusRequest,
  VoidOrderItemRequest,
  SplitOrderRequest,
  TransferTableRequest,
  MergeOrdersRequest,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
export function createOrdersAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<Order[]>('/orders', { params }),
    getActive: () =>
      client.get<Order[]>('/orders/active'),
    getHistory: (params?: Record<string, any>) =>
      client.get<Order[]>('/orders/history', { params }),
    getById: (id: number) =>
      client.get<Order>(`/orders/${id}`),
    create: (data: CreateOrderRequest) =>
      client.post<Order>('/orders', data),
    addItems: (orderId: number, items: AddOrderItemsRequest['items']) =>
      client.post(`/orders/${orderId}/items`, { items }),
    voidItem: (orderId: number, itemId: number, reason?: string) =>
      client.delete(`/orders/${orderId}/items/${itemId}`, { data: { reason } }),
    cancelOrder: (orderId: number, reason?: string) =>
      client.put(`/orders/${orderId}/cancel`, { reason }),
    updateStatus: (orderId: number, status: string) =>
      client.put(`/orders/${orderId}/status`, { status }),
    refund: (orderId: number, data: any) =>
      client.post<Refund>(`/orders/${orderId}/refund`, data),
    getRefunds: (orderId: number) =>
      client.get<Refund[]>(`/orders/${orderId}/refunds`),
    split: (orderId: number, splits: SplitOrderRequest['splits']) =>
      client.post(`/orders/${orderId}/split`, { splits }),
    getSplits: (orderId: number) =>
      client.get<OrderSplit[]>(`/orders/${orderId}/splits`),
    paySplit: (orderId: number, splitId: number, payments: any[]) =>
      client.post(`/orders/${orderId}/splits/${splitId}/payment`, { payments }),
    transfer: (orderId: number, data: TransferTableRequest) =>
      client.post(`/orders/${orderId}/transfer`, data),
    merge: (orderId: number, data: MergeOrdersRequest) =>
      client.post(`/orders/${orderId}/merge`, data),
    refireItem: (orderId: number, itemId: number, reason?: string) =>
      client.post(`/orders/${orderId}/items/${itemId}/refire`, { reason }),
    reprint: (orderId: number, station_id?: number) =>
      client.post(`/orders/${orderId}/reprint`, { station_id }),
    openItem: (orderId: number, data: any) =>
      client.post(`/orders/${orderId}/open-item`, data),
    processPayment: (orderId: number, payments: any[]) =>
      client.post(`/orders/${orderId}/payment`, { payments }),
  };
}

// ---------------------------------------------------------------------------
// Refunds (standalone)
// ---------------------------------------------------------------------------
export function createRefundsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<Refund[]>('/refunds', { params }),
    getByOrder: (orderId: number) =>
      client.get<Refund[]>(`/orders/${orderId}/refunds`),
  };
}

// ---------------------------------------------------------------------------
// Held Orders
// ---------------------------------------------------------------------------
export function createHeldOrdersAPI(client: AxiosInstance) {
  return {
    save: (data: any) =>
      client.post<HeldOrder>('/held-orders', data),
    getAll: () =>
      client.get<HeldOrder[]>('/held-orders'),
    delete: (id: number) =>
      client.delete(`/held-orders/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------
export function createReceiptAPI(client: AxiosInstance) {
  return {
    getData: (orderId: number) =>
      client.get<any>(`/orders/${orderId}/receipt-data`),
    getPDF: (orderId: number) =>
      client.get(`/orders/${orderId}/receipt`, { responseType: 'blob' }),
  };
}

// ---------------------------------------------------------------------------
// Discounts
// ---------------------------------------------------------------------------
export function createDiscountsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<any[]>('/discounts', { params }),
    getById: (id: number) =>
      client.get<any>(`/discounts/${id}`),
    create: (data: any) =>
      client.post('/discounts', data),
    update: (id: number, data: any) =>
      client.put(`/discounts/${id}`, data),
    delete: (id: number) =>
      client.delete(`/discounts/${id}`),
  };
}
