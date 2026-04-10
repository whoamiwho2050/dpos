import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { useRouter, useSegments } from 'expo-router';
import axios from 'axios';
import * as LocalAuthentication from 'expo-local-authentication';
import { config } from '@/lib/config';
import * as storage from '@/lib/storage';

interface User {
  id: number;
  username: string;
  role: string;
  tenant_id: number;
  permissions?: string[];
  full_name?: string;
}

interface Terminal {
  id: string;
  name: string;
  code: string;
  tenant_id: number;
}

interface AuthState {
  user: User | null;
  terminal: Terminal | null;
  token: string | null;
  isLoading: boolean;
  isLocked: boolean;
  error: string | null;
}

interface AuthContextType extends AuthState {
  login: (username: string, password: string) => Promise<void>;
  pinLogin: (pin: string) => Promise<void>;
  logout: () => Promise<void>;
  lockScreen: () => void;
  unlockWithBiometrics: () => Promise<boolean>;
  registerTerminal: (name: string, tenantSlug: string) => Promise<void>;
  hasPermission: (permission: string) => boolean;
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

function useProtectedRoute(user: User | null, isLoading: boolean) {
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!user && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      router.replace('/(staff)/pos');
    }
  }, [user, segments, isLoading]);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    terminal: null,
    token: null,
    isLoading: true,
    isLocked: false,
    error: null,
  });

  const router = useRouter();

  useProtectedRoute(state.user, state.isLoading);

  // Restore session on mount
  useEffect(() => {
    restoreSession();
  }, []);

  async function restoreSession() {
    try {
      const token = await storage.getToken();
      if (!token) {
        setState((prev) => ({ ...prev, isLoading: false }));
        return;
      }

      const response = await axios.get(`${config.apiUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: config.requestTimeoutMs,
      });

      const terminalId = await storage.getTerminalId();
      const terminalCode = await storage.getTerminalCode();

      setState({
        user: response.data.user,
        terminal: terminalId
          ? { id: terminalId, code: terminalCode || '', name: '', tenant_id: response.data.user.tenant_id }
          : null,
        token,
        isLoading: false,
        isLocked: false,
        error: null,
      });
    } catch {
      await storage.clearAll();
      setState({
        user: null,
        terminal: null,
        token: null,
        isLoading: false,
        isLocked: false,
        error: null,
      });
    }
  }

  const login = useCallback(async (username: string, password: string) => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const response = await axios.post(
        `${config.apiUrl}/auth/login`,
        { username, password },
        { timeout: config.requestTimeoutMs }
      );

      const { token, user, marketplace_token } = response.data;

      await storage.setToken(token);
      await storage.setLastUser(username);
      if (marketplace_token) {
        await storage.setItem('marketplace_token', marketplace_token);
      }

      setState({
        user,
        terminal: null,
        token,
        isLoading: false,
        isLocked: false,
        error: null,
      });
    } catch (err: any) {
      const message =
        err.response?.data?.error || err.message || 'Login failed';
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: message,
      }));
      throw new Error(message);
    }
  }, []);

  const pinLogin = useCallback(async (pin: string) => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const response = await axios.post(
        `${config.apiUrl}/auth/pin-login`,
        { pin },
        { timeout: config.requestTimeoutMs }
      );

      const { token, user } = response.data;
      await storage.setToken(token);

      setState((prev) => ({
        ...prev,
        user,
        token,
        isLoading: false,
        isLocked: false,
        error: null,
      }));
    } catch (err: any) {
      const message =
        err.response?.data?.error || err.message || 'PIN login failed';
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: message,
      }));
      throw new Error(message);
    }
  }, []);

  const logout = useCallback(async () => {
    await storage.clearAll();
    setState({
      user: null,
      terminal: null,
      token: null,
      isLoading: false,
      isLocked: false,
      error: null,
    });
    router.replace('/(auth)/login');
  }, [router]);

  const lockScreen = useCallback(() => {
    setState((prev) => ({ ...prev, isLocked: true }));
    router.replace('/(auth)/pin');
  }, [router]);

  const unlockWithBiometrics = useCallback(async (): Promise<boolean> => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;

    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!isEnrolled) return false;

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock tkawa POS',
      fallbackLabel: 'Use PIN',
      disableDeviceFallback: false,
    });

    if (result.success) {
      setState((prev) => ({ ...prev, isLocked: false }));
      router.replace('/(staff)/pos');
    }

    return result.success;
  }, [router]);

  const registerTerminal = useCallback(
    async (name: string, tenantSlug: string) => {
      setState((prev) => ({ ...prev, isLoading: true, error: null }));

      try {
        const response = await axios.post(
          `${config.apiUrl}/terminals/register`,
          { name, tenant_slug: tenantSlug },
          { timeout: config.requestTimeoutMs }
        );

        const terminal = response.data.terminal;
        await storage.setTerminalId(String(terminal.id));
        await storage.setTerminalCode(terminal.code);
        await storage.setTenantSlug(tenantSlug);

        setState((prev) => ({
          ...prev,
          terminal,
          isLoading: false,
        }));
      } catch (err: any) {
        const message =
          err.response?.data?.error || err.message || 'Terminal registration failed';
        setState((prev) => ({
          ...prev,
          isLoading: false,
          error: message,
        }));
        throw new Error(message);
      }
    },
    []
  );

  const hasPermission = useCallback(
    (permission: string): boolean => {
      if (!state.user) return false;
      if (state.user.role === 'admin' || state.user.role === 'super_admin') return true;
      return state.user.permissions?.includes(permission) || false;
    },
    [state.user]
  );

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        login,
        pinLogin,
        logout,
        lockScreen,
        unlockWithBiometrics,
        registerTerminal,
        hasPermission,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
