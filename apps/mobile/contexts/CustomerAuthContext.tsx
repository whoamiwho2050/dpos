import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import axios from 'axios';
import { config } from '@/lib/config';
import * as SecureStore from 'expo-secure-store';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Customer {
  id: number;
  name: string;
  email: string;
  phone?: string;
  loyalty_points?: number;
  loyalty_tier?: string;
  default_order_type?: string;
  dietary_preferences?: string[];
}

interface CustomerAuthState {
  customer: Customer | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
}

interface CustomerAuthContextType extends CustomerAuthState {
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<Customer>) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearError: () => void;
}

interface RegisterData {
  name: string;
  email: string;
  phone?: string;
  password: string;
}

const CUSTOMER_TOKEN_KEY = 'tkawa_customer_token';

// ─── API Helper ──────────────────────────────────────────────────────────────

function customerApi(token: string | null) {
  const instance = axios.create({
    baseURL: config.apiUrl,
    timeout: config.requestTimeoutMs,
  });
  if (token) {
    instance.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }
  return instance;
}

// ─── Context ─────────────────────────────────────────────────────────────────

const CustomerAuthContext = createContext<CustomerAuthContextType | null>(null);

export function useCustomerAuth(): CustomerAuthContextType {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used within CustomerAuthProvider');
  }
  return ctx;
}

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CustomerAuthState>({
    customer: null,
    token: null,
    isLoading: true,
    isAuthenticated: false,
    error: null,
  });

  // Restore session on mount
  useEffect(() => {
    restoreSession();
  }, []);

  async function restoreSession() {
    try {
      const token = await SecureStore.getItemAsync(CUSTOMER_TOKEN_KEY);
      if (!token) {
        setState(prev => ({ ...prev, isLoading: false }));
        return;
      }

      const res = await customerApi(token).get('/customer/profile');
      setState({
        customer: res.data.customer || res.data,
        token,
        isLoading: false,
        isAuthenticated: true,
        error: null,
      });
    } catch {
      await SecureStore.deleteItemAsync(CUSTOMER_TOKEN_KEY);
      setState({
        customer: null,
        token: null,
        isLoading: false,
        isAuthenticated: false,
        error: null,
      });
    }
  }

  const login = useCallback(async (email: string, password: string) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const res = await axios.post(
        `${config.apiUrl}/public/customer/login`,
        { email, password },
        { timeout: config.requestTimeoutMs }
      );
      const { token, customer } = res.data;
      await SecureStore.setItemAsync(CUSTOMER_TOKEN_KEY, token);
      setState({
        customer,
        token,
        isLoading: false,
        isAuthenticated: true,
        error: null,
      });
    } catch (err: any) {
      const message = err.response?.data?.error || 'Login failed';
      setState(prev => ({ ...prev, isLoading: false, error: message }));
      throw new Error(message);
    }
  }, []);

  const register = useCallback(async (data: RegisterData) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const res = await axios.post(
        `${config.apiUrl}/public/customer/register`,
        data,
        { timeout: config.requestTimeoutMs }
      );
      const { token, customer } = res.data;
      if (token) {
        await SecureStore.setItemAsync(CUSTOMER_TOKEN_KEY, token);
        setState({
          customer,
          token,
          isLoading: false,
          isAuthenticated: true,
          error: null,
        });
      } else {
        setState(prev => ({ ...prev, isLoading: false }));
      }
    } catch (err: any) {
      const message = err.response?.data?.error || 'Registration failed';
      setState(prev => ({ ...prev, isLoading: false, error: message }));
      throw new Error(message);
    }
  }, []);

  const logout = useCallback(async () => {
    await SecureStore.deleteItemAsync(CUSTOMER_TOKEN_KEY);
    setState({
      customer: null,
      token: null,
      isLoading: false,
      isAuthenticated: false,
      error: null,
    });
  }, []);

  const updateProfile = useCallback(async (data: Partial<Customer>) => {
    if (!state.token) return;
    try {
      const res = await customerApi(state.token).put('/customer/profile', data);
      setState(prev => ({
        ...prev,
        customer: { ...prev.customer!, ...res.data.customer || res.data },
      }));
    } catch (err: any) {
      throw new Error(err.response?.data?.error || 'Update failed');
    }
  }, [state.token]);

  const refreshProfile = useCallback(async () => {
    if (!state.token) return;
    try {
      const res = await customerApi(state.token).get('/customer/profile');
      setState(prev => ({
        ...prev,
        customer: res.data.customer || res.data,
      }));
    } catch { /* silent refresh failure */ }
  }, [state.token]);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  return (
    <CustomerAuthContext.Provider
      value={{
        ...state,
        login,
        register,
        logout,
        updateProfile,
        refreshProfile,
        clearError,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}
