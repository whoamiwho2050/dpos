import { useMemo } from 'react';
import axios, { type AxiosInstance } from 'axios';
import { config } from '@/lib/config';
import * as SecureStore from 'expo-secure-store';

const SA_TOKEN_KEY = 'tkawa_sa_token';

export async function getSuperAdminToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SA_TOKEN_KEY);
}

export async function setSuperAdminToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(SA_TOKEN_KEY, token);
}

export async function clearSuperAdminToken(): Promise<void> {
  await SecureStore.deleteItemAsync(SA_TOKEN_KEY);
}

/**
 * Returns an Axios instance configured for the super-admin SaaS API.
 * Base URL points to the platform /api/saas endpoints.
 */
export function useSuperAdminApi(token: string | null): AxiosInstance {
  return useMemo(() => {
    const baseURL = config.apiUrl.replace(/\/api\/?$/, '') + '/api/saas';
    const instance = axios.create({
      baseURL,
      timeout: config.requestTimeoutMs,
      headers: { 'Content-Type': 'application/json' },
    });

    instance.interceptors.request.use((reqConfig) => {
      if (token) {
        reqConfig.headers.Authorization = `Bearer ${token}`;
      }
      return reqConfig;
    });

    return instance;
  }, [token]);
}
