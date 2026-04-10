import {
  LayoutDashboard,
  Building2,
  Ticket,
  TrendingUp,
  Activity,
  Zap,
  Shield,
  Megaphone,
  UserCog,
  ScrollText,
  Settings,
  Wallet,
  Store,
} from 'lucide-react';

const SUPER_ADMIN_NAV = [
  { path: '/super-admin', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { path: '/super-admin/tenants', label: 'Tenants', icon: Building2 },
  { path: '/super-admin/support', label: 'Support', icon: Ticket },
  { path: '/super-admin/billing', label: 'Billing', icon: Wallet },
  { path: '/super-admin/marketplace', label: 'Marketplace', icon: Store },
  { path: '/super-admin/analytics', label: 'Analytics', icon: TrendingUp },
  { path: '/super-admin/system', label: 'System Health', icon: Activity },
  { path: '/super-admin/features', label: 'Features', icon: Zap },
  { path: '/super-admin/bulk', label: 'Bulk Operations', icon: Shield },
  { path: '/super-admin/announcements', label: 'Announcements', icon: Megaphone },
  { path: '/super-admin/admins', label: 'Admin Users', icon: UserCog },
  { path: '/super-admin/audit', label: 'Audit Log', icon: ScrollText },
  { path: '/super-admin/settings', label: 'Settings', icon: Settings },
];

export const EXTRA_BREADCRUMBS = {
  '/super-admin/tenants/new': 'New Tenant',
  '/super-admin/support/new': 'New Ticket',
};

export function getBreadcrumbLabel(path) {
  const item = SUPER_ADMIN_NAV.find(n => n.path === path);
  if (item) return item.label;
  return EXTRA_BREADCRUMBS[path] || null;
}

export default SUPER_ADMIN_NAV;
