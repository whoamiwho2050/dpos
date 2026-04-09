import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import { useRouter, useSegments } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as api from '@/lib/api';

export interface VendorUser {
  id: number;
  email: string;
  name?: string;
  role: 'owner' | 'manager' | 'staff';
  venue_id: number;
  venue_name?: string;
}

interface AuthState {
  user: VendorUser | null;
  token: string | null;
  isLoading: boolean;
  error: string | null;
}

interface AuthContextType extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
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

function useProtectedRoute(user: VendorUser | null, isLoading: boolean) {
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === 'login';

    if (!user && !inAuthGroup) {
      router.replace('/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [user, segments, isLoading, router]);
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
      const token = await SecureStore.getItemAsync('vendor_auth_token');
      if (!token) {
        setState(prev => ({ ...prev, isLoading: false }));
        return;
      }

      const user = await api.getVendorMe();
      setState({
        user,
        token,
        isLoading: false,
        error: null,
      });
    } catch {
      await SecureStore.deleteItemAsync('vendor_auth_token');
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
      const data = await api.loginVendor(email, password);
      await SecureStore.setItemAsync('vendor_auth_token', data.token);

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

  const logout = useCallback(async () => {
    await SecureStore.deleteItemAsync('vendor_auth_token');
    setState({
      user: null,
      token: null,
      isLoading: false,
      error: null,
    });
    router.replace('/login');
  }, [router]);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        login,
        logout,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
