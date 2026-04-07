import { useMemo } from 'react';
import axios, { type AxiosInstance } from 'axios';
import { config } from '@/lib/config';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Returns an Axios instance pre-configured with the current auth token.
 * The instance updates whenever the token changes.
 */
export function useApi(): AxiosInstance {
  const { token, logout } = useAuth();

  const api = useMemo(() => {
    const instance = axios.create({
      baseURL: config.apiUrl,
      timeout: config.requestTimeoutMs,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Attach auth token
    instance.interceptors.request.use((reqConfig) => {
      if (token) {
        reqConfig.headers.Authorization = `Bearer ${token}`;
      }
      return reqConfig;
    });

    // Handle 401 responses by logging out
    instance.interceptors.response.use(
      (response) => response,
      async (error) => {
        if (error.response?.status === 401) {
          await logout();
        }
        return Promise.reject(error);
      }
    );

    return instance;
  }, [token, logout]);

  return api;
}
