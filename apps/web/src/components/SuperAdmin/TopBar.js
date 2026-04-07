import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSuperAdminAuth } from '../../contexts/SuperAdminAuthContext';
import {
  Search,
  Bell,
  LogOut,
  User,
  ChevronRight,
  Command,
  AlertCircle
} from 'lucide-react';
import { getBreadcrumbLabel } from './navConfig';

function TopBar({ onOpenCommandPalette, alertCount = 0 }) {
  const { superAdmin, logout } = useSuperAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showUserMenu, setShowUserMenu] = useState(false);

  const getBreadcrumbs = () => {
    const path = location.pathname;
    const parts = path.split('/').filter(Boolean);
    const crumbs = [{ label: 'Dashboard', path: '/super-admin' }];

    if (parts.length > 2) {
      const parentPath = '/' + parts.slice(0, 3).join('/');
      const parentLabel = getBreadcrumbLabel(parentPath);
      if (parentLabel && parentPath !== '/super-admin') {
        crumbs.push({ label: parentLabel, path: parentPath });
      }

      if (parts[1] === 'tenants' && parts[2] && parts[2] !== 'new') {
        crumbs.push({ label: 'Tenant Detail', path: path });
      }
    } else if (path !== '/super-admin') {
      const label = getBreadcrumbLabel(path);
      if (label) crumbs.push({ label, path });
    }

    return crumbs;
  };

  const handleLogout = () => {
    logout();
    navigate('/super-admin/login');
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 flex-shrink-0">
      {/* Breadcrumbs */}
      <div className="flex items-center gap-1 text-sm">
        {breadcrumbs.map((crumb, i) => (
          <React.Fragment key={crumb.path}>
            {i > 0 && <ChevronRight size={14} className="text-gray-400 mx-1" />}
            {i < breadcrumbs.length - 1 ? (
              <button
                onClick={() => navigate(crumb.path)}
                className="text-gray-500 hover:text-gray-700 transition-colors"
              >
                {crumb.label}
              </button>
            ) : (
              <span className="text-gray-900 font-medium">{crumb.label}</span>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3">
        {/* Search / Command Palette Trigger */}
        <button
          onClick={onOpenCommandPalette}
          className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-500 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
        >
          <Search size={14} />
          <span className="hidden md:inline">Search...</span>
          <kbd className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono bg-gray-200 text-gray-500 rounded">
            <Command size={10} />K
          </kbd>
        </button>

        {/* Alerts */}
        <button
          onClick={() => navigate('/super-admin/system')}
          className="relative p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <Bell size={18} />
          {alertCount > 0 && (
            <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] font-bold flex items-center justify-center rounded-full">
              {alertCount > 9 ? '9+' : alertCount}
            </span>
          )}
        </button>

        {/* User Menu */}
        <div className="relative">
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <div className="w-7 h-7 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center">
              <User size={14} />
            </div>
            <span className="hidden md:inline font-medium">{superAdmin?.username || 'Admin'}</span>
          </button>

          {showUserMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowUserMenu(false)} />
              <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-50 py-1">
                <div className="px-4 py-2 border-b border-gray-100">
                  <p className="text-sm font-medium text-gray-900">{superAdmin?.username}</p>
                  <p className="text-xs text-gray-500">{superAdmin?.email || 'Super Admin'}</p>
                </div>
                <button
                  onClick={() => {
                    setShowUserMenu(false);
                    navigate('/super-admin/settings');
                  }}
                  className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  Settings
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                >
                  <LogOut size={14} />
                  Logout
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export default TopBar;
