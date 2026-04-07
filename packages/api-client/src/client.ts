import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';

export interface TkawaClientConfig {
  baseURL: string;
  getToken?: () => string | null;
  getTenantId?: () => string | null;
  getDeviceId?: () => string | null;
  onUnauthorized?: () => void;
  onSubscriptionError?: (status: string) => void;
}

export function createClient(config: TkawaClientConfig): AxiosInstance {
  const instance = axios.create({ baseURL: config.baseURL });

  instance.interceptors.request.use((req: InternalAxiosRequestConfig) => {
    const token = config.getToken?.();
    if (token) req.headers.Authorization = `Bearer ${token}`;

    const tenantId = config.getTenantId?.();
    if (tenantId) req.headers['X-Tenant-ID'] = tenantId;

    const deviceId = config.getDeviceId?.();
    if (deviceId) req.headers['X-Device-ID'] = deviceId;

    return req;
  });

  instance.interceptors.response.use(
    (res) => res,
    (error) => {
      if (error.response?.status === 401) {
        config.onUnauthorized?.();
      }
      if (error.response?.status === 403 && error.response?.data?.subscription_status) {
        config.onSubscriptionError?.(error.response.data.subscription_status);
      }
      return Promise.reject(error);
    }
  );

  return instance;
}
