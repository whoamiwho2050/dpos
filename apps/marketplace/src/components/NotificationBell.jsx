import { useEffect, useRef, useState } from 'react';
import { Bell, ShoppingBag, Wallet, Users, CheckCircle, X } from 'lucide-react';
import { api } from '../api';

const TYPE_ICONS = {
  redemption_confirmed: ShoppingBag,
  wallet_topup: Wallet,
  referral_bonus: Users,
};

function timeAgo(iso) {
  const diff = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export default function NotificationBell() {
  const [data, setData] = useState({ unread_count: 0, notifications: [] });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  function fetchNotifications() {
    api.get('/api/marketplace/me/notifications')
      .then((r) => setData(r.data))
      .catch(() => {});
  }

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, []);

  // Close on outside click
  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function markAllRead() {
    api.put('/api/marketplace/me/notifications/read-all')
      .then(() => {
        setData((d) => ({
          unread_count: 0,
          notifications: d.notifications.map((n) => ({ ...n, read_at: new Date().toISOString() })),
        }));
      })
      .catch(() => {});
  }

  function markRead(id) {
    api.put(`/api/marketplace/me/notifications/${id}/read`)
      .then(() => {
        setData((d) => ({
          unread_count: Math.max(0, d.unread_count - 1),
          notifications: d.notifications.map((n) =>
            n.id === id ? { ...n, read_at: new Date().toISOString() } : n
          ),
        }));
      })
      .catch(() => {});
  }

  const Icon = (type) => {
    const Ic = TYPE_ICONS[type] || Bell;
    return <Ic className="h-4 w-4 shrink-0" />;
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen((o) => !o)}
        className="relative flex min-h-[44px] items-center rounded-lg px-2.5 py-2 text-stone-300 transition hover:bg-white/10 hover:text-white"
      >
        <Bell className="h-5 w-5" />
        {data.unread_count > 0 && (
          <span className="absolute right-1 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
            {data.unread_count > 9 ? '9+' : data.unread_count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <span className="text-sm font-semibold text-stone-900">Notifications</span>
            {data.unread_count > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                <CheckCircle className="h-3 w-3" />
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto">
            {data.notifications.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-stone-500">No notifications yet.</li>
            )}
            {data.notifications.map((n) => (
              <li
                key={n.id}
                className={`flex gap-3 px-4 py-3 transition hover:bg-stone-50 ${!n.read_at ? 'bg-brand/5' : ''}`}
              >
                <div className={`mt-0.5 shrink-0 rounded-full p-1.5 ${!n.read_at ? 'bg-brand/10 text-brand' : 'bg-stone-100 text-stone-500'}`}>
                  {Icon(n.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-stone-900">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-xs text-stone-500 line-clamp-2">{n.body}</p>}
                  <p className="mt-1 text-xs text-stone-400">{timeAgo(n.created_at)}</p>
                </div>
                {!n.read_at && (
                  <button
                    type="button"
                    aria-label="Dismiss"
                    onClick={() => markRead(n.id)}
                    className="mt-0.5 shrink-0 text-stone-300 hover:text-stone-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
