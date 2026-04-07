import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { X, Clock } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api, getMarketplaceToken } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import OfferCard from '../components/OfferCard';
import StarRating from '../components/StarRating';

function initials(name) {
  if (!name) return '?';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default function VenueDetail() {
  const { slug } = useParams();
  const [venue, setVenue] = useState(null);
  const [offers, setOffers] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [loadingOfferId, setLoadingOfferId] = useState(null);
  const [redemption, setRedemption] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [reviewStats, setReviewStats] = useState({ avg_rating: 0, review_count: 0 });
  const [reviewForm, setReviewForm] = useState({ rating: 0, comment: '' });
  const [reviewMsg, setReviewMsg] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const authed = !!getMarketplaceToken();

  useEffect(() => {
    setErr('');
    setVenue(null);
    api
      .get(`/api/marketplace/public/venues/${slug}`)
      .then((r) => {
        setVenue(r.data);
        return Promise.all([
          api.get(`/api/marketplace/public/venues/${slug}/offers`),
          api.get(`/api/marketplace/public/venues/${slug}/reviews`),
        ]);
      })
      .then(([offersRes, reviewsRes]) => {
        setOffers(offersRes.data || []);
        const rd = reviewsRes.data || {};
        setReviewStats({ avg_rating: rd.avg_rating || 0, review_count: rd.review_count || 0 });
        setReviews(rd.reviews || []);
      })
      .catch((e) => setErr(e.response?.data?.error || e.message));
  }, [slug]);

  async function submitReview(e) {
    e.preventDefault();
    if (!reviewForm.rating) return setReviewMsg('Please select a star rating.');
    setReviewLoading(true);
    setReviewMsg('');
    try {
      await api.post(`/api/marketplace/me/reviews/${slug}`, reviewForm);
      setReviewMsg('Review submitted!');
      const rd = (await api.get(`/api/marketplace/public/venues/${slug}/reviews`)).data;
      setReviewStats({ avg_rating: rd.avg_rating || 0, review_count: rd.review_count || 0 });
      setReviews(rd.reviews || []);
      setReviewForm({ rating: 0, comment: '' });
    } catch (e2) {
      setReviewMsg(e2.response?.data?.error || e2.message);
    } finally {
      setReviewLoading(false);
    }
  }

  async function activateOffer(offerId) {
    setMsg('');
    setErr('');
    setLoadingOfferId(offerId);
    try {
      const { data } = await api.post('/api/marketplace/me/redemptions/initiate', { offer_id: offerId });
      setRedemption({
        short_code: data.short_code,
        token: data.token,
        qr_payload: data.qr_payload || data.token,
        expires_at: data.expires_at,
      });
    } catch (e) {
      if (e.response?.status === 401) {
        setErr('Log in to redeem an offer.');
      } else {
        setErr(e.response?.data?.error || e.message);
      }
    } finally {
      setLoadingOfferId(null);
    }
  }

  if (err && !venue) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center text-red-800">
        {err}
      </div>
    );
  }
  if (!venue) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-stone-500">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  const title = venue.venue_name || 'Venue';
  const city = venue.city || '';
  const address = venue.address;
  const img = venue.image_url;
  const cuisines = (() => { try { return JSON.parse(venue.cuisines_json || '[]'); } catch { return []; } })();
  const hours = (() => { try { return JSON.parse(venue.hours_json || 'null'); } catch { return null; } })();
  const DAY_LABELS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

  const crumbItems = [
    { label: 'Home', to: '/' },
    { label: 'Venues', to: '/venues' },
    ...(city ? [{ label: city, to: `/venues?city=${encodeURIComponent(city)}` }] : []),
    { label: title },
  ];

  return (
    <article>
      <Breadcrumbs items={crumbItems} />

      <div className="overflow-hidden rounded-3xl bg-stone-200 shadow-card">
        <div className="relative aspect-[21/9] min-h-[200px] w-full sm:aspect-[3/1]">
          {img ? (
            <img src={img} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand to-brand-dark text-6xl font-bold text-white/90 sm:text-8xl">
              {initials(title)}
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
        </div>
      </div>

      <header className="mt-8">
        <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">{title}</h1>
        {(address || city) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-lg text-stone-600">
            {address && <span>{address}</span>}
            {address && city && <span className="text-stone-400">·</span>}
            {city && <span>{city}</span>}
          </p>
        )}
        {cuisines.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {cuisines.map((c) => (
              <span key={c} className="rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand">
                {c}
              </span>
            ))}
          </div>
        )}
      </header>

      {hours && (
        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-lg font-bold text-stone-900">
            <Clock className="h-5 w-5 text-brand" />
            Opening hours
          </h2>
          <dl className="mt-3 divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
            {Object.entries(DAY_LABELS).map(([key, label]) =>
              hours[key] ? (
                <div key={key} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <dt className="font-medium text-stone-700">{label}</dt>
                  <dd className="text-stone-600">{hours[key]}</dd>
                </div>
              ) : null
            )}
          </dl>
        </section>
      )}

      {venue.description && (
        <section className="mt-10">
          <h2 className="text-xl font-bold text-stone-900">Overview</h2>
          <p className="mt-3 max-w-3xl whitespace-pre-line text-stone-700 leading-relaxed">{venue.description}</p>
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-xl font-bold text-stone-900">Today&apos;s offers</h2>
        <p className="mt-1 text-stone-600">Tap Redeem when you&apos;re ready—then show staff your code at the venue.</p>
        {err && !redemption && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">{err}</p>
        )}
        <ul className="mt-8 space-y-4">
          {offers.map((o) => (
            <li key={o.id}>
              <OfferCard
                offer={o}
                onRedeem={activateOffer}
                loading={loadingOfferId === o.id}
                countdownEndsAt={o.ends_at}
                countdownDailyEnd={o.daily_end_time}
              />
            </li>
          ))}
        </ul>
        {offers.length === 0 && <p className="mt-6 text-stone-500">No active offers right now.</p>}
      </section>

      {/* Reviews */}
      <section className="mt-14">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold text-stone-900">Reviews</h2>
          {reviewStats.review_count > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-700">
              ★ {Number(reviewStats.avg_rating).toFixed(1)} · {reviewStats.review_count} review{reviewStats.review_count !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        {reviews.length > 0 && (
          <ul className="mt-6 space-y-4">
            {reviews.map((rv) => (
              <li key={rv.id} className="rounded-2xl border border-stone-200 bg-white px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-stone-800">{rv.consumer_name || 'Guest'}</span>
                  <StarRating value={rv.rating} size="sm" />
                </div>
                {rv.comment && <p className="mt-2 text-sm text-stone-600">{rv.comment}</p>}
                <p className="mt-2 text-xs text-stone-400">{new Date(rv.created_at).toLocaleDateString()}</p>
              </li>
            ))}
          </ul>
        )}

        {reviews.length === 0 && <p className="mt-4 text-stone-500">No reviews yet. Be the first!</p>}

        {authed && (
          <form onSubmit={submitReview} className="mt-8 rounded-2xl border border-stone-200 bg-white p-6">
            <h3 className="font-semibold text-stone-900">Leave a review</h3>
            <p className="mt-1 text-sm text-stone-500">Only available after a confirmed visit.</p>
            <div className="mt-4">
              <StarRating value={reviewForm.rating} onChange={(v) => setReviewForm((f) => ({ ...f, rating: v }))} />
            </div>
            <textarea
              className="mt-4 w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              rows={3}
              placeholder="Share your experience (optional)"
              value={reviewForm.comment}
              onChange={(e) => setReviewForm((f) => ({ ...f, comment: e.target.value }))}
            />
            {reviewMsg && (
              <p className={`mt-2 text-sm ${reviewMsg.includes('submitted') ? 'text-green-700' : 'text-red-700'}`}>
                {reviewMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={reviewLoading}
              className="mt-4 min-h-[44px] rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
            >
              {reviewLoading ? 'Submitting…' : 'Submit review'}
            </button>
          </form>
        )}
      </section>

      {redemption && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="redeem-title"
        >
          <div className="relative w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
            <button
              type="button"
              className="absolute right-4 top-4 rounded-full p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              onClick={() => {
                setRedemption(null);
                setMsg('');
              }}
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
            <h2 id="redeem-title" className="text-xl font-bold text-stone-900">
              You&apos;re ready to save
            </h2>
            <p className="mt-2 text-stone-600">Show this code to your server when you arrive.</p>
            <div className="mt-8 flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-brand bg-brand/5 py-8 text-center">
              {redemption.qr_payload && (
                <QRCodeSVG value={redemption.qr_payload} size={180} level="M" />
              )}
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-stone-500">Or enter code manually</p>
                <p className="mt-1 font-mono text-4xl font-bold tracking-widest text-brand">{redemption.short_code}</p>
              </div>
            </div>
            {redemption.expires_at && (
              <p className="mt-4 text-center text-sm text-stone-500">
                Valid until {new Date(redemption.expires_at).toLocaleString()}
              </p>
            )}
            <button
              type="button"
              className="mt-8 w-full min-h-[48px] rounded-full bg-stone-900 py-3 font-semibold text-white hover:bg-stone-800"
              onClick={() => setRedemption(null)}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
