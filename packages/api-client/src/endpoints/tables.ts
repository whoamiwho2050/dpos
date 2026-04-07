import type { AxiosInstance } from 'axios';
import type {
  RestaurantTable,
  RestaurantArea,
  Reservation,
  Waitlist,
  Order,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Areas
// ---------------------------------------------------------------------------
export function createAreasAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<RestaurantArea[]>('/areas'),
    create: (data: Partial<RestaurantArea>) =>
      client.post<RestaurantArea>('/areas', data),
    update: (id: number, data: Partial<RestaurantArea>) =>
      client.put<RestaurantArea>(`/areas/${id}`, data),
    delete: (id: number) =>
      client.delete(`/areas/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------
export function createTablesAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<RestaurantTable[]>('/tables', { params }),
    getById: (id: number) =>
      client.get<RestaurantTable>(`/tables/${id}`),
    create: (data: Partial<RestaurantTable>) =>
      client.post<RestaurantTable>('/tables', data),
    update: (id: number, data: Partial<RestaurantTable>) =>
      client.put<RestaurantTable>(`/tables/${id}`, data),
    delete: (id: number) =>
      client.delete(`/tables/${id}`),
    updateStatus: (id: number, status: string) =>
      client.put(`/tables/${id}/status`, { status }),
    open: (id: number, covers: number) =>
      client.post(`/tables/${id}/open`, { covers }),
    close: (id: number) =>
      client.post(`/tables/${id}/close`),
    transfer: (id: number, to_table_id: number) =>
      client.post(`/tables/${id}/transfer`, { to_table_id }),
    merge: (id: number, merge_table_id: number) =>
      client.post(`/tables/${id}/merge`, { merge_table_id }),
    getOrder: (id: number) =>
      client.get<Order>(`/tables/${id}/order`),
  };
}

// ---------------------------------------------------------------------------
// Reservations
// ---------------------------------------------------------------------------
export function createReservationsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<Reservation[]>('/reservations', { params }),
    create: (data: Partial<Reservation>) =>
      client.post<Reservation>('/reservations', data),
    update: (id: number, data: Partial<Reservation>) =>
      client.put<Reservation>(`/reservations/${id}`, data),
    delete: (id: number) =>
      client.delete(`/reservations/${id}`),
    seat: (id: number) =>
      client.post(`/reservations/${id}/seat`),
    complete: (id: number) =>
      client.post(`/reservations/${id}/complete`),
    cancel: (id: number) =>
      client.post(`/reservations/${id}/cancel`),
    noShow: (id: number) =>
      client.post(`/reservations/${id}/no-show`),
  };
}

// ---------------------------------------------------------------------------
// Waitlist
// ---------------------------------------------------------------------------
export function createWaitlistAPI(client: AxiosInstance) {
  return {
    add: (data: Partial<Waitlist>) =>
      client.post<Waitlist>('/waitlist', data),
    getAll: (params?: Record<string, any>) =>
      client.get<Waitlist[]>('/waitlist', { params }),
    seat: (id: number) =>
      client.put(`/waitlist/${id}/seat`),
  };
}
