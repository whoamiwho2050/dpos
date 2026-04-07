import React, { createContext, useState, useContext, useEffect } from 'react';
import axios from 'axios';
import { getTenantSlug, getTenantHeaders } from '../utils/subdomain';
import { API_BASE_URL } from '../config';

const TenantContext = createContext();

export const useTenant = () => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within TenantProvider');
  }
  return context;
};

export const TenantProvider = ({ children }) => {
  const [tenant, setTenant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadTenant();
  }, []);

  const loadTenant = async () => {
    try {
      setLoading(true);
      setError(null);

      const tenantSlug = getTenantSlug();
      
      if (!tenantSlug) {
        // No tenant context (might be SaaS admin or public signup)
        setTenant(null);
        setLoading(false);
        return;
      }

      // Load tenant branding/info
      const headers = getTenantHeaders();
      const res = await axios.get(`${API_BASE_URL}/public/tenant/${tenantSlug}/branding`, { headers });
      
      setTenant({
        slug: tenantSlug,
        ...res.data
      });
    } catch (err) {
      console.error('Error loading tenant:', err);
      setError(err.response?.data?.error || 'Failed to load restaurant information');
      setTenant(null);
    } finally {
      setLoading(false);
    }
  };

  const value = {
    tenant,
    loading,
    error,
    reload: loadTenant,
    isTenantContext: !!tenant
  };

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
};
