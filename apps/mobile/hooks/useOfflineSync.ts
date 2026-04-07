import { useEffect } from 'react';
import { useSync } from '@/contexts/SyncContext';

/**
 * Hook that triggers a sync when the device comes back online.
 * Also returns the current online/offline and sync status.
 */
export function useOfflineSync() {
  const { isOnline, syncStatus, lastSyncAt, pendingChanges, triggerSync } = useSync();

  // Trigger sync when transitioning from offline to online
  useEffect(() => {
    if (isOnline && pendingChanges > 0) {
      triggerSync();
    }
  }, [isOnline]);

  return {
    isOnline,
    syncStatus,
    lastSyncAt,
    pendingChanges,
    triggerSync,
  };
}
