import React, { useState, useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ShoppingCart, Phone, MapPin, User, LogOut } from 'lucide-react';
import { publicAPI } from '../../api';
import { useCustomerAuth } from '../../contexts/CustomerAuthContext';
import { useCart } from '../../contexts/CartContext';
import CustomerAuth from './CustomerAuth';
import MobileBottomNav from './MobileBottomNav';

function PublicLayout() {
  const [restaurant, setRestaurant] = useState({});
  const [branding, setBranding] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { customer, isAuthenticated, logout } = useCustomerAuth();
  const { cartCount } = useCart();

  useEffect(() => {
    publicAPI.getRestaurant().then(res => {
      setRestaurant(res.data);
      if (res.data.name) document.title = `${res.data.name} - Order Online`;
    }).catch(() => {});

    const slug = window.location.hostname.split('.')[0];
    if (slug && slug !== 'localhost' && slug !== 'www') {
      publicAPI.getTenantBranding?.(slug)?.then(res => {
        if (res.data) setBranding(res.data);
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!branding) return;
    const root = document.documentElement;
    if (branding.primary_color) root.style.setProperty('--brand-primary', branding.primary_color);
    if (branding.secondary_color) root.style.setProperty('--brand-secondary', branding.secondary_color);
    if (branding.font) root.style.setProperty('--brand-font', branding.font);
    return () => {
      root.style.removeProperty('--brand-primary');
      root.style.removeProperty('--brand-secondary');
      root.style.removeProperty('--brand-font');
    };
  }, [branding]);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const logoUrl = branding?.logo_url || null;
  const brandName = restaurant.name || 'Restaurant';

  return (
    <div className="min-h-screen bg-gray-50" style={branding?.font ? { fontFamily: branding.font } : undefined}>
      {/* Frosted Glass Header */}
      <header className={`glass-heavy sticky top-0 z-40 safe-area-top transition-shadow duration-300 ${scrolled ? 'shadow-soft' : ''}`}>
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/order" className="flex items-center gap-3">
            {logoUrl ? (
              <img src={logoUrl} alt={brandName} className="w-11 h-11 rounded-xl object-cover shadow-soft ring-1 ring-black/5" />
            ) : (
              <div className="w-11 h-11 gradient-primary rounded-xl flex items-center justify-center shadow-soft"
                style={branding?.primary_color ? { background: branding.primary_color } : undefined}>
                <ShoppingCart className="w-5 h-5 text-white" />
              </div>
            )}
            <div>
              <h1 className="font-bold text-lg text-gray-900 leading-tight">{brandName}</h1>
              {restaurant.address && (
                <p className="text-[11px] text-gray-400 flex items-center gap-1 max-w-[200px] truncate">
                  <MapPin size={10} className="flex-shrink-0" />{restaurant.address}
                </p>
              )}
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <>
                <Link to="/order/profile"
                  className="flex items-center gap-2 px-3 py-2 bg-gray-100/80 rounded-xl hover:bg-gray-200/80 transition-colors">
                  <div className="w-6 h-6 rounded-full gradient-primary flex items-center justify-center">
                    <User size={12} className="text-white" />
                  </div>
                  <span className="text-sm font-medium text-gray-700 hidden sm:block">{customer?.name}</span>
                </Link>
                <button onClick={logout} className="p-2 hover:bg-gray-100/80 rounded-xl text-gray-400 hover:text-gray-600 transition-colors" title="Logout">
                  <LogOut size={16} />
                </button>
              </>
            ) : (
              <button onClick={() => setShowAuth(true)}
                className="px-4 py-2 rounded-xl text-sm font-semibold border-2 border-primary-600 text-primary-600 hover:bg-primary-50 flex items-center gap-2 transition-colors"
                style={branding?.primary_color ? { borderColor: branding.primary_color, color: branding.primary_color } : undefined}>
                <User size={15} /> Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-5">
        <Outlet context={{ restaurant, branding }} />
      </main>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-500 py-8 mt-8 pb-24 lg:pb-8">
        <div className="max-w-5xl mx-auto px-4 text-center space-y-2">
          {restaurant.phone && (
            <p className="text-sm flex items-center justify-center gap-2 text-gray-400">
              <Phone size={14} /> {restaurant.phone}
            </p>
          )}
          <p className="text-xs">&copy; {new Date().getFullYear()} {brandName}. Online Ordering powered by TKawa POS.</p>
        </div>
      </footer>

      <MobileBottomNav cartCount={cartCount} />

      {showAuth && (
        <CustomerAuth onClose={() => setShowAuth(false)} onSuccess={() => setShowAuth(false)} />
      )}
    </div>
  );
}

export default PublicLayout;
