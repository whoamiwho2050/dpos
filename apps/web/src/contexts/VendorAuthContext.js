import React, { createContext, useContext, useState, useEffect } from 'react';
import { vendorAuthAPI } from '../api';

const VendorAuthContext = createContext();

export function VendorAuthProvider({ children }) {
  const [vendor, setVendor] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('vendor_token');
    if (token) {
      vendorAuthAPI.me()
        .then((res) => {
          setVendor(res.data.vendor);
          setIsAuthenticated(true);
        })
        .catch(() => {
          localStorage.removeItem('vendor_token');
          localStorage.removeItem('vendor_user');
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email, password) => {
    const res = await vendorAuthAPI.login({ email, password });
    const { token, vendor: v } = res.data;
    localStorage.setItem('vendor_token', token);
    localStorage.setItem('vendor_user', JSON.stringify(v));
    setVendor(v);
    setIsAuthenticated(true);
    return v;
  };

  const signup = async (data) => {
    const res = await vendorAuthAPI.signup(data);
    const { token, vendor: v } = res.data;
    localStorage.setItem('vendor_token', token);
    localStorage.setItem('vendor_user', JSON.stringify(v));
    setVendor(v);
    setIsAuthenticated(true);
    return { vendor: v, message: res.data.message };
  };

  const logout = () => {
    localStorage.removeItem('vendor_token');
    localStorage.removeItem('vendor_user');
    setVendor(null);
    setIsAuthenticated(false);
  };

  const refreshVendor = async () => {
    try {
      const res = await vendorAuthAPI.me();
      setVendor(res.data.vendor);
      return res.data.vendor;
    } catch {
      return null;
    }
  };

  return (
    <VendorAuthContext.Provider value={{ vendor, isAuthenticated, loading, login, signup, logout, refreshVendor }}>
      {children}
    </VendorAuthContext.Provider>
  );
}

export function useVendorAuth() {
  const ctx = useContext(VendorAuthContext);
  if (!ctx) throw new Error('useVendorAuth must be used within VendorAuthProvider');
  return ctx;
}
