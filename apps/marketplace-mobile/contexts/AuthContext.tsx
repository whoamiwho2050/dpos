import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { useRouter, useSegments } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as api from '@/lib/api';

export interface Consumer {
  id: number;
  email: string;
  name?: string;
  phone?: string;
  avatar_url?: string;
  referral_code?: string;
}

interface AuthState {
  user: Consumer | null;
  token: string | null;
  isLoading: boolean;
  error: string | null;
}

interface AuthContextType extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, phone?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

function useProtectedRoute(user: Consumer | null, isLoading: boolean) {
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!user && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [user, segments, isLoading]);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    token: null,
    isLoading: true,
    error: null,
  });

  const router = useRouter();

  useProtectedRoute(state.user, state.isLoading);

  useEffect(() => {
    restoreSession();
  }, []);

  async function restoreSession() {
    try {
      const token = await SecureStore.getItemAsync('auth_token');
      if (!token) {
        setState(prev => ({ ...prev, isLoading: false }));
        return;
      }

      const user = await api.getMe();
      setState({
        user,
        token,
        isLoading: false,
        error: null,
      });
    } catch {
      await SecureStore.deleteItemAsync('auth_token');
      setState({
        user: null,
        token: null,
        isLoading: false,
        error: null,
      });
    }
  }

  const login = useCallback(async (email: string, password: string) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));

    try {
      const data = await api.loginConsumer(email, password);
      await SecureStore.setItemAsync('auth_token', data.token);

      setState({
        user: data.user,
        token: data.token,
        isLoading: false,
        error: null,
      });
    } catch (err: any) {
      const message = err.response?.data?.error || err.message || 'Login failed';
      setState(prev => ({ ...prev, isLoading: false, error: message }));
      throw new Error(message);
    }
  }, []);

  const register = useCallback(async (email: string, password: string, phone?: string) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));

    try {
      const data = await api.registerConsumer(email, password, phone);
      await SecureStore.setItemAsync('auth_token', data.token);

      setState({
        user: data.user,
        token: data.token,
        isLoading: false,
        error: null,
      });
    } catch (err: any) {
      const message = err.response?.data?.error || err.message || 'Registration failed';
      setState(prev => ({ ...prev, isLoading: false, error: message }));
      throw new Error(message);
    }
  }, []);

  const logout = useCallback(async () => {
    await SecureStore.deleteItemAsync('auth_token');
    setState({
      user: null,
      token: null,
      isLoading: false,
      error: null,
    });
    router.replace('/(auth)/login');
  }, [router]);

  const refreshUser = useCallback(async () => {
    try {
      const user = await api.getMe();
      setState(prev => ({ ...prev, user }));
    } catch {
      // silently fail
    }
  }, []);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        login,
        register,
        logout,
        refreshUser,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
