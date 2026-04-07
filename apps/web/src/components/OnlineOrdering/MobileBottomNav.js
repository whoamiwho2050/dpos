import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, ShoppingCart, Clock, User } from 'lucide-react';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext';

function MobileBottomNav({ cartCount = 0, onCartClick = null }) {
  const location = useLocation();
  const { isAuthenticated } = useCustomerAuth();

  const navItems = [
    { path: '/order', icon: Home, label: 'Menu' },
    { path: '/order/history', icon: Clock, label: 'Orders' },
    { path: '/order/profile', icon: User, label: 'Profile', requiresAuth: true },
  ];

  const isActive = (path) => {
    if (path === '/order') {
      return location.pathname === '/order' || location.pathname === '/order/';
    }
    return location.pathname.startsWith(path);
  };

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 glass-heavy z-50 safe-area-bottom border-t border-gray-200/50">
      <div className="flex items-center justify-around h-16">
        {navItems
          .filter(item => !item.requiresAuth || isAuthenticated)
          .map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);

            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex flex-col items-center justify-center flex-1 h-full relative transition-colors ${
                  active ? 'text-primary-600' : 'text-gray-400'
                }`}
              >
                <div className="relative">
                  <Icon size={22} strokeWidth={active ? 2.5 : 2} />
                </div>
                <span className={`text-[10px] mt-0.5 font-semibold ${active ? 'text-primary-600' : 'text-gray-400'}`}>
                  {item.label}
                </span>
                {active && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-10 h-0.5 gradient-primary rounded-full" />
                )}
              </Link>
            );
          })}

        {/* Cart button */}
        <Link
          to="/order"
          onClick={onCartClick}
          className={`flex flex-col items-center justify-center flex-1 h-full relative text-gray-400`}
        >
          <div className="relative">
            <ShoppingCart size={22} strokeWidth={2} />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 gradient-primary text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center shadow-sm animate-badge-pop" key={cartCount}>
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </div>
          <span className="text-[10px] mt-0.5 font-semibold text-gray-400">
            Cart
          </span>
        </Link>
      </div>
    </nav>
  );
}

export default MobileBottomNav;
