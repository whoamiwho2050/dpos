import type { AxiosInstance } from 'axios';
import type {
  PrintStation,
  PrintJob,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Print Stations
// ---------------------------------------------------------------------------
export function createPrintStationsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<PrintStation[]>('/print-stations'),
    create: (data: Partial<PrintStation>) =>
      client.post<PrintStation>('/print-stations', data),
    update: (id: number, data: Partial<PrintStation>) =>
      client.put<PrintStation>(`/print-stations/${id}`, data),
    delete: (id: number) =>
      client.delete(`/print-stations/${id}`),
    getCategories: (id: number) =>
      client.get<any[]>(`/print-stations/${id}/categories`),
    updateCategories: (id: number, category_ids: number[]) =>
      client.put(`/print-stations/${id}/categories`, { category_ids }),
    testPrint: (id: number) =>
      client.post(`/print-stations/${id}/test`),
    getStationOrders: (stationId: number) =>
      client.get<any[]>(`/stations/${stationId}/orders`),
  };
}

// ---------------------------------------------------------------------------
// Print Jobs
// ---------------------------------------------------------------------------
export function createPrintJobsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<PrintJob[]>('/print-jobs', { params }),
    retry: (id: number) =>
      client.post(`/print-jobs/${id}/retry`),
  };
}
