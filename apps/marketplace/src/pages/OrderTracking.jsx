import { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { MapPin, Clock, Package, ChefHat, CheckCircle, AlertCircle, ShoppingBag } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';

const STATUS_STEPS = [
  { key: 'pending', label: 'Order Placed', icon: ShoppingBag, description: 'Waiting for venue to confirm' },
  { key: 'confirmed', label: 'Confirmed', icon: CheckCircle, description: 'Venue accepted your order' },
  { key: 'preparing', label: 'Preparing', icon: ChefHat, description: 'Your food is being prepared' },
  { key: 'ready', label: 'Ready', icon: Package, description: 'Your order is ready for pickup' },
  { key: 'collected', label: 'Collected', icon: CheckCircle, description: 'Order complete' },
];

function getStepIndex(status) {
  const idx = STATUS_STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function formatPrice(cents) {
  if (cents == null) return '$0.00';
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export default function OrderTracking() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const pollRef = useRef(null);

  function fetchOrder() {
    return api
      .get(`/api/orders/${orderId}`)
      .then((r) => {
        setOrder(r.data?.order || r.data);
        setErr('');
      })
      .catch((e) => setErr(e.response?.data?.error || e.message));
  }

  useEffect(() => {
    setLoading(true);
    fetchOrder().finally(() => setLoading(false));

    // Poll for status updates every 15s for active orders
    pollRef.current = setInterval(() => {
      fetchOrder();
    }, 15000);

    return () => clearInterval(pollRef.current);
  }, [orderId]);

  // Stop polling once order is terminal
  useEffect(() => {
    if (order && ['collected', 'cancelled'].includes(order.status)) {
      clearInterval(pollRef.current);
    }
  }, [order?.status]);

  const crumbs = [
    { label: 'Home', to: '/' },
    { label: 'Orders', to: '/orders' },
    { label: `Order #${orderId}` },
  ];

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  if (err && !order) {
    return (
      <div className="mx-auto max-w-lg space-y-6">
        <Breadcrumbs items={crumbs} />
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
        <Link to="/orders" className="text-sm font-medium text-brand hover:underline">
          Back to Orders
        </Link>
      </div>
    );
  }

  const currentStep = getStepIndex(order.status);
  const isCancelled = order.status === 'cancelled';
  const items = order.items || [];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Order #{order.id}</h1>
        <p className="mt-1 text-stone-600">
          {order.venue_name && (
            <Link to={`/venues/${order.venue_slug}`} className="font-medium text-brand hover:underline">
              {order.venue_name}
            </Link>
          )}
          {order.created_at && <span className="text-stone-400"> -- {formatDate(order.created_at)}</span>}
        </p>
      </header>

      {/* Status tracker */}
      {isCancelled ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-4 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-red-400" />
          <p className="mt-2 font-semibold text-red-800">Order Cancelled</p>
        </div>
      ) : (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-card">
          <h2 className="mb-6 text-sm font-semibold uppercase tracking-wider text-stone-500">Order Status</h2>
          <ol className="relative space-y-0">
            {STATUS_STEPS.map((step, i) => {
              const isComplete = i <= currentStep;
              const isCurrent = i === currentStep;
              const Icon = step.icon;
              return (
                <li key={step.key} className="relative flex gap-4 pb-8 last:pb-0">
                  {/* Connecting line */}
                  {i < STATUS_STEPS.length - 1 && (
                    <div
                      className={`absolute left-[17px] top-10 h-[calc(100%-2rem)] w-0.5 ${
                        i < currentStep ? 'bg-brand' : 'bg-stone-200'
                      }`}
                    />
                  )}
                  {/* Step circle */}
                  <div
                    className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      isCurrent
                        ? 'bg-brand text-white shadow-md shadow-brand/30'
                        : isComplete
                        ? 'bg-brand/10 text-brand'
                        : 'bg-stone-100 text-stone-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  {/* Label */}
                  <div className="pt-1">
                    <p className={`font-semibold ${isComplete ? 'text-stone-900' : 'text-stone-400'}`}>
                      {step.label}
                      {isCurrent && (
                        <span className="ml-2 inline-flex h-2 w-2 animate-pulse rounded-full bg-brand" />
                      )}
                    </p>
                    <p className={`text-sm ${isComplete ? 'text-stone-600' : 'text-stone-400'}`}>
                      {step.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Order details */}
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-card">
        <h2 className="text-lg font-bold text-stone-900">Order Details</h2>

        {order.pickup_time && (
          <div className="mt-3 flex items-center gap-2 text-sm text-stone-600">
            <Clock className="h-4 w-4 text-stone-400" />
            Pickup at {order.pickup_time}
          </div>
        )}

        {order.venue_name && (
          <div className="mt-2 flex items-center gap-2 text-sm text-stone-600">
            <MapPin className="h-4 w-4 text-stone-400" />
            {order.venue_name}
          </div>
        )}

        {/* Items */}
        {items.length > 0 && (
          <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-stone-900">{item.quantity}x {item.name}</span>
                  {item.notes && <p className="text-xs text-stone-500">{item.notes}</p>}
                </div>
                <span className="shrink-0 font-medium text-stone-700">
                  {formatPrice(item.unit_price_cents * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {/* Totals */}
        <div className="mt-4 space-y-2 border-t border-stone-100 pt-4 text-sm">
          <div className="flex justify-between text-stone-600">
            <span>Subtotal</span>
            <span>{formatPrice(order.subtotal_cents)}</span>
          </div>
          {order.discount_cents > 0 && (
            <div className="flex justify-between font-medium text-green-700">
              <span>Discount</span>
              <span>-{formatPrice(order.discount_cents)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold text-stone-900">
            <span>Total</span>
            <span>{formatPrice(order.total_cents)}</span>
          </div>
          <p className="text-xs text-stone-400 capitalize">
            Paid via {order.payment_method}
          </p>
        </div>

        {order.special_instructions && (
          <div className="mt-4 rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-600">
            <span className="font-medium text-stone-700">Notes: </span>
            {order.special_instructions}
          </div>
        )}
      </div>

      <Link
        to="/orders"
        className="block text-center text-sm font-medium text-brand hover:underline"
      >
        View all orders
      </Link>
    </div>
  );
}
