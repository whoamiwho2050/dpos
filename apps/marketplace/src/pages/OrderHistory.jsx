import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, AlertCircle, Clock, ChevronRight } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import SkeletonCard from '../components/SkeletonCard';

function statusBadge(status) {
  const map = {
    pending: { text: 'Pending', cls: 'bg-amber-100 text-amber-700' },
    confirmed: { text: 'Confirmed', cls: 'bg-blue-100 text-blue-700' },
    preparing: { text: 'Preparing', cls: 'bg-purple-100 text-purple-700' },
    ready: { text: 'Ready', cls: 'bg-green-100 text-green-700' },
    collected: { text: 'Collected', cls: 'bg-stone-100 text-stone-600' },
    cancelled: { text: 'Cancelled', cls: 'bg-red-100 text-red-700' },
  };
  return map[status] || { text: status, cls: 'bg-stone-100 text-stone-600' };
}

function formatPrice(cents) {
  if (cents == null) return '$0.00';
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export default function OrderHistory() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/api/orders')
      .then((r) => setOrders(r.data?.orders || r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'My Account', to: '/profile' }, { label: 'Orders' }];

  return (
    <div className="space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">My Orders</h1>
        <p className="mt-1 text-stone-600">Your takeaway order history.</p>
      </header>

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {loading && (
        <ul className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => <li key={i}><SkeletonCard /></li>)}
        </ul>
      )}

      {!loading && !err && orders.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <ShoppingBag className="mx-auto mb-4 h-12 w-12 text-stone-300" />
          <p className="text-lg font-medium text-stone-800">No orders yet</p>
          <p className="mt-2 text-stone-600">Browse venue menus to place your first takeaway order.</p>
          <Link
            to="/venues"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Browse venues
          </Link>
        </div>
      )}

      {!loading && orders.length > 0 && (
        <ul className="space-y-4">
          {orders.map((order) => {
            const badge = statusBadge(order.status);
            const isActive = ['pending', 'confirmed', 'preparing', 'ready'].includes(order.status);
            return (
              <li key={order.id}>
                <Link
                  to={`/orders/${order.id}`}
                  className={`flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover sm:flex-row sm:items-center sm:justify-between ${
                    isActive ? 'border-brand/30 ring-1 ring-brand/10' : 'border-stone-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-stone-900">Order #{order.id}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.text}</span>
                      {isActive && (
                        <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-brand" />
                      )}
                    </div>
                    {order.venue_name && (
                      <p className="mt-1 text-sm text-stone-600">{order.venue_name}</p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-stone-400">
                      <span>{formatDate(order.created_at)}</span>
                      {order.pickup_time && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" /> Pickup: {order.pickup_time}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-lg font-bold text-stone-900">{formatPrice(order.total_cents)}</span>
                    <ChevronRight className="h-5 w-5 text-stone-400" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
