import type { AxiosInstance } from 'axios';
import type {
  PurchaseOrder,
  PurchaseOrderItem,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Advanced Purchasing (chef workflow)
// ---------------------------------------------------------------------------
export function createPurchasingAPI(client: AxiosInstance) {
  return {
    getDashboard: () =>
      client.get<any>('/purchasing/dashboard'),
    getSupplierSchedule: (id: number) =>
      client.get<any>(`/purchasing/supplier/${id}/schedule`),
    getSupplierItems: (id: number) =>
      client.get<any[]>(`/purchasing/supplier/${id}/items`),
    getSupplierOrders: (id: number) =>
      client.get<PurchaseOrder[]>(`/purchasing/supplier/${id}/orders`),
    getSupplierPerformance: (id: number) =>
      client.get<any>(`/purchasing/supplier/${id}/performance`),
    buildOrder: (data: any) =>
      client.post<PurchaseOrder>('/purchasing/build-order', data),
    sendOrder: (poId: number, data?: any) =>
      client.post(`/purchasing/send-order/${poId}`, data),
    getOrderPreview: (poId: number) =>
      client.get<any>(`/purchasing/preview/${poId}`),
    getPlainText: (poId: number) =>
      client.get<string>(`/purchasing/plaintext/${poId}`),
    receive: (poId: number, data: any) =>
      client.post(`/purchasing/receive/${poId}`, data),
    reconcile: (poId: number) =>
      client.post(`/purchasing/reconcile/${poId}`),
    getPriceHistory: (itemId: number) =>
      client.get<any[]>(`/purchasing/price-history/${itemId}`),
    amendOrder: (poId: number, data: any) =>
      client.post(`/purchasing/amend/${poId}`, data),
  };
}

// ---------------------------------------------------------------------------
// Purchase Orders (legacy, kept for backward compat)
// ---------------------------------------------------------------------------
export function createPurchaseOrdersAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<PurchaseOrder[]>('/purchase-orders', { params }),
    getById: (id: number) =>
      client.get<PurchaseOrder>(`/purchase-orders/${id}`),
    create: (data: Partial<PurchaseOrder>) =>
      client.post<PurchaseOrder>('/purchase-orders', data),
    suggest: () =>
      client.post<any>('/purchase-orders/suggest'),
    autoDraft: () =>
      client.post<PurchaseOrder>('/purchase-orders/auto-draft'),
    update: (id: number, data: Partial<PurchaseOrder>) =>
      client.put<PurchaseOrder>(`/purchase-orders/${id}`, data),
    updateStatus: (id: number, status: string) =>
      client.put(`/purchase-orders/${id}/status`, { status }),
    receive: (id: number, items: Partial<PurchaseOrderItem>[]) =>
      client.post(`/purchase-orders/${id}/receive`, { items }),
  };
}
