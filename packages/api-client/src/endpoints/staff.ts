import type { AxiosInstance } from 'axios';
import type {
  Schedule,
  Availability,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------
export function createSchedulingAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<Schedule[]>('/schedules', { params }),
    create: (data: Partial<Schedule>) =>
      client.post<Schedule>('/schedules', data),
    update: (id: number, data: Partial<Schedule>) =>
      client.put<Schedule>(`/schedules/${id}`, data),
    delete: (id: number) =>
      client.delete(`/schedules/${id}`),
    getAvailability: (userId: number) =>
      client.get<Availability>(`/availability/${userId}`),
    setAvailability: (userId: number, availability: any) =>
      client.put(`/availability/${userId}`, { availability }),
    clockIn: () =>
      client.post('/clock/in'),
    clockOut: () =>
      client.post('/clock/out'),
    getLaborCost: (params?: Record<string, any>) =>
      client.get<any>('/labor/cost', { params }),
  };
}

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------
export function createLocationsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<any[]>('/locations'),
    create: (data: any) =>
      client.post('/locations', data),
    update: (id: number, data: any) =>
      client.put(`/locations/${id}`, data),
    delete: (id: number) =>
      client.delete(`/locations/${id}`),
  };
}
