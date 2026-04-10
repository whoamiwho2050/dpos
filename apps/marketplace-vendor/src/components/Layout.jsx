import { useState, useEffect } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  UtensilsCrossed,
  Tag,
  ShoppingBag,
  QrCode,
  BarChart3,
  Store,
  Star,
  Users,
  CreditCard,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/menu', icon: UtensilsCrossed, label: 'Menu' },
  { to: '/offers', icon: Tag, label: 'Offers' },
  { to: '/orders', icon: ShoppingBag, label: 'Orders' },
  { to: '/redemptions', icon: QrCode, label: 'Redemptions' },
  { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/venue', icon: Store, label: 'Venue Profile' },
  { to: '/reviews', icon: Star, label: 'Reviews' },
  { to: '/team', icon: Users, label: 'Team' },
  { to: '/billing', icon: CreditCard, label: 'Billing' },
  { to: '/settings', icon: Settings, label: 'Settings' },
];

export default function Layout() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Detect admin impersonation token in URL query params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const adminToken = params.get('admin_token');
    if (adminToken) {
      localStorage.setItem('vendor_token', adminToken);
      localStorage.setItem('admin_impersonation', 'true');
      // Clean URL so the token isn't visible or reused on refresh
      window.history.replaceState({}, '', window.location.pathname);
      window.location.reload();
    }
  }, []);

  const isImpersonating = localStorage.getItem('admin_impersonation') === 'true';

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem('vendor_user') || '{}');
    } catch {
      return {};
    }
  })();

  const handleLogout = () => {
    localStorage.removeItem('vendor_token');
    localStorage.removeItem('vendor_user');
    navigate('/login');
  };

  const linkClasses = ({ isActive }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
      isActive
        ? 'bg-brand text-white'
        : 'text-gray-300 hover:bg-sidebar-hover hover:text-white'
    }`;

  const sidebar = (
    <div className="flex h-full flex-col">
      {/* Logo */}
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
          T
        </div>
        <div>
          <div className="text-sm font-semibold text-white">TKawa</div>
          <div className="text-xs text-gray-400">Vendor Dashboard</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={linkClasses}
            onClick={() => setSidebarOpen(false)}
          >
            <Icon className="h-4.5 w-4.5 shrink-0" size={18} />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* User / Logout */}
      <div className="border-t border-sidebar-border p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand/20 text-sm font-semibold text-brand-light">
            {(user.name || user.email || 'V')[0].toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-white">
              {user.venue_name || user.name || 'Vendor'}
            </div>
            <div className="truncate text-xs text-gray-400">{user.email || ''}</div>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-400 transition hover:bg-sidebar-hover hover:text-white"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </div>
  );

  const handleExitImpersonation = () => {
    localStorage.removeItem('admin_impersonation');
    localStorage.removeItem('vendor_token');
    localStorage.removeItem('vendor_user');
    window.location.href = '/login';
  };

  return (
    <div className="flex h-screen flex-col">
      {/* Admin impersonation banner */}
      {isImpersonating && (
        <div className="bg-yellow-400 px-4 py-2 text-center text-sm font-medium text-yellow-900 shrink-0">
          Admin Mode — All changes are audited.
          <button
            onClick={handleExitImpersonation}
            className="ml-4 underline hover:no-underline"
          >
            Exit Admin Mode
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-sidebar lg:block">{sidebar}</aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 h-full w-64 bg-sidebar">
            <button
              className="absolute right-3 top-4 text-gray-400 hover:text-white"
              onClick={() => setSidebarOpen(false)}
            >
              <X size={20} />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex h-16 items-center gap-4 border-b border-gray-200 bg-white px-4 lg:px-8">
          <button className="text-gray-500 hover:text-gray-700 lg:hidden" onClick={() => setSidebarOpen(true)}>
            <Menu size={22} />
          </button>
          <div className="flex items-center gap-1 text-sm text-gray-500">
            <span className="hidden sm:inline">{user.venue_name || 'Your Venue'}</span>
            <ChevronRight size={14} className="hidden sm:inline" />
          </div>
          <div className="flex-1" />
          <div className="text-xs text-gray-400">
            {new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto bg-surface p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
      </div>
    </div>
  );
}
