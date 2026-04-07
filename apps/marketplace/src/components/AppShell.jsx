import { Link, useLocation } from 'react-router-dom';
import { getMarketplaceToken } from '../api';
import BottomNav from './BottomNav';
import NotificationBell from './NotificationBell';

export default function AppShell({ children, mainClassName = '' }) {
  useLocation();
  const authed = !!getMarketplaceToken();

  return (
    <div className="flex min-h-screen flex-col bg-stone-50">
      <header className="sticky top-0 z-40 border-b border-nav-border bg-nav shadow-sm">
        <div className="mx-auto flex max-w-content items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="text-lg font-bold tracking-tight text-white">
            TKawa
          </Link>
          <nav className="flex flex-wrap items-center justify-end gap-1 sm:gap-2">
            <Link
              to="/venues"
              className="hidden min-h-[44px] items-center rounded-lg px-3 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white sm:flex"
            >
              Venues
            </Link>
            <Link
              to="/deals"
              className="hidden min-h-[44px] items-center rounded-lg px-3 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white sm:flex"
            >
              Deals
            </Link>
            <Link
              to="/wallet"
              className="hidden min-h-[44px] items-center rounded-lg px-3 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white sm:flex"
            >
              Wallet
            </Link>
            {authed && <NotificationBell />}
            {!authed ? (
              <>
                <Link
                  to="/login"
                  className="flex min-h-[44px] items-center rounded-lg px-3 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="flex min-h-[44px] items-center rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-accent-dark"
                >
                  Sign up
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/profile"
                  className="hidden min-h-[44px] items-center rounded-lg px-3 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white sm:flex"
                >
                  Profile
                </Link>
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg px-3 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white"
                  onClick={() => {
                    localStorage.removeItem('mkt_token');
                    window.location.href = '/';
                  }}
                >
                  Log out
                </button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className={`mx-auto w-full max-w-content flex-1 px-4 py-8 pb-24 sm:pb-8 sm:px-6 lg:px-8 ${mainClassName}`}>
        {children}
      </main>
      <footer className="hidden border-t border-stone-200 bg-white py-8 text-center text-sm text-stone-500 sm:block">
        <p>Partner venues · Dine-in offers · Wallet top-ups</p>
      </footer>
      <BottomNav />
    </div>
  );
}
