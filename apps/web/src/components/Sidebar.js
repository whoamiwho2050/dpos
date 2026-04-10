import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './ui/LanguageSwitcher';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  ChefHat,
  Menu,
  Box,
  Users,
  Gift,
  FileText,
  Receipt,
  UserCog,
  Database,
  LogOut,
  Menu as MenuIcon,
  X,
  Building2,
  Printer,
  Grid3X3,
  Settings,
  Clock,
  Truck,
  Calendar,
  Mail,
  Key,
  Globe,
  Monitor,
  Shield,
  LifeBuoy,
  Bell,
  Percent,
  ClipboardList,
  CheckSquare,
  Settings2,
  ShoppingBag,
  Trash2,
  TrendingDown
} from 'lucide-react';

function Sidebar({ onCollapseChange }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, hasPermission } = useAuth();
  const { t } = useTranslation();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  React.useEffect(() => {
    if (onCollapseChange) {
      onCollapseChange(isCollapsed);
    }
  }, [isCollapsed, onCollapseChange]);

  // Navigation items with permission requirements
  const navigation = [
    {
      name: 'Operations',
      items: [
        { name: t('nav.dashboard'), path: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.access' },
        { name: t('nav.pos'), path: '/', icon: ShoppingCart, permission: 'pos.access' },
        { name: t('nav.tables'), path: '/tables', icon: Grid3X3, permission: 'tables.access' },
        { name: t('nav.waitlist'), path: '/waitlist', icon: Users, permission: 'tables.access' },
        { name: t('nav.orders'), path: '/orders', icon: Package, permission: 'orders.access' },
        { name: t('nav.delivery'), path: '/deliveries', icon: Truck, permission: 'orders.access' },
        { name: t('nav.kitchen'), path: '/kitchen', icon: ChefHat, permission: 'kitchen.access' },
        { name: 'Marketplace', path: '/marketplace-redemption', icon: Percent, permission: 'pos.access' },
        { name: 'Mkt Orders', path: '/marketplace-orders', icon: ShoppingBag, permission: 'pos.access' },
      ]
    },
    {
      name: 'Management',
      items: [
        { name: 'Hub',             path: '/management',           icon: LayoutDashboard, permission: 'stock.view' },
        { name: 'Inventory',       path: '/management/inventory', icon: Box,             permission: 'stock.view' },
        { name: t('nav.menu'),     path: '/management/menu',      icon: Menu,            permission: 'menu.view' },
        { name: 'Purchasing',      path: '/management/purchasing', icon: ShoppingBag,    permission: 'inventory.manage' },
        { name: t('nav.customers'), path: '/customers',           icon: Users,           permission: 'customers.access' },
      ]
    },
    {
      name: 'Kitchen Ops',
      items: [
        { name: 'Prep Board',      path: '/management/prep',     icon: ClipboardList, permission: 'inventory.manage' },
        { name: 'Kitchen Display',  path: '/kitchen/prep',        icon: Monitor,       permission: null },
        { name: 'Checklists',      path: '/checklists',          icon: CheckSquare,   permission: null },
      ]
    },
    {
      name: t('nav.reports'),
      items: [
        { name: t('nav.reports'), path: '/reports', icon: FileText, permission: 'reports.access' },
        { name: 'Food Cost Variance', path: '/reports/food-cost-variance', icon: TrendingDown, permission: 'reports.access' },
        { name: t('nav.auditLogs'), path: '/audit-logs', icon: FileText, permission: 'reports.access' },
        { name: t('nav.invoices'), path: '/invoices', icon: Receipt, permission: 'invoices.access' },
        { name: 'Customer Invoices', path: '/invoices/generate', icon: Receipt, permission: 'invoices.access' },
      ]
    },
    {
      name: 'Tools',
      items: [
        { name: t('nav.campaigns'), path: '/campaigns', icon: Mail, permission: 'customers.access' },
        { name: t('nav.onlineOrders'), path: '/order', icon: Globe, external: true },
        { name: t('nav.customerDisplay'), path: '/customer-display', icon: Monitor, external: true },
      ]
    },
    {
      name: 'People',
      items: [
        { name: 'Staff',               path: '/staff',             icon: UserCog,  permission: 'users.manage' },
        { name: 'Scheduling',          path: '/scheduling',        icon: Calendar, permission: 'users.manage' },
        { name: 'Performance',         path: '/staff-performance', icon: Users,    permission: 'reports.access' },
        { name: 'Roles & Permissions', path: '/roles',             icon: Shield,   permission: 'settings.access' },
      ]
    },
    {
      name: 'Support',
      items: [
        { name: 'Support Tickets', path: '/support-tickets', icon: LifeBuoy },
        { name: 'Announcements', path: '/announcements', icon: Bell },
      ]
    },
  ];

  const adminItems = [
    { name: 'Terminals', path: '/terminals', icon: Monitor, permission: 'admin.access' },
    { name: t('nav.settings'), path: '/settings', icon: Settings, permission: 'settings.access' },
    { name: 'Marketplace', path: '/marketplace-settings', icon: Percent, permission: 'settings.access' },
    { name: 'Mkt Analytics', path: '/marketplace-analytics', icon: TrendingDown, permission: 'reports.access' },
    { name: 'Shifts', path: '/shifts', icon: Clock, permission: 'shifts.manage' },
    { name: t('nav.printers'), path: '/printer-setup', icon: Printer, permission: 'printers.manage' },
    { name: t('nav.apiManagement'), path: '/api-management', icon: Key, permission: 'settings.access' },
    { name: t('nav.backup'), path: '/backup', icon: Database, permission: 'backup.manage' },
  ];

  // Super Admin removed - it's now a completely separate module

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path) => {
    if (path === '/') {
      return location.pathname === '/';
    }
    return location.pathname.startsWith(path);
  };

  // Filter items based on user permissions
  const filterByPermission = (items) => {
    return items.filter(item => !item.permission || hasPermission(item.permission));
  };

  const filteredAdminItems = filterByPermission(adminItems);

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-gray-200">
      {/* Logo/Brand */}
      <div className="flex items-center justify-between p-3 border-b border-gray-200">
        {!isCollapsed && (
          <h1 className="text-lg font-bold bg-gradient-to-r from-primary-600 to-primary-700 bg-clip-text text-transparent">
            TKawa POS
          </h1>
        )}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors lg:block hidden"
        >
          {isCollapsed ? <MenuIcon className="w-4 h-4" /> : <X className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setIsMobileOpen(false)}
          className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors lg:hidden"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-4">
        {navigation.map((section) => {
          const visibleItems = filterByPermission(section.items);
          if (visibleItems.length === 0) return null;

          return (
            <div key={section.name}>
              {!isCollapsed && (
                <h3 className="px-2 text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                  {section.name}
                </h3>
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.path);
                  if (item.external) {
                    return (
                      <a
                        key={item.path}
                        href={item.path}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-all duration-200 text-gray-700 hover:bg-gray-100"
                        title={isCollapsed ? item.name : ''}
                      >
                        <Icon className="w-4 h-4 flex-shrink-0 text-gray-500" />
                        {!isCollapsed && <span className="font-medium truncate">{item.name}</span>}
                      </a>
                    );
                  }
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setIsMobileOpen(false)}
                      className={`
                        flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                        transition-all duration-200
                        ${active
                          ? 'bg-gradient-to-r from-primary-600 to-primary-700 text-white shadow-md'
                          : 'text-gray-700 hover:bg-gray-100'
                        }
                      `}
                      title={isCollapsed ? item.name : ''}
                    >
                      <Icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-white' : 'text-gray-500'}`} />
                      {!isCollapsed && (
                        <span className="font-medium truncate">{item.name}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}


        {filteredAdminItems.length > 0 && (
          <div>
            {!isCollapsed && (
              <h3 className="px-2 text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Admin
              </h3>
            )}
            <div className="space-y-1">
              {filteredAdminItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setIsMobileOpen(false)}
                    className={`
                      flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
                      transition-all duration-200
                      ${active
                        ? 'bg-gradient-to-r from-primary-600 to-primary-700 text-white shadow-md'
                        : 'text-gray-700 hover:bg-gray-100'
                      }
                    `}
                    title={isCollapsed ? item.name : ''}
                  >
                    <Icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-white' : 'text-gray-500'}`} />
                    {!isCollapsed && (
                      <span className="font-medium truncate">{item.name}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* User Profile */}
      <div className="p-3 border-t border-gray-200">
        <div className={`
          flex items-center gap-2.5 px-2 py-1.5 rounded-lg
          ${isCollapsed ? 'justify-center' : ''}
        `}>
          <div className="w-8 h-8 rounded-full bg-gradient-to-r from-primary-600 to-primary-700 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
            {user?.username?.charAt(0).toUpperCase() || 'U'}
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gray-900 truncate">
                {user?.username}
              </p>
              <p className="text-xs text-gray-500 capitalize">
                {user?.role}
              </p>
            </div>
          )}
        </div>
        <div className={`mt-2 ${isCollapsed ? 'flex justify-center' : ''}`}>
          <LanguageSwitcher compact={isCollapsed} />
        </div>
        <button
          onClick={handleLogout}
          className={`
            w-full mt-2 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm
            text-gray-700 hover:bg-red-50 hover:text-red-600
            transition-colors
            ${isCollapsed ? 'justify-center' : ''}
          `}
          title={isCollapsed ? 'Logout' : ''}
        >
          <LogOut className="w-4 h-4 flex-shrink-0" />
          {!isCollapsed && <span className="font-medium">Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Menu Button */}
      <button
        onClick={() => setIsMobileOpen(true)}
        className="lg:hidden fixed top-4 left-4 z-40 p-2 bg-white rounded-lg shadow-md"
      >
        <MenuIcon className="w-6 h-6 text-gray-700" />
      </button>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed top-0 left-0 h-full z-50
          transition-all duration-300
          ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0
          ${isCollapsed ? 'w-16' : 'w-56'}
        `}
      >
        <SidebarContent />
      </aside>
    </>
  );
}

export default Sidebar;
