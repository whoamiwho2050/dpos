import type { AxiosInstance } from 'axios';
import type {
  CustomerSegment,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Segments (CRM)
// ---------------------------------------------------------------------------
export function createSegmentsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<CustomerSegment[]>('/segments'),
    create: (data: Partial<CustomerSegment>) =>
      client.post<CustomerSegment>('/segments', data),
  };
}

// ---------------------------------------------------------------------------
// Customer Recommendations (admin)
// ---------------------------------------------------------------------------
export function createCustomerRecommendationsAPI(client: AxiosInstance) {
  return {
    get: (customerId: number) =>
      client.get<any>(`/customers/${customerId}/recommendations`),
  };
}
