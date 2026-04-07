import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
import Cookies from 'js-cookie';
import { API_BASE_URL } from '../config';

const SuperAdminAuthContext = createContext();

export function SuperAdminAuthProvider({ children }) {
  const [superAdmin, setSuperAdmin] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = Cookies.get('super_admin_token');
    if (token) {
      verifyToken(token);
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verifyToken = async (token) => {
    try {
      // Try to make an authenticated request to verify token
      await axios.get(`${API_BASE_URL}/saas/tenants`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      // If successful, token is valid
      // Extract user info from localStorage
      const storedAdmin = Cookies.get('super_admin_user');
      if (storedAdmin) {
        setSuperAdmin(JSON.parse(storedAdmin));
        setIsAuthenticated(true);
        // Set default authorization header
        axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      }
    } catch (error) {
      // Token invalid, clear it
      Cookies.remove('super_admin_token');
      Cookies.remove('super_admin_user');
      delete axios.defaults.headers.common['Authorization'];
      setIsAuthenticated(false);
      setSuperAdmin(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async (username, password, totp) => {
    try {
      const response = await axios.post(`${API_BASE_URL}/super-admin/login`, {
        username,
        password,
        ...(totp != null && String(totp).trim() !== '' ? { totp: String(totp).trim() } : {}),
      });

      const { token, superAdmin: adminData } = response.data;

      // Store token and user info
      Cookies.set('super_admin_token', token, { expires: 1 });
      Cookies.set('super_admin_user', JSON.stringify(adminData), { expires: 1 });

      setSuperAdmin(adminData);
      setIsAuthenticated(true);

      // Set default authorization header for future requests
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;

      return adminData;
    } catch (error) {
      const data = error.response?.data;
      if (error.response?.status === 401 && data?.requires_totp) {
        const e = new Error('TOTP_REQUIRED');
        e.requiresTotp = true;
        e.message = data.error || 'Enter your authenticator code';
        throw e;
      }
      if (!error.response) {
        const hint =
          process.env.NODE_ENV === 'development'
            ? ''
            : ' Set BACKEND_URL on Vercel or REACT_APP_API_URL at build time.';
        throw new Error(
          `Cannot reach the API (${API_BASE_URL}). Is the server running and CORS configured?${hint}`
        );
      }
      const message = data?.error || 'Login failed. Please try again.';
      throw new Error(message);
    }
  };

  const logout = () => {
    Cookies.remove('super_admin_token');
    Cookies.remove('super_admin_user');
    delete axios.defaults.headers.common['Authorization'];
    setSuperAdmin(null);
    setIsAuthenticated(false);
  };

  // Get token for API calls
  const getToken = () => {
    return Cookies.get('super_admin_token');
  };

  return (
    <SuperAdminAuthContext.Provider
      value={{
        superAdmin,
        isAuthenticated,
        loading,
        login,
        logout,
        getToken
      }}
    >
      {children}
    </SuperAdminAuthContext.Provider>
  );
}

export function useSuperAdminAuth() {
  const context = useContext(SuperAdminAuthContext);
  if (!context) {
    throw new Error('useSuperAdminAuth must be used within SuperAdminAuthProvider');
  }
  return context;
}
