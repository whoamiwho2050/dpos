import type { AxiosInstance } from 'axios';
import type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  User,
} from '@tkawa/shared-types';

export function createAuthAPI(client: AxiosInstance) {
  return {
    register: (data: RegisterRequest) =>
      client.post<LoginResponse>('/auth/register', data),
    login: (data: LoginRequest) =>
      client.post<LoginResponse>('/auth/login', data),
    me: () =>
      client.get<User>('/auth/me'),
    getUsers: (params?: Record<string, any>) =>
      client.get<User[]>('/users', { params }),
    createUser: (data: Partial<User>) =>
      client.post<User>('/users', data),
    updateUser: (id: number, data: Partial<User>) =>
      client.put<User>(`/users/${id}`, data),
    deleteUser: (id: number) =>
      client.delete(`/users/${id}`),
    updatePassword: (id: number, data: { password: string }) =>
      client.put(`/users/${id}/password`, data),
    /** TODO: define UserActivity in shared-types */
    getUserActivity: (id: number, params?: Record<string, any>) =>
      client.get<any>(`/users/${id}/activity`, { params }),
  };
}
