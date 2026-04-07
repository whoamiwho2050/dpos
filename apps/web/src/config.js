/**
 * Client-side API configuration.
 *
 * Any `process.env.REACT_APP_*` value is compiled into the production bundle by
 * Create React App and is public. Do not add secrets here; use the backend only.
 */
const trimSlash = (s) => String(s).replace(/\/+$/, '');

const envApi = process.env.REACT_APP_API_URL;
const envWs = process.env.REACT_APP_WS_URL;

function resolveApiBaseUrl() {
  if (envApi != null && String(envApi).trim() !== '') {
    return trimSlash(String(envApi).trim());
  }
  if (process.env.NODE_ENV === 'production') {
    return '/api';
  }
  return 'http://localhost:5001/api';
}

const resolved = resolveApiBaseUrl();

export const API_BASE_URL =
  resolved === '/api' || resolved.endsWith('/api') ? resolved : `${resolved}/api`;

export const WS_URL = (() => {
  if (envWs != null && String(envWs).trim() !== '') {
    return trimSlash(String(envWs).trim());
  }
  if (envApi != null && String(envApi).trim() !== '') {
    try {
      const u = new URL(String(envApi).trim().replace(/\/api\/?$/, ''));
      return u.origin;
    } catch {
      /* ignore */
    }
  }
  if (process.env.NODE_ENV === 'production') {
    return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5001';
  }
  return 'http://localhost:5001';
})();

export const SERVER_URL = WS_URL;
export const APP_NAME = process.env.REACT_APP_NAME || 'tkawa POS';
