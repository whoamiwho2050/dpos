import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSuperAdminAuth } from '../../contexts/SuperAdminAuthContext';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import CommandPalette from './CommandPalette';
import AlertBanner from './AlertBanner';
import { superAdminApi as api } from '../../api';

function SuperAdminLayout({ children }) {
  const { isAuthenticated, loading } = useSuperAdminAuth();
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [criticalAlerts, setCriticalAlerts] = useState([]);

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate('/super-admin/login');
    }
  }, [isAuthenticated, loading, navigate]);

  useEffect(() => {
    if (isAuthenticated) {
      loadAlerts();
      const interval = setInterval(loadAlerts, 60000);
      return () => clearInterval(interval);
    }
  }, [isAuthenticated]);

  const loadAlerts = async () => {
    try {
      const res = await api.get('/api/saas/health/alerts', {
        params: { severity: 'critical', resolved: false }
      });
      setCriticalAlerts(res.data || []);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = useCallback((e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      setCommandPaletteOpen(prev => !prev);
    }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(c => !c)}
      />

      <div
        className={`flex flex-col min-h-screen transition-all duration-300 ${
          sidebarCollapsed ? 'ml-16' : 'ml-60'
        }`}
      >
        <TopBar onOpenCommandPalette={() => setCommandPaletteOpen(true)} alertCount={criticalAlerts.length} />

        {criticalAlerts.length > 0 && (
          <div className="px-6 pt-4">
            <AlertBanner alerts={criticalAlerts} onResolve={loadAlerts} />
          </div>
        )}

        <main className="flex-1 p-6">
          {children}
        </main>
      </div>

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />
    </div>
  );
}

export default SuperAdminLayout;
