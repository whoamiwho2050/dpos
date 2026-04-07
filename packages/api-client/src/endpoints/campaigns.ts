import type { AxiosInstance } from 'axios';
import type {
  Campaign,
  Segment,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------
export function createCampaignsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<Campaign[]>('/campaigns'),
    create: (data: Partial<Campaign>) =>
      client.post<Campaign>('/campaigns', data),
    send: (id: number) =>
      client.post(`/campaigns/${id}/send`),
  };
}
