import axios from 'axios';

const base = import.meta.env.VITE_API_URL || 'http://localhost:4100';

export const api = axios.create({
  baseURL: base,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const t = localStorage.getItem('mkt_token');
  if (t) {
    config.headers.Authorization = `Bearer ${t}`;
  }
  return config;
});

export function setMarketplaceToken(token) {
  if (token) localStorage.setItem('mkt_token', token);
  else localStorage.removeItem('mkt_token');
}

export function getMarketplaceToken() {
  return localStorage.getItem('mkt_token');
}
