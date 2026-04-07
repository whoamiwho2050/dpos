import type { AxiosInstance } from 'axios';
import type { Invoice } from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------
export function createInvoicesAPI(client: AxiosInstance) {
  return {
    /** Upload invoice (OCR). Expects multipart form data. */
    upload: (formData: FormData) =>
      client.post<Invoice>('/invoices', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    getAll: (params?: Record<string, any>) =>
      client.get<Invoice[]>('/invoices', { params }),
    getById: (id: number) =>
      client.get<Invoice>(`/invoices/${id}`),
    approve: (id: number) =>
      client.post(`/invoices/${id}/approve`),
    reject: (id: number, reason?: string) =>
      client.post(`/invoices/${id}/reject`, { reason }),
  };
}
