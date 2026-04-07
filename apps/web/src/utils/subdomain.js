/**
 * Subdomain Detection Utility
 * Detects tenant from subdomain and handles custom domain resolution
 */

import { API_BASE_URL } from '../config';

/**
 * Check if current hostname is super admin subdomain
 */
export function isSuperAdminSubdomain() {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname;
  // Check if hostname starts with 'admin.' or is exactly 'admin'
  return hostname.startsWith('admin.') || hostname === 'admin' || hostname === 'admin.localhost';
}

/**
 * Get tenant slug from current hostname
 */
export const getTenantSlug = () => {
  if (typeof window === 'undefined') return null;
  
  const hostname = window.location.hostname;
  
  // Local development
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    // Check for tenant in localStorage (for development)
    return localStorage.getItem('dev_tenant_slug') || null;
  }
  
  // Extract subdomain
  const parts = hostname.split('.');
  
  // If we have at least 3 parts (subdomain.domain.tld), use first part
  if (parts.length >= 3) {
    const subdomain = parts[0];
    // Skip common non-tenant subdomains
    if (subdomain !== 'www' && subdomain !== 'api' && subdomain !== 'app') {
      return subdomain;
    }
  }
  
  // Check if it's a custom domain (no subdomain)
  // In production, you'd check against a list of custom domains
  return null;
};

/**
 * Get tenant ID from header or localStorage
 */
export const getTenantId = () => {
  // In a real app, this might come from an API call or be stored after login
  return localStorage.getItem('tenant_id');
};

/**
 * Set tenant context (for development/testing)
 */
export const setDevTenant = (slug) => {
  localStorage.setItem('dev_tenant_slug', slug);
};

/**
 * Clear tenant context
 */
export const clearTenant = () => {
  localStorage.removeItem('dev_tenant_slug');
  localStorage.removeItem('tenant_id');
};

/**
 * Get API base URL with tenant context
 */
export const getApiBaseUrl = () => API_BASE_URL;

/**
 * Get tenant headers for API requests
 */
export const getTenantHeaders = () => {
  const headers = {};
  const tenantSlug = getTenantSlug();
  const tenantId = getTenantId();
  
  if (tenantSlug) {
    headers['X-Tenant-Slug'] = tenantSlug;
  }
  
  if (tenantId) {
    headers['X-Tenant-ID'] = tenantId;
  }
  
  return headers;
};
