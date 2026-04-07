import React, { createContext, useState, useContext, useEffect } from 'react';
import Cookies from 'js-cookie';
import axios from 'axios';
import { API_BASE_URL } from '../config';

const CustomerAuthContext = createContext();

export const useCustomerAuth = () => {
  const context = useContext(CustomerAuthContext);
  if (!context) {
    throw new Error('useCustomerAuth must be used within CustomerAuthProvider');
  }
  return context;
};

export const CustomerAuthProvider = ({ children }) => {
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(Cookies.get('customer_token') || null);

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      loadCustomer();
    } else {
      setLoading(false);
    }
  }, [token]);

  const loadCustomer = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/public/customers/me`);
      setCustomer(res.data);
    } catch (error) {
      // Token invalid, clear it
      setToken(null);
      setCustomer(null);
      Cookies.remove('customer_token');
      delete axios.defaults.headers.common['Authorization'];
    } finally {
      setLoading(false);
    }
  };

  const register = async (name, email, phone, password) => {
    try {
      const res = await axios.post(`${API_BASE_URL}/public/customers/register`, {
        name,
        email,
        phone,
        password
      });
      const { token: newToken, customer: customerData } = res.data;
      
      setToken(newToken);
      setCustomer(customerData);
      Cookies.set('customer_token', newToken, { expires: 30 }); // 30 days
      axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
      
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || 'Registration failed'
      };
    }
  };

  const login = async (email, password) => {
    try {
      const res = await axios.post(`${API_BASE_URL}/public/customers/login`, {
        email,
        password
      });
      const { token: newToken, customer: customerData } = res.data;
      
      setToken(newToken);
      setCustomer(customerData);
      Cookies.set('customer_token', newToken, { expires: 30 }); // 30 days
      axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
      
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || 'Login failed'
      };
    }
  };

  const logout = () => {
    setToken(null);
    setCustomer(null);
    Cookies.remove('customer_token');
    delete axios.defaults.headers.common['Authorization'];
  };

  const updateProfile = async (data) => {
    try {
      const res = await axios.put(`${API_BASE_URL}/public/customers/me`, data);
      setCustomer(res.data);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || 'Update failed'
      };
    }
  };

  const value = {
    customer,
    loading,
    isAuthenticated: !!customer,
    register,
    login,
    logout,
    updateProfile,
    refreshCustomer: loadCustomer
  };

  return (
    <CustomerAuthContext.Provider value={value}>
      {children}
    </CustomerAuthContext.Provider>
  );
};
