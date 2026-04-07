import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Search, Bell, ChevronRight, User, Lock } from 'lucide-react';
import axios from 'axios';
import { API_BASE_URL } from '../config';

function TopBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, lockScreen, isPinSession } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [notifications, setNotifications] = useState([]);

  // Generate breadcrumbs from path
  const getBreadcrumbs = () => {
    const path = location.pathname;
    const paths = path.split('/').filter(Boolean);
    
    const breadcrumbMap = {
      'dashboard': 'Dashboard',
      'orders': 'Orders',
      'kitchen': 'Kitchen',
      'tables': 'Tables',
      'menu': 'Menu',
      'modifiers': 'Modifiers',
      'stock': 'Stock',
      'invoices': 'Invoices',
      'suppliers': 'Suppliers',
      'customers': 'Customers',
      'loyalty': 'Loyalty',
      'reports': 'Reports',
      'users': 'Users',
      'printer-setup': 'Printer Setup',
      'backup': 'Backup',
      'settings': 'Settings',
    };

    if (path === '/') {
      return [{ name: 'POS', path: '/' }];
    }

    return paths.map((p, index) => ({
      name: breadcrumbMap[p] || p.charAt(0).toUpperCase() + p.slice(1),
      path: '/' + paths.slice(0, index + 1).join('/')
    }));
  };

  const handleSearch = async (query) => {
    setSearchQuery(query);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }

    try {
      // Search orders and customers
      const [ordersRes, customersRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/orders/search?q=${encodeURIComponent(query)}`).catch(() => ({ data: [] })),
        axios.get(`${API_BASE_URL}/customers/search/${encodeURIComponent(query)}`).catch(() => ({ data: [] }))
      ]);

      const results = [
        ...ordersRes.data.slice(0, 3).map(order => ({
          type: 'order',
          id: order.id,
          title: `Order ${order.order_number}`,
          subtitle: `$${parseFloat(order.total_amount).toFixed(2)}`,
          path: `/orders`
        })),
        ...customersRes.data.slice(0, 3).map(customer => ({
          type: 'customer',
          id: customer.id,
          title: customer.name,
          subtitle: customer.phone || customer.email || '',
          path: `/customers`
        }))
      ];

      setSearchResults(results);
    } catch (error) {
      console.error('Search error:', error);
    }
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
      <div className="px-6 py-4">
        <div className="flex items-center justify-between">
          {/* Breadcrumbs */}
          <nav className="flex items-center space-x-2 text-sm">
            <button
              onClick={() => navigate('/dashboard')}
              className="text-gray-500 hover:text-gray-700 transition-colors"
            >
              Home
            </button>
            {breadcrumbs.map((crumb, index) => (
              <React.Fragment key={crumb.path}>
                <ChevronRight className="w-4 h-4 text-gray-400" />
                {index === breadcrumbs.length - 1 ? (
                  <span className="text-gray-900 font-medium">{crumb.name}</span>
                ) : (
                  <button
                    onClick={() => navigate(crumb.path)}
                    className="text-gray-500 hover:text-gray-700 transition-colors"
                  >
                    {crumb.name}
                  </button>
                )}
              </React.Fragment>
            ))}
          </nav>

          {/* Right side */}
          <div className="flex items-center gap-4">
            {/* Search */}
            <div className="relative">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search orders, customers..."
                  value={searchQuery}
                  onChange={(e) => handleSearch(e.target.value)}
                  className="pl-10 pr-4 py-2 w-64 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
              
              {/* Search Results Dropdown */}
              {searchResults.length > 0 && (
                <div className="absolute top-full mt-2 w-64 bg-white border border-gray-200 rounded-lg shadow-large z-50 max-h-96 overflow-y-auto">
                  {searchResults.map((result) => (
                    <button
                      key={`${result.type}-${result.id}`}
                      onClick={() => {
                        navigate(result.path);
                        setSearchQuery('');
                        setSearchResults([]);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-b-0"
                    >
                      <div className="font-medium text-gray-900">{result.title}</div>
                      {result.subtitle && (
                        <div className="text-sm text-gray-500">{result.subtitle}</div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications */}
            <button className="relative p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <Bell className="w-5 h-5 text-gray-600" />
              {notifications.length > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
              )}
            </button>

            {/* User Menu */}
            <div className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-r from-primary-600 to-primary-700 flex items-center justify-center text-white font-semibold text-sm">
                  {user?.username?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="hidden md:block text-left">
                  <div className="text-sm font-medium text-gray-900">{user?.username}</div>
                  <div className="text-xs text-gray-500 capitalize">{user?.role}</div>
                </div>
              </button>

              {showUserMenu && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setShowUserMenu(false)}
                  />
                  <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-large z-20">
                    <div className="p-2">
                      <div className="px-3 py-2 text-sm text-gray-500 border-b border-gray-100">
                        {user?.email || 'No email'}
                      </div>
                      <button
                        onClick={() => {
                          setShowUserMenu(false);
                          // Add settings page navigation if needed
                        }}
                        className="w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                      >
                        Settings
                      </button>
                      {isPinSession && (
                        <button
                          onClick={() => { setShowUserMenu(false); lockScreen(); }}
                          className="w-full px-3 py-2 text-left text-sm text-amber-600 hover:bg-amber-50 rounded-lg transition-colors flex items-center gap-2"
                        >
                          <Lock className="w-4 h-4" />
                          Lock Terminal
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export default TopBar;
