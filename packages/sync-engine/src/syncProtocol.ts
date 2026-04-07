/**
 * Sync Protocol — HTTP transport abstraction
 *
 * Uses fetch() (available on all platforms) instead of axios.
 * Accepts a config object so callers provide auth headers.
 */

import type { LocalChange, PendingOrder } from './types';

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

export interface SyncPullResponse {
  version: number;
  changes: SyncTableChange[];
}

export interface SyncTableChange {
  table: string;
  upserts: any[];
  deletes: number[];
}

export interface SyncPushResponse {
  ok: boolean;
  version: number;
  conflicts?: SyncConflict[];
}

export interface SyncConflict {
  table: string;
  recordId: number;
  serverVersion: any;
}

export interface SyncOrderResult {
  offline_id: string;
  server_order_id?: number;
  status: 'created' | 'duplicate' | 'error';
  error?: string;
}

export interface SyncOrdersResponse {
  results: SyncOrderResult[];
}

// ---------------------------------------------------------------------------
// Transport interface
// ---------------------------------------------------------------------------

export interface SyncTransport {
  pull(sinceVersion: number, tables?: string[]): Promise<SyncPullResponse>;
  push(changes: LocalChange[], pendingOrders: PendingOrder[]): Promise<SyncPushResponse>;
  check(): Promise<boolean>;
  syncOrders(orders: PendingOrder[]): Promise<SyncOrdersResponse>;
}

// ---------------------------------------------------------------------------
// HTTP transport (uses global fetch)
// ---------------------------------------------------------------------------

export interface HttpTransportConfig {
  baseUrl: string;
  getHeaders: () => Record<string, string>;
}

export function createHttpTransport(config: HttpTransportConfig): SyncTransport {
  const { baseUrl, getHeaders } = config;

  async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const url = `${baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getHeaders(),
    };

    const res = await fetch(url, { ...options, headers });
    if (!res.ok) {
      throw new Error(`Sync request failed: ${res.status} ${res.statusText}`);
    }
    return res.json() as Promise<T>;
  }

  return {
    async pull(sinceVersion: number, tables?: string[]): Promise<SyncPullResponse> {
      let path = `/sync/pull?since_version=${sinceVersion}`;
      if (tables?.length) {
        path += `&tables=${tables.join(',')}`;
      }
      return request<SyncPullResponse>(path);
    },

    async push(changes: LocalChange[], pendingOrders: PendingOrder[]): Promise<SyncPushResponse> {
      return request<SyncPushResponse>('/sync/push', {
        method: 'POST',
        body: JSON.stringify({ changes, pendingOrders }),
      });
    },

    async check(): Promise<boolean> {
      try {
        await request<{ ok: boolean }>('/sync/check');
        return true;
      } catch {
        return false;
      }
    },

    async syncOrders(orders: PendingOrder[]): Promise<SyncOrdersResponse> {
      return request<SyncOrdersResponse>('/sync/orders', {
        method: 'POST',
        body: JSON.stringify({ orders }),
      });
    },
  };
}
