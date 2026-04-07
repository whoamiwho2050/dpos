import type { AxiosInstance } from 'axios';
import type {
  Delivery,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------
export function createDeliveryAPI(client: AxiosInstance) {
  return {
    create: (orderId: number, data: Partial<Delivery>) =>
      client.post<Delivery>(`/orders/${orderId}/delivery`, data),
    updateStatus: (id: number, data: { status: string; [key: string]: any }) =>
      client.put(`/deliveries/${id}/status`, data),
    assignDriver: (id: number, driver_id: number, driver_name: string) =>
      client.put(`/deliveries/${id}/status`, { status: 'assigned', driver_id, driver_name }),
    getAll: (params?: Record<string, any>) =>
      client.get<Delivery[]>('/deliveries', { params }),
  };
}
