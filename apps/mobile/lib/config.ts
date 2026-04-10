import Constants from 'expo-constants';

const expoConfig = Constants.expoConfig;

// Default port kept in sync with @tkawa/config (packages/config/ports.js): API=5001
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  expoConfig?.extra?.apiUrl ||
  'http://localhost:5001/api';

export const SOCKET_URL = API_URL.replace('/api', '');

export const APP_VERSION = expoConfig?.version || '1.0.0';

export const IS_DEV = __DEV__;

export const config = {
  apiUrl: API_URL,
  socketUrl: SOCKET_URL,
  appVersion: APP_VERSION,
  isDev: IS_DEV,
  syncIntervalMs: 30_000,
  requestTimeoutMs: 15_000,
  maxRetries: 3,
} as const;
