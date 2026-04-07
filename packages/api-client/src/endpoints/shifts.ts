import type { AxiosInstance } from 'axios';
import type {
  Shift,
  CashMovement,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------
export function createShiftsAPI(client: AxiosInstance) {
  return {
    open: (data: Partial<Shift>) =>
      client.post<Shift>('/shifts/open', data),
    close: (data: any) =>
      client.post('/shifts/close', data),
    getCurrent: () =>
      client.get<Shift>('/shifts/current'),
    addCashMovement: (data: Partial<CashMovement>) =>
      client.post('/shifts/current/cash-movement', data),
    getReport: (id: number, type?: string) =>
      client.get<any>(`/shifts/${id}/report`, { params: { type } }),
    getAll: (params?: Record<string, any>) =>
      client.get<Shift[]>('/shifts', { params }),
  };
}
