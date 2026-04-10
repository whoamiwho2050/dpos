import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ShoppingBag,
  Clock,
  CheckCircle,
  ChefHat,
  PackageCheck,
  XCircle,
  RefreshCw,
  User,
} from 'lucide-react';
import { useMarketplace } from '../hooks/useMarketplace';

const STATUS_CONFIG = {
  pending:   { label: 'Pending',   color: 'bg-yellow-50 text-yellow-700 border-yellow-200',  icon: Clock,        next: 'confirmed' },
  confirmed: { label: 'Confirmed', color: 'bg-blue-50 text-blue-700 border-blue-200',        icon: CheckCircle,  next: 'preparing' },
  preparing: { label: 'Preparing', color: 'bg-orange-50 text-orange-700 border-orange-200',  icon: ChefHat,      next: 'ready' },
  ready:     { label: 'Ready',     color: 'bg-green-50 text-green-700 border-green-200',     icon: PackageCheck, next: 'collected' },
  collected: { label: 'Collected', color: 'bg-gray-100 text-gray-600',                       icon: CheckCircle,  next: null },
  cancelled: { label: 'Cancelled', color: 'bg-red-50 text-red-600',                          icon: XCircle,      next: null },
};

const NEXT_LABELS = {
  confirmed: 'Confirm',
  preparing: 'Start Preparing',
  ready: 'Mark Ready',
  collected: 'Mark Collected',
};

const FILTER_TABS = ['all', 'pending', 'confirmed', 'preparing', 'ready', 'collected', 'cancelled'];

function timeElapsed(dateStr) {
  if (!dateStr) return null;
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function MarketplaceOrders() {
  const { api, isLinked } = useMarketplace();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [updating, setUpdating] = useState(null);
  const intervalRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/orders');
      setOrders(Array.isArray(data) ? data : data?.orders || []);
    } catch {
      // silently fail on background refresh
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    load();
    intervalRef.current = setInterval(load, 30000);
    return () => clearInterval(intervalRef.current);
  }, [load]);

  const updateStatus = async (orderId, newStatus) => {
    setUpdating(orderId);
    try {
      await api.put(`/api/vendor/orders/${orderId}/status`, { status: newStatus });
      load();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update order status');
    } finally {
      setUpdating(null);
    }
  };

  const cancelOrder = async (orderId) => {
    if (!window.confirm('Cancel this order? This cannot be undone.')) return;
    await updateStatus(orderId, 'cancelled');
  };

  const filtered = filter === 'all' ? orders : orders.filter((o) => o.status === filter);
  const activeCount = orders.filter((o) => ['pending', 'confirmed', 'preparing', 'ready'].includes(o.status)).length;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (!isLinked) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-gray-500">
        <ShoppingBag size={40} className="text-gray-300" />
        <p className="text-sm">Marketplace account not linked. Configure it in Settings.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Marketplace Orders</h1>
          <p className="mt-1 text-sm text-gray-500">
            Manage incoming takeaway orders
            {activeCount > 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
                {activeCount} active
              </span>
            )}
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 transition"
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {FILTER_TABS.map((f) => {
          const count = f !== 'all' ? orders.filter((o) => o.status === f).length : orders.length;
          const active = filter === f;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm capitalize transition ${
                active
                  ? 'border-blue-400 bg-blue-50 text-blue-700 font-medium'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {f}
              <span className={`text-xs ${active ? 'text-blue-500' : 'text-gray-400'}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Order list */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white py-14 text-center shadow-sm">
          <ShoppingBag size={40} className="mb-3 text-gray-300" />
          <p className="text-gray-500">No orders found</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const config = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
            const StatusIcon = config.icon;
            const items = order.items || order.order_items || [];
            const createdAt = order.created_at || order.createdAt;
            const pickupTime = order.pickup_time || order.pickupTime;
            const totalCents = order.total_cents ?? order.totalCents ?? 0;
            const discountCents = order.discount_cents ?? order.discountCents ?? 0;
            const customerName = order.consumer_name || order.consumerName || 'Customer';
            const isUpdating = updating === order.id;

            return (
              <div
                key={order.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  {/* Left: order info */}
                  <div className="flex-1 min-w-0">
                    {/* Status badge + order # */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${config.color}`}>
                        <StatusIcon size={11} className="mr-1" />
                        {config.label}
                      </span>
                      <span className="font-mono text-xs text-gray-400">
                        #{order.id?.toString().slice(-6)}
                      </span>
                      {createdAt && (
                        <span className="text-xs text-gray-400">{timeElapsed(createdAt)}</span>
                      )}
                    </div>

                    {/* Customer */}
                    <div className="mt-3 flex items-center gap-1.5 text-sm">
                      <User size={13} className="text-gray-400" />
                      <span className="font-medium text-gray-700">{customerName}</span>
                    </div>

                    {/* Items */}
                    {items.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {items.map((item, i) => (
                          <div key={i} className="flex justify-between text-sm">
                            <span className="text-gray-600">
                              {item.quantity || 1}× {item.name}
                              {item.notes && (
                                <span className="ml-1 text-xs text-gray-400">({item.notes})</span>
                              )}
                            </span>
                            <span className="ml-4 shrink-0 text-gray-500">
                              ${(((item.unit_price_cents ?? item.unitPriceCents ?? 0) * (item.quantity || 1)) / 100).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Special instructions */}
                    {order.special_instructions && (
                      <p className="mt-2 rounded-md bg-yellow-50 px-3 py-1.5 text-xs text-yellow-800">
                        Note: {order.special_instructions}
                      </p>
                    )}

                    {/* Pickup time + placed time */}
                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-400">
                      {pickupTime && (
                        <span className="flex items-center gap-1">
                          <Clock size={11} />
                          Pickup:{' '}
                          {new Date(pickupTime).toLocaleTimeString('en-AU', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      {createdAt && (
                        <span>
                          Placed:{' '}
                          {new Date(createdAt).toLocaleString('en-AU', {
                            hour: '2-digit',
                            minute: '2-digit',
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: total + actions */}
                  <div className="flex flex-col items-end gap-3">
                    <div className="text-right">
                      <div className="text-xl font-bold text-gray-900">
                        ${(totalCents / 100).toFixed(2)}
                      </div>
                      {discountCents > 0 && (
                        <div className="text-xs text-green-600">
                          −${(discountCents / 100).toFixed(2)} discount
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      {config.next && (
                        <button
                          onClick={() => updateStatus(order.id, config.next)}
                          disabled={isUpdating}
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition"
                        >
                          {isUpdating ? 'Updating…' : NEXT_LABELS[config.next]}
                        </button>
                      )}
                      {!['collected', 'cancelled'].includes(order.status) && (
                        <button
                          onClick={() => cancelOrder(order.id)}
                          disabled={isUpdating}
                          className="text-xs text-red-500 hover:text-red-700 disabled:opacity-40 transition"
                        >
                          Cancel order
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
