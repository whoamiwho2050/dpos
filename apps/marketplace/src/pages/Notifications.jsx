import { useEffect, useState } from 'react';
import { Bell, ShoppingBag, Wallet, Users, CheckCircle, AlertCircle, Ticket } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';

const TYPE_ICONS = {
  deal_nearby: Ticket,
  deal_expiring: Ticket,
  order_status: ShoppingBag,
  redemption_confirmed: ShoppingBag,
  wallet_topup: Wallet,
  referral_bonus: Users,
  promo: Bell,
};

function timeAgo(iso) {
  const diff = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/api/notifications')
      .then((r) => setNotifications(r.data?.notifications || r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  function markRead(id) {
    api.put(`/api/notifications/${id}/read`)
      .then(() => {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
        );
      })
      .catch(() => {});
  }

  function markAllRead() {
    api.put('/api/notifications/read-all')
      .then(() => {
        setNotifications((prev) =>
          prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() }))
        );
      })
      .catch(() => {});
  }

  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Notifications' }];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <Breadcrumbs items={crumbs} />

      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900">Notifications</h1>
          <p className="mt-1 text-stone-600">
            {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up!'}
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="flex items-center gap-1.5 rounded-full bg-brand/10 px-4 py-2 text-sm font-medium text-brand transition hover:bg-brand/20"
          >
            <CheckCircle className="h-4 w-4" />
            Mark all read
          </button>
        )}
      </header>

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {loading && (
        <div className="flex min-h-[20vh] items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
        </div>
      )}

      {!loading && notifications.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <Bell className="mx-auto mb-4 h-12 w-12 text-stone-300" />
          <p className="text-lg font-medium text-stone-800">No notifications yet</p>
          <p className="mt-2 text-stone-600">We will let you know about deals, orders, and updates.</p>
        </div>
      )}

      {!loading && notifications.length > 0 && (
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-card">
          {notifications.map((n) => {
            const Icon = TYPE_ICONS[n.type] || Bell;
            return (
              <li
                key={n.id}
                className={`flex gap-4 px-5 py-4 transition ${!n.read_at ? 'bg-brand/5' : ''}`}
              >
                <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  !n.read_at ? 'bg-brand/10 text-brand' : 'bg-stone-100 text-stone-400'
                }`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-stone-900">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-stone-600">{n.body}</p>}
                  <p className="mt-1 text-xs text-stone-400">{timeAgo(n.sent_at || n.created_at)}</p>
                </div>
                {!n.read_at && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="shrink-0 self-center rounded-full p-2 text-stone-400 transition hover:bg-stone-100 hover:text-stone-600"
                    aria-label="Mark as read"
                  >
                    <CheckCircle className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
