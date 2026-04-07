import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Store, LayoutDashboard, Package, Tag, User,
  LogOut, ChevronLeft, ChevronRight, ArrowUpCircle,
} from 'lucide-react';
import { useVendorAuth } from '../../contexts/VendorAuthContext';

const NAV = [
  { path: '/vendor-portal/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/vendor-portal/listings', label: 'Listings', icon: Package },
  { path: '/vendor-portal/offers', label: 'Offers & Deals', icon: Tag },
  { path: '/vendor-portal/profile', label: 'Business Profile', icon: User },
];

function StatusBadge({ status }) {
  const cfg = {
    active: 'bg-green-100 text-green-700',
    pending: 'bg-yellow-100 text-yellow-700',
    suspended: 'bg-red-100 text-red-700',
    rejected: 'bg-gray-100 text-gray-600',
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${cfg[status] || 'bg-gray-100 text-gray-600'}`}>
      {status}
    </span>
  );
}

export default function VendorPortalLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const { vendor, logout } = useVendorAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/vendor-portal/login');
  };

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <aside className={`fixed top-0 left-0 h-full bg-gray-900 text-white z-40 flex flex-col transition-all duration-300 ${collapsed ? 'w-16' : 'w-60'}`}>
        {/* Logo */}
        <div className="flex items-center h-16 px-4 border-b border-gray-800 flex-shrink-0">
          <div className="w-8 h-8 bg-indigo-500 rounded-lg flex items-center justify-center flex-shrink-0">
            <Store size={18} className="text-white" />
          </div>
          {!collapsed && (
            <div className="ml-3 overflow-hidden">
              <h1 className="text-sm font-bold truncate">Vendor Portal</h1>
              <p className="text-[10px] text-gray-400 truncate">TKawa Marketplace</p>
            </div>
          )}
        </div>

        {/* Vendor status */}
        {!collapsed && vendor && (
          <div className="px-4 py-3 border-b border-gray-800">
            <p className="text-xs text-gray-400 truncate">{vendor.business_name}</p>
            <div className="mt-1">
              <StatusBadge status={vendor.status} />
            </div>
          </div>
        )}

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-1">
          {NAV.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path} to={path}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800'
                }`
              }
              title={collapsed ? label : undefined}
            >
              <Icon size={18} className="flex-shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Upgrade CTA */}
        {!collapsed && vendor?.plan === 'marketplace_free' && (
          <div className="mx-3 mb-3 bg-indigo-900 rounded-xl p-3">
            <div className="flex items-center gap-2 mb-1">
              <ArrowUpCircle size={14} className="text-indigo-300" />
              <span className="text-xs font-semibold text-indigo-200">Upgrade to POS</span>
            </div>
            <p className="text-[10px] text-indigo-400 mb-2">Get full POS + kitchen display + hardware support</p>
            <NavLink
              to="/vendor-portal/upgrade"
              className="block text-center text-xs bg-indigo-500 text-white rounded-lg py-1.5 font-medium hover:bg-indigo-400"
            >
              Learn More
            </NavLink>
          </div>
        )}

        {/* Collapse + Logout */}
        <div className="border-t border-gray-800 p-2 space-y-1 flex-shrink-0">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 text-sm transition-colors"
            title={collapsed ? 'Logout' : undefined}
          >
            <LogOut size={18} className="flex-shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
          <button
            onClick={() => setCollapsed(c => !c)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 text-sm transition-colors"
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className={`flex-1 flex flex-col min-h-screen transition-all duration-300 ${collapsed ? 'ml-16' : 'ml-60'}`}>
        {/* Pending approval banner */}
        {vendor?.status === 'pending' && (
          <div className="bg-yellow-50 border-b border-yellow-200 px-6 py-3 text-sm text-yellow-800 flex items-center gap-2">
            <span className="w-2 h-2 bg-yellow-400 rounded-full animate-pulse" />
            Your application is pending review. You can set up your listings now — they'll go live once approved.
          </div>
        )}
        {vendor?.status === 'suspended' && (
          <div className="bg-red-50 border-b border-red-200 px-6 py-3 text-sm text-red-800">
            Your account is currently suspended. Contact support for assistance.
          </div>
        )}
        <main className="flex-1 p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
