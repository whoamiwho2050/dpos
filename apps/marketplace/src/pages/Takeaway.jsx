import { useEffect, useState, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { ShoppingBag, Plus, Minus, X, Clock, AlertCircle, ChevronLeft, Trash2 } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';

function formatPrice(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function Takeaway() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const offerId = searchParams.get('offer');

  const [venue, setVenue] = useState(null);
  const [menu, setMenu] = useState([]);
  const [offer, setOffer] = useState(null);
  const [cart, setCart] = useState([]);
  const [pickupTime, setPickupTime] = useState('');
  const [instructions, setInstructions] = useState('');
  const [payMethod, setPayMethod] = useState('wallet');
  const [loading, setLoading] = useState(true);
  const [ordering, setOrdering] = useState(false);
  const [err, setErr] = useState('');
  const [showCart, setShowCart] = useState(false);

  useEffect(() => {
    setLoading(true);
    setErr('');
    Promise.all([
      api.get(`/api/venues/${slug}`),
      api.get(`/api/venues/${slug}/menu`),
    ])
      .then(([venueRes, menuRes]) => {
        const v = venueRes.data;
        setVenue(v);
        setMenu(menuRes.data?.categories || []);
        // Find the offer if specified
        if (offerId && v.offers) {
          const o = v.offers.find((x) => String(x.id) === String(offerId));
          setOffer(o || null);
        }
      })
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, [slug, offerId]);

  function addToCart(item) {
    setCart((prev) => {
      const existing = prev.find((c) => c.menu_item_id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.menu_item_id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { menu_item_id: item.id, name: item.name, price_cents: item.price_cents, quantity: 1 }];
    });
  }

  function updateQty(itemId, delta) {
    setCart((prev) => {
      return prev
        .map((c) => (c.menu_item_id === itemId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0);
    });
  }

  function removeItem(itemId) {
    setCart((prev) => prev.filter((c) => c.menu_item_id !== itemId));
  }

  const subtotal = useMemo(() => cart.reduce((s, c) => s + c.price_cents * c.quantity, 0), [cart]);
  const discount = useMemo(() => {
    if (!offer) return 0;
    if (offer.discount_type === 'percent') return Math.round(subtotal * Number(offer.discount_value) / 100);
    if (offer.discount_type === 'fixed') return Math.min(Number(offer.discount_value) * 100, subtotal);
    return 0;
  }, [offer, subtotal]);
  const total = subtotal - discount;
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  // Generate pickup time options (next 2 hours in 15-min increments)
  const pickupOptions = useMemo(() => {
    const opts = [];
    const now = new Date();
    const start = new Date(now.getTime() + 20 * 60000); // 20 min from now
    start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
    for (let i = 0; i < 8; i++) {
      const t = new Date(start.getTime() + i * 15 * 60000);
      opts.push(t.toTimeString().slice(0, 5));
    }
    return opts;
  }, []);

  async function handleCheckout() {
    if (cart.length === 0) return;
    setOrdering(true);
    setErr('');
    try {
      const body = {
        venue_id: venue.id,
        payment_method: payMethod,
        pickup_time: pickupTime || null,
        special_instructions: instructions || null,
        claimed_offer_id: offer?.id || null,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id,
          quantity: c.quantity,
        })),
      };
      const { data } = await api.post('/api/orders', body);
      navigate(`/orders/${data.order.id}`, { replace: true });
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setOrdering(false);
    }
  }

  const crumbs = [
    { label: 'Home', to: '/' },
    { label: venue?.name || 'Venue', to: `/venues/${slug}` },
    { label: 'Order Takeaway' },
  ];

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  if (err && !venue) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center text-red-800">{err}</div>
        <button type="button" onClick={() => navigate(-1)} className="flex items-center gap-1 text-sm font-medium text-brand hover:underline">
          <ChevronLeft className="h-4 w-4" /> Go back
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Order Takeaway</h1>
        <p className="mt-1 text-stone-600">
          {venue.name} — Browse the menu, add items, and pick up at the venue.
        </p>
        {offer && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent/10 px-4 py-1.5 text-sm font-semibold text-accent">
            <ShoppingBag className="h-4 w-4" />
            Deal applied: {offer.discount_type === 'percent' ? `${Number(offer.discount_value)}% off` : `$${Number(offer.discount_value)} off`}
          </div>
        )}
      </header>

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Menu */}
        <div className="space-y-8 lg:col-span-2">
          {menu.length === 0 ? (
            <p className="text-stone-500">No menu items available for takeaway.</p>
          ) : (
            menu.map((cat) => (
              <section key={cat.id}>
                <h2 className="text-lg font-bold text-stone-900">{cat.name}</h2>
                <ul className="mt-3 space-y-2">
                  {(cat.items || []).map((item) => {
                    const inCart = cart.find((c) => c.menu_item_id === item.id);
                    return (
                      <li
                        key={item.id}
                        className="flex items-start gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-card"
                      >
                        {item.image_url && (
                          <img src={item.image_url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-medium text-stone-900">{item.name}</h3>
                              {item.description && (
                                <p className="mt-0.5 text-sm text-stone-500">{item.description}</p>
                              )}
                            </div>
                            <span className="shrink-0 font-semibold text-stone-700">{formatPrice(item.price_cents)}</span>
                          </div>
                          {item.dietary_tags?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {item.dietary_tags.map((t) => (
                                <span key={t} className="rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">{t}</span>
                              ))}
                            </div>
                          )}
                          <div className="mt-3 flex items-center gap-2">
                            {inCart ? (
                              <div className="flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50">
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.id, -1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200"
                                >
                                  <Minus className="h-4 w-4" />
                                </button>
                                <span className="w-6 text-center text-sm font-semibold text-stone-900">{inCart.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.id, 1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-stone-600 hover:bg-stone-200"
                                >
                                  <Plus className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => addToCart(item)}
                                className="flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-dark"
                              >
                                <Plus className="h-3.5 w-3.5" /> Add
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>

        {/* Cart sidebar (desktop) / bottom sheet trigger (mobile) */}
        <div className="hidden lg:block">
          <div className="sticky top-24 rounded-3xl border border-stone-200 bg-white p-6 shadow-card">
            <h2 className="text-lg font-bold text-stone-900">Your Order</h2>
            {cart.length === 0 ? (
              <p className="mt-4 text-sm text-stone-500">Add items from the menu to get started.</p>
            ) : (
              <>
                <ul className="mt-4 divide-y divide-stone-100">
                  {cart.map((c) => (
                    <li key={c.menu_item_id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-stone-900">{c.quantity}x {c.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-stone-700">{formatPrice(c.price_cents * c.quantity)}</span>
                        <button type="button" onClick={() => removeItem(c.menu_item_id)} className="text-stone-400 hover:text-red-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 space-y-2 border-t border-stone-100 pt-4 text-sm">
                  <div className="flex justify-between text-stone-600">
                    <span>Subtotal</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between font-medium text-green-700">
                      <span>Discount</span>
                      <span>-{formatPrice(discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-stone-900">
                    <span>Total</span>
                    <span>{formatPrice(total)}</span>
                  </div>
                </div>

                {/* Pickup time */}
                <div className="mt-4">
                  <label className="mb-1.5 block text-sm font-medium text-stone-700">
                    <Clock className="mr-1 inline h-4 w-4" />
                    Pickup time
                  </label>
                  <select
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  >
                    <option value="">As soon as possible</option>
                    {pickupOptions.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                {/* Special instructions */}
                <div className="mt-3">
                  <label className="mb-1.5 block text-sm font-medium text-stone-700">Special instructions</label>
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                    placeholder="Allergies, requests..."
                  />
                </div>

                {/* Payment method */}
                <div className="mt-3">
                  <label className="mb-1.5 block text-sm font-medium text-stone-700">Pay with</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPayMethod('wallet')}
                      className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-medium transition ${
                        payMethod === 'wallet' ? 'border-brand bg-brand/5 text-brand' : 'border-stone-200 text-stone-600'
                      }`}
                    >
                      Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMethod('stripe')}
                      className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-medium transition ${
                        payMethod === 'stripe' ? 'border-brand bg-brand/5 text-brand' : 'border-stone-200 text-stone-600'
                      }`}
                    >
                      Card
                    </button>
                  </div>
                </div>

                {err && (
                  <p className="mt-3 text-sm text-red-600">{err}</p>
                )}

                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={ordering || cart.length === 0}
                  className="mt-4 w-full min-h-[48px] rounded-full bg-accent py-3 text-sm font-semibold text-white shadow transition hover:bg-accent-dark disabled:opacity-60"
                >
                  {ordering ? 'Placing order...' : `Place Order ${formatPrice(total)}`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile floating cart bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-16 left-0 right-0 z-30 px-4 sm:bottom-4 lg:hidden">
          <button
            type="button"
            onClick={() => setShowCart(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-accent px-5 py-4 text-white shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-sm font-bold">
                {cartCount}
              </span>
              <span className="font-semibold">View order</span>
            </div>
            <span className="font-bold">{formatPrice(total)}</span>
          </button>
        </div>
      )}

      {/* Mobile cart sheet */}
      {showCart && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 lg:hidden" onClick={() => setShowCart(false)}>
          <div
            className="max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-stone-900">Your Order</h2>
              <button type="button" onClick={() => setShowCart(false)} className="rounded-full p-2 hover:bg-stone-100">
                <X className="h-5 w-5 text-stone-500" />
              </button>
            </div>
            <ul className="divide-y divide-stone-100">
              {cart.map((c) => (
                <li key={c.menu_item_id} className="flex items-center justify-between gap-2 py-3 text-sm">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex items-center gap-1 rounded-full border border-stone-200">
                      <button type="button" onClick={() => updateQty(c.menu_item_id, -1)} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-stone-100">
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-semibold">{c.quantity}</span>
                      <button type="button" onClick={() => updateQty(c.menu_item_id, 1)} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-stone-100">
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="font-medium text-stone-900 truncate">{c.name}</span>
                  </div>
                  <span className="font-medium text-stone-700">{formatPrice(c.price_cents * c.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-2 border-t border-stone-100 pt-4 text-sm">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span><span>{formatPrice(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between font-medium text-green-700">
                  <span>Discount</span><span>-{formatPrice(discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-stone-900">
                <span>Total</span><span>{formatPrice(total)}</span>
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Pickup time</label>
              <select
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm"
              >
                <option value="">As soon as possible</option>
                {pickupOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div className="mt-3">
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Pay with</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPayMethod('wallet')}
                  className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-medium ${payMethod === 'wallet' ? 'border-brand bg-brand/5 text-brand' : 'border-stone-200 text-stone-600'}`}
                >
                  Wallet
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod('stripe')}
                  className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-medium ${payMethod === 'stripe' ? 'border-brand bg-brand/5 text-brand' : 'border-stone-200 text-stone-600'}`}
                >
                  Card
                </button>
              </div>
            </div>

            {err && <p className="mt-3 text-sm text-red-600">{err}</p>}

            <button
              type="button"
              onClick={handleCheckout}
              disabled={ordering}
              className="mt-4 w-full min-h-[48px] rounded-full bg-accent py-3 text-sm font-semibold text-white shadow hover:bg-accent-dark disabled:opacity-60"
            >
              {ordering ? 'Placing order...' : `Place Order ${formatPrice(total)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
