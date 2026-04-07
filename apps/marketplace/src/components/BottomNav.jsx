import { Link, useLocation } from 'react-router-dom';
import { Home, Ticket, Wallet, User } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', icon: Home, label: 'Home', exact: true },
  { to: '/deals', icon: Ticket, label: 'Deals' },
  { to: '/wallet', icon: Wallet, label: 'Wallet' },
  { to: '/profile', icon: User, label: 'Profile' },
];

export default function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-nav-border bg-nav sm:hidden">
      <ul className="flex">
        {NAV_ITEMS.map(({ to, icon: Icon, label, exact }) => {
          const active = exact ? pathname === to : pathname.startsWith(to);
          return (
            <li key={to} className="flex-1">
              <Link
                to={to}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-medium transition ${
                  active ? 'text-brand-light' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
