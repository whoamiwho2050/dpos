import type { AxiosInstance } from 'axios';

// ---------------------------------------------------------------------------
// Sync (PWA / Offline)
// ---------------------------------------------------------------------------
export function createSyncAPI(client: AxiosInstance) {
  return {
    getMenu: () =>
      client.get<any>('/sync/menu'),
    syncOrders: (orders: any[]) =>
      client.post('/sync/orders', { orders }),
    check: () =>
      client.get<{ ok: boolean }>('/sync/check'),
  };
}
