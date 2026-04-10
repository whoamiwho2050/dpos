import { useMemo } from 'react';
import axios from 'axios';

const MARKETPLACE_API = process.env.REACT_APP_MARKETPLACE_API_URL || 'http://localhost:4100';

function getMarketplaceToken() {
  return sessionStorage.getItem('marketplace_token');
}

export function setMarketplaceToken(token) {
  if (token) sessionStorage.setItem('marketplace_token', token);
  else sessionStorage.removeItem('marketplace_token');
}

export function useMarketplace() {
  const token = getMarketplaceToken();

  const api = useMemo(() => {
    const instance = axios.create({
      baseURL: MARKETPLACE_API,
      headers: { 'Content-Type': 'application/json' },
      timeout: 15000,
    });
    instance.interceptors.request.use((config) => {
      const t = getMarketplaceToken();
      if (t) config.headers.Authorization = `Bearer ${t}`;
      return config;
    });
    return instance;
  }, []);

  const isLinked = !!token;

  return { api, isLinked };
}
