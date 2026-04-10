import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import * as storage from './storage';

// Default port kept in sync with @tkawa/config: MARKETPLACE_API=4100
const BASE_URL = __DEV__
  ? 'http://localhost:4100'
  : 'https://marketplace-api.tkawa.com.au';

const marketplaceApi: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

marketplaceApi.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await storage.getItem('marketplace_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default marketplaceApi;
