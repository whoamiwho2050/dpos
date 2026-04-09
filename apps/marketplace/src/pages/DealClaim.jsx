import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Clock, MapPin, UtensilsCrossed, ShoppingBag, AlertCircle, ChevronLeft } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';

function formatDiscount(offer) {
  if (offer.discount_type === 'percent') return `${Number(offer.discount_value)}% off`;
  return `$${Number(offer.discount_value)} off`;
}

export default function DealClaim() {
  const { dealId } = useParams();
  const navigate = useNavigate();
  const [offer, setOffer] = useState(null);
  const [venue, setVenue] = useState(null);
  const [timeslots, setTimeslots] = useState([]);
  const [selectedTimeslot, setSelectedTimeslot] = useState(null);
  const [redeemType, setRedeemType] = useState('dine_in');
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    setLoading(true);
    setErr('');
    // Fetch deal details. The deals endpoint returns venue info too.
    api
      .get('/api/deals')
      .then((r) => {
        const deals = r.data?.deals || r.data || [];
        const deal = deals.find((d) => String(d.id) === String(dealId));
        if (!deal) throw new Error('Deal not found');
        setOffer(deal);
        setVenue({ name: deal.venue_name, slug: deal.venue_slug || deal.slug, image: deal.venue_image });
        // Set default redeem type based on offer type
        if (deal.offer_type === 'takeaway') setRedeemType('takeaway');
        else if (deal.offer_type === 'dine_in') setRedeemType('dine_in');
        // Try to fetch timeslots if it's time-based
        // The API may not have a dedicated timeslot endpoint yet, handle gracefully
      })
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, [dealId]);

  async function handleClaim() {
    setClaiming(true);
    setErr('');
    try {
      const body = {};
      if (selectedTimeslot) body.timeslot_id = selectedTimeslot;
      const { data } = await api.post(`/api/deals/${dealId}/claim`, body);
      const claim = data.claim;
      navigate(`/my-deals/${claim.id}/qr`, { state: { claim } });
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setClaiming(false);
    }
  }

  const crumbs = [
    { label: 'Home', to: '/' },
    { label: 'Deals', to: '/deals' },
    { label: 'Claim Deal' },
  ];

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  if (err && !offer) {
    return (
      <div className="mx-auto max-w-lg space-y-6">
        <Breadcrumbs items={crumbs} />
        <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center text-red-800">
          {err}
        </div>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-1 text-sm font-medium text-brand hover:underline"
        >
          <ChevronLeft className="h-4 w-4" /> Go back
        </button>
      </div>
    );
  }

  const canDineIn = offer.offer_type === 'dine_in' || offer.offer_type === 'both';
  const canTakeaway = offer.offer_type === 'takeaway' || offer.offer_type === 'both';

  return (
    <div className="mx-auto max-w-lg space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Claim Deal</h1>
        <p className="mt-1 text-stone-600">Confirm your options below, then claim your discount.</p>
      </header>

      {/* Deal summary */}
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-card">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded-full bg-accent px-3 py-1 text-sm font-bold text-white">
              {formatDiscount(offer)}
            </span>
            <h2 className="mt-2 text-lg font-semibold text-stone-900">{offer.title}</h2>
            {venue && (
              <p className="mt-1 flex items-center gap-1 text-sm text-stone-500">
                <MapPin className="h-3.5 w-3.5" />
                {venue.name}
              </p>
            )}
            {offer.description && (
              <p className="mt-2 text-sm text-stone-600">{offer.description}</p>
            )}
            {offer.min_spend_cents > 0 && (
              <p className="mt-1 text-xs text-stone-500">
                Minimum spend: ${(offer.min_spend_cents / 100).toFixed(2)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Dine-in / Takeaway toggle */}
      {canDineIn && canTakeaway && (
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-card">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-stone-500">How will you redeem?</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRedeemType('dine_in')}
              className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-5 text-center transition ${
                redeemType === 'dine_in'
                  ? 'border-brand bg-brand/5 text-brand'
                  : 'border-stone-200 text-stone-600 hover:border-stone-300'
              }`}
            >
              <UtensilsCrossed className="h-6 w-6" />
              <span className="text-sm font-semibold">Dine-in</span>
              <span className="text-xs text-stone-500">Show code at venue</span>
            </button>
            <button
              type="button"
              onClick={() => setRedeemType('takeaway')}
              className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-5 text-center transition ${
                redeemType === 'takeaway'
                  ? 'border-brand bg-brand/5 text-brand'
                  : 'border-stone-200 text-stone-600 hover:border-stone-300'
              }`}
            >
              <ShoppingBag className="h-6 w-6" />
              <span className="text-sm font-semibold">Takeaway</span>
              <span className="text-xs text-stone-500">Pre-order and pick up</span>
            </button>
          </div>
        </section>
      )}

      {/* Timeslot picker (if any available) */}
      {timeslots.length > 0 && (
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-card">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-stone-500">Select a timeslot</h3>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {timeslots.map((ts) => (
              <button
                key={ts.id}
                type="button"
                onClick={() => setSelectedTimeslot(ts.id)}
                className={`flex flex-col items-center rounded-xl border-2 px-3 py-3 text-center transition ${
                  selectedTimeslot === ts.id
                    ? 'border-brand bg-brand/5 text-brand'
                    : 'border-stone-200 text-stone-700 hover:border-stone-300'
                }`}
              >
                <Clock className="mb-1 h-4 w-4" />
                <span className="text-sm font-semibold">{ts.start_time} - {ts.end_time}</span>
                {ts.discount_value && (
                  <span className="text-xs text-accent font-medium">{ts.discount_value}% off</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {/* Claim button */}
      <button
        type="button"
        onClick={handleClaim}
        disabled={claiming}
        className="w-full min-h-[52px] rounded-full bg-accent py-3.5 text-base font-semibold text-white shadow-lg transition hover:bg-accent-dark disabled:opacity-60"
      >
        {claiming ? 'Claiming...' : 'Claim this deal'}
      </button>

      <p className="text-center text-xs text-stone-400">
        Your claim is valid for 4 hours. Show the QR code to staff when you arrive.
      </p>
    </div>
  );
}
