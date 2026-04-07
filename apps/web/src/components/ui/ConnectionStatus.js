import React, { useState, useEffect } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import syncManager from '../../utils/syncManager';

function ConnectionStatus() {
  const [status, setStatus] = useState({ isOnline: navigator.onLine, isSyncing: false });

  useEffect(() => {
    const unsub = syncManager.onChange(setStatus);
    return unsub;
  }, []);

  if (status.isOnline && !status.isSyncing) return null;

  return (
    <div className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3 py-2 rounded-lg shadow-lg text-sm font-medium ${
      status.isSyncing
        ? 'bg-blue-100 text-blue-800 border border-blue-300'
        : 'bg-red-100 text-red-800 border border-red-300'
    }`}>
      {status.isSyncing ? (
        <>
          <RefreshCw size={16} className="animate-spin" />
          <span>Syncing orders...</span>
        </>
      ) : (
        <>
          <WifiOff size={16} />
          <span>Offline Mode</span>
        </>
      )}
    </div>
  );
}

export default ConnectionStatus;
