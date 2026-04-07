import type { AxiosInstance } from 'axios';
import type {
  ApiKey,
  Webhook,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------
export function createApiKeysAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<ApiKey[]>('/api-keys'),
    create: (data: Partial<ApiKey>) =>
      client.post<ApiKey>('/api-keys', data),
    delete: (id: number) =>
      client.delete(`/api-keys/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------
export function createWebhooksAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<Webhook[]>('/webhooks'),
    create: (data: Partial<Webhook>) =>
      client.post<Webhook>('/webhooks', data),
    delete: (id: number) =>
      client.delete(`/webhooks/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Seed Data Import (tenant self-service)
// ---------------------------------------------------------------------------
export function createSeedDataAPI(client: AxiosInstance) {
  return {
    importForTenant: (opts: any) =>
      client.post('/tenant/import-seed-data', opts),
  };
}
