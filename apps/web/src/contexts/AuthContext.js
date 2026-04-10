import React, { createContext, useState, useContext, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import Cookies from 'js-cookie';
import { API_BASE_URL } from '../config';
import { AUTO_LOCK_DELAY } from '../components/PinLogin';
import socket from '../socket';
import terminalManager from '../utils/terminalManager';
import syncManager from '../utils/syncManager';

const AuthContext = createContext();

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

export const AuthProvider = ({ children }) => {
  // ── Terminal identity (localStorage, permanent) ──────────────────────────
  const [terminalToken, setTerminalToken] = useState(
    () => localStorage.getItem('terminal_token') || null
  );
  const [tenantName, setTenantName] = useState(
    () => localStorage.getItem('terminal_tenant_name') || null
  );

  // ── Staff PIN session (sessionStorage, 8h) ────────────────────────────────
  const [user,        setUser]        = useState(null);
  const [token,       setToken]       = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading,     setLoading]     = useState(true);

  // ── Legacy global session (for admin portal direct login) ─────────────────
  // Kept so existing admin login still works when terminal_token isn't set.
  const [globalToken, setGlobalToken] = useState(Cookies.get('auth_token') || null);
  const [globalUser,  setGlobalUser]  = useState(null);
  const [tenantStatus, setTenantStatus] = useState(null);
  const [pinLocked,   setPinLocked]   = useState(false);

  const lockTimerRef = useRef(null);

  // ─── Helpers ─────────────────────────────────────────────────────────────

  const _setAxios = (t) => {
    if (t) axios.defaults.headers.common['Authorization'] = `Bearer ${t}`;
    else   delete axios.defaults.headers.common['Authorization'];
  };

  // ─── Boot ────────────────────────────────────────────────────────────────

  useEffect(() => {
    const boot = async () => {
      // Mode A: terminal has been set up — restore staff session if valid
      const tt = localStorage.getItem('terminal_token');
      const st = sessionStorage.getItem('staff_token');

      if (tt) {
        if (st) {
          try {
            _setAxios(st);
            const { data } = await axios.get(`${API_BASE_URL}/auth/me`);
            setUser(data);
            setToken(st);
            setPermissions(data.permissions || []);
            _startLockTimer();
          } catch {
            sessionStorage.removeItem('staff_token');
            // Terminal valid but no staff session → show PIN screen (handled by App)
          }
        }
        setLoading(false);
        return;
      }

      // Mode B: legacy global session (admin portal without terminal setup)
      const gt = Cookies.get('auth_token');
      if (gt) {
        try {
          _setAxios(gt);
          const { data } = await axios.get(`${API_BASE_URL}/auth/me`);
          setGlobalToken(gt);
          setGlobalUser(data);
          setTenantStatus(data.subscription_status || null);
          if (data.tenant_id) Cookies.set('tenant_id', String(data.tenant_id), { expires: 1, sameSite: 'lax' });
          if (data.pin_required) setPinLocked(true);
        } catch {
          Cookies.remove('auth_token');
          Cookies.remove('tenant_id');
          _setAxios(null);
        }
      }

      setLoading(false);
    };
    boot();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Auto-lock timer ──────────────────────────────────────────────────────

  const _startLockTimer = useCallback(() => {
    clearTimeout(lockTimerRef.current);
    lockTimerRef.current = setTimeout(() => lockScreen(), AUTO_LOCK_DELAY);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetLockTimer = useCallback(() => {
    if (user) _startLockTimer();
  }, [user, _startLockTimer]);

  const onOrderComplete = useCallback(() => resetLockTimer(), [resetLockTimer]);

  // ─── Terminal setup complete ──────────────────────────────────────────────

  const onTerminalSetup = useCallback(({ terminalToken: tt, tenantName: tn }) => {
    localStorage.setItem('terminal_token', tt);
    localStorage.setItem('terminal_tenant_name', tn);
    setTerminalToken(tt);
    setTenantName(tn);
  }, []);

  const resetTerminal = useCallback(() => {
    localStorage.removeItem('terminal_token');
    localStorage.removeItem('terminal_tenant_name');
    sessionStorage.removeItem('staff_token');
    sessionStorage.removeItem('marketplace_token');
    setTerminalToken(null);
    setTenantName(null);
    setUser(null);
    setToken(null);
    setPermissions([]);
    _setAxios(null);
    clearTimeout(lockTimerRef.current);
  }, []);

  // ─── PIN login ────────────────────────────────────────────────────────────

  const pinLogin = useCallback((staffToken, staffUser) => {
    sessionStorage.setItem('staff_token', staffToken);
    setToken(staffToken);
    setUser(staffUser);
    setPermissions(staffUser.permissions || []);
    _setAxios(staffToken);
    _startLockTimer();
    // Start terminal heartbeat and offline-sync polling for this session
    terminalManager.startHeartbeat(socket);
    syncManager.startPolling();
  }, [_startLockTimer]);

  // ─── Lock screen ──────────────────────────────────────────────────────────

  const lockScreen = useCallback(() => {
    clearTimeout(lockTimerRef.current);
    sessionStorage.removeItem('staff_token');
    setToken(null);
    setUser(null);
    setPermissions([]);
    _setAxios(terminalToken ? null : (globalToken || null));
    terminalManager.stopHeartbeat();
    syncManager.stopPolling();
  }, [terminalToken, globalToken]);

  // ─── Legacy global login (admin portal access without terminal setup) ─────

  const login = async (username, password) => {
    try {
      const { data } = await axios.post(`${API_BASE_URL}/auth/login`, { username, password });
      const { token: gt, user: userData } = data;
      Cookies.set('auth_token', gt, { expires: 1 });
      if (data.marketplace_token) sessionStorage.setItem('marketplace_token', data.marketplace_token);
      if (userData.tenant_id) Cookies.set('tenant_id', String(userData.tenant_id), { expires: 1, sameSite: 'lax' });
      setGlobalToken(gt);
      setGlobalUser(userData);
      setTenantStatus(userData.subscription_status || null);
      if (userData.pin_required) setPinLocked(true);
      _setAxios(gt);
      return { success: true };
    } catch (error) {
      const d = error.response?.data;
      if (d?.subscription_status) return { success: false, error: d.message, subscription_status: d.subscription_status };
      if (!error.response) return { success: false, error: 'Cannot reach the server.' };
      return { success: false, error: d?.error || 'Invalid username or password.' };
    }
  };

  // Allow admins who logged in via password to bypass the PIN requirement
  // (e.g. if they forgot their PIN). Their global session is already authenticated.
  const bypassPinLock = useCallback(() => {
    setPinLocked(false);
  }, []);

  const logout = useCallback(() => {
    clearTimeout(lockTimerRef.current);
    sessionStorage.removeItem('staff_token');
    sessionStorage.removeItem('marketplace_token');
    Cookies.remove('auth_token');
    Cookies.remove('tenant_id');
    setToken(null); setUser(null); setPermissions([]);
    setGlobalToken(null); setGlobalUser(null); setTenantStatus(null);
    setPinLocked(false);
    _setAxios(null);
    terminalManager.stopHeartbeat();
    syncManager.stopPolling();
  }, []);

  // Legacy register
  const register = async (username, email, password, role) => {
    try {
      await axios.post(`${API_BASE_URL}/auth/register`, { username, email, password, role });
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Registration failed' };
    }
  };

  // ─── Permissions ──────────────────────────────────────────────────────────

  const hasPermission = useCallback((key) => {
    const u = user || globalUser;
    if (!u) return false;
    if (u.role === 'admin') return true;
    return permissions.includes(key);
  }, [user, globalUser, permissions]);

  const hasAnyPermission = useCallback((...keys) => {
    const u = user || globalUser;
    if (!u) return false;
    if (u.role === 'admin') return true;
    return keys.some(k => permissions.includes(k));
  }, [user, globalUser, permissions]);

  const reloadPermissions = async () => {
    try {
      const { data } = await axios.get(`${API_BASE_URL}/auth/permissions`);
      setPermissions((data || []).map(p => p.key));
    } catch (_) {}
  };

  const isSuspended = tenantStatus === 'suspended' || tenantStatus === 'cancelled';
  const isTerminalMode = !!terminalToken;
  const isAuthenticated = !!(user || globalUser);
  const isPinSession = !!user;

  const value = {
    // Active session
    user:           user || globalUser,
    token:          token || globalToken,
    permissions,
    isAuthenticated,
    isPinSession,
    loading,

    // Terminal mode
    isTerminalMode,
    terminalToken,
    tenantName,
    onTerminalSetup,
    resetTerminal,

    // PIN session
    pinLogin,
    lockScreen,
    onOrderComplete,
    resetLockTimer,

    // Legacy global session (for admin portal)
    globalUser,
    globalToken,
    pinLocked,
    login,
    logout,
    register,
    bypassPinLock,

    // Helpers
    hasPermission,
    hasAnyPermission,
    reloadPermissions,
    tenantStatus,
    isSuspended,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
