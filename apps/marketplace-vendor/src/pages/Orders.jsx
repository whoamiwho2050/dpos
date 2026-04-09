import { useState, useEffect, useCallback } from 'react';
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
import api from '../api';

const STATUS_CONFIG = {
  pending: { label: 'Pending', color: 'bg-yellow-50 text-yellow-700 border-yellow-200', icon: Clock, next: 'confirmed' },
  confirmed: { label: 'Confirmed', color: 'bg-blue-50 text-blue-700 border-blue-200', icon: CheckCircle, next: 'preparing' },
  preparing: { label: 'Preparing', color: 'bg-orange-50 text-orange-700 border-orange-200', icon: ChefHat, next: 'ready' },
  ready: { label: 'Ready', color: 'bg-green-50 text-green-700 border-green-200', icon: PackageCheck, next: 'collected' },
  collected: { label: 'Collected', color: 'bg-gray-100 text-gray-600', icon: CheckCircle, next: null },
  cancelled: { label: 'Cancelled', color: 'bg-red-50 text-red-600', icon: XCircle, next: null },
};

const NEXT_LABELS = {
  confirmed: 'Confirm',
  preparing: 'Start Preparing',
  ready: 'Mark Ready',
  collected: 'Mark Collected',
};

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [updating, setUpdating] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/orders');
      setOrders(Array.isArray(data) ? data : data?.orders || []);
    } catch {
      // silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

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

  const filtered = filter === 'all' ? orders : orders.filter((o) => o.status === filter);
  const activeCount = orders.filter((o) => ['pending', 'confirmed', 'preparing', 'ready'].includes(o.status)).length;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
          <p className="mt-1 text-sm text-gray-500">
            Manage incoming takeaway orders
            {activeCount > 0 && <span className="ml-2 badge bg-brand/10 text-brand">{activeCount} active</span>}
          </p>
        </div>
        <button onClick={load} className="btn-secondary">
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {['all', 'pending', 'confirmed', 'preparing', 'ready', 'collected', 'cancelled'].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`badge cursor-pointer border px-3 py-1.5 text-sm capitalize transition ${
              filter === f ? 'border-brand bg-brand/5 text-brand' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            {f}
            {f !== 'all' && (
              <span className="ml-1.5 text-xs opacity-60">
                {orders.filter((o) => o.status === f).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card py-12 text-center">
          <ShoppingBag size={40} className="mx-auto mb-3 text-gray-300" />
          <p className="text-gray-500">No orders found</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const config = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
            const StatusIcon = config.icon;
            const items = order.items || order.order_items || [];
            return (
              <div key={order.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  {/* Left: order info */}
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      <span className={`badge border ${config.color}`}>
                        <StatusIcon size={12} className="mr-1" />
                        {config.label}
                      </span>
                      <span className="text-sm font-mono text-gray-400">#{order.id?.toString().slice(-6)}</span>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-sm">
                      <User size={14} className="text-gray-400" />
                      <span className="font-medium text-gray-700">
                        {order.consumer_name || order.consumerName || 'Customer'}
                      </span>
                    </div>

                    {/* Items */}
                    {items.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {items.map((item, i) => (
                          <div key={i} className="flex justify-between text-sm">
                            <span className="text-gray-600">
                              {item.quantity || 1}x {item.name}
                              {item.notes && <span className="ml-1 text-xs text-gray-400">({item.notes})</span>}
                            </span>
                            <span className="text-gray-500">
                              ${((item.unit_price_cents ?? item.unitPriceCents ?? 0) * (item.quantity || 1) / 100).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {order.special_instructions && (
                      <p className="mt-2 rounded bg-yellow-50 px-2 py-1 text-xs text-yellow-800">
                        Note: {order.special_instructions}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-400">
                      {(order.pickup_time || order.pickupTime) && (
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          Pickup: {new Date(order.pickup_time || order.pickupTime).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                      <span>
                        Placed: {new Date(order.created_at || order.createdAt).toLocaleString('en-AU', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}
                      </span>
                    </div>
                  </div>

                  {/* Right: total + action */}
                  <div className="flex flex-col items-end gap-3">
                    <div className="text-right">
                      <div className="text-xl font-bold text-gray-900">
                        ${((order.total_cents ?? order.totalCents ?? 0) / 100).toFixed(2)}
                      </div>
                      {(order.discount_cents ?? order.discountCents ?? 0) > 0 && (
                        <div className="text-xs text-green-600">
                          -${((order.discount_cents ?? order.discountCents) / 100).toFixed(2)} discount
                        </div>
                      )}
                    </div>
                    {config.next && (
                      <button
                        onClick={() => updateStatus(order.id, config.next)}
                        disabled={updating === order.id}
                        className="btn-primary py-2 text-sm"
                      >
                        {updating === order.id ? 'Updating...' : NEXT_LABELS[config.next]}
                      </button>
                    )}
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
