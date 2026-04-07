import React, { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { config } from '@/lib/config';
import { useAuth } from './AuthContext';

type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface SyncContextType {
  isOnline: boolean;
  syncStatus: SyncStatus;
  lastSyncAt: Date | null;
  pendingChanges: number;
  triggerSync: () => Promise<void>;
}

const SyncContext = createContext<SyncContextType>({
  isOnline: true,
  syncStatus: 'idle',
  lastSyncAt: null,
  pendingChanges: 0,
  triggerSync: async () => {},
});

export function useSync(): SyncContextType {
  return useContext(SyncContext);
}

export function SyncProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [pendingChanges, setPendingChanges] = useState(0);
  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Monitor network connectivity
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = !!(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
    });

    return () => unsubscribe();
  }, []);

  const triggerSync = useCallback(async () => {
    if (!isOnline || !token) return;

    setSyncStatus('syncing');

    try {
      // TODO: Integrate with @tkawa/sync-engine package
      // For now, simulate sync completion
      await new Promise((resolve) => setTimeout(resolve, 500));

      setSyncStatus('synced');
      setLastSyncAt(new Date());
      setPendingChanges(0);
    } catch {
      setSyncStatus('error');
    }
  }, [isOnline, token]);

  // Auto-sync on interval when online
  useEffect(() => {
    if (!token) return;

    if (isOnline) {
      triggerSync();
      syncIntervalRef.current = setInterval(triggerSync, config.syncIntervalMs);
    }

    return () => {
      if (syncIntervalRef.current) {
        clearInterval(syncIntervalRef.current);
        syncIntervalRef.current = null;
      }
    };
  }, [isOnline, token, triggerSync]);

  return (
    <SyncContext.Provider
      value={{ isOnline, syncStatus, lastSyncAt, pendingChanges, triggerSync }}
    >
      {children}
    </SyncContext.Provider>
  );
}
