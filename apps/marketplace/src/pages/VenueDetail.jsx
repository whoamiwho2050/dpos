import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Clock, MapPin, Phone, Mail, Star, ChevronRight, UtensilsCrossed } from 'lucide-react';
import { api, getMarketplaceToken } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import StarRating from '../components/StarRating';

function initials(name) {
  if (!name) return '?';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function formatDiscount(offer) {
  if (offer.discount_type === 'percent') return `${Number(offer.discount_value)}% off`;
  return `$${Number(offer.discount_value)} off`;
}

function formatOfferType(type) {
  if (type === 'dine_in') return 'Dine-in only';
  if (type === 'takeaway') return 'Takeaway only';
  return 'Dine-in & Takeaway';
}

export default function VenueDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [venue, setVenue] = useState(null);
  const [offers, setOffers] = useState([]);
  const [menu, setMenu] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [err, setErr] = useState('');
  const [reviewForm, setReviewForm] = useState({ rating: 0, comment: '' });
  const [reviewMsg, setReviewMsg] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('offers');
  const authed = !!getMarketplaceToken();

  useEffect(() => {
    setErr('');
    setVenue(null);
    api
      .get(`/api/venues/${slug}`)
      .then((r) => {
        const v = r.data;
        setVenue(v);
        setOffers(v.offers || []);
        return Promise.all([
          api.get(`/api/venues/${slug}/menu`),
          api.get(`/api/venues/${slug}/reviews`),
        ]);
      })
      .then(([menuRes, reviewsRes]) => {
        setMenu(menuRes.data?.categories || []);
        setReviews(reviewsRes.data?.reviews || []);
      })
      .catch((e) => setErr(e.response?.data?.error || e.message));
  }, [slug]);

  async function submitReview(e) {
    e.preventDefault();
    if (!reviewForm.rating) return setReviewMsg('Please select a star rating.');
    setReviewLoading(true);
    setReviewMsg('');
    try {
      await api.post('/api/reviews', {
        venue_id: venue.id,
        rating: reviewForm.rating,
        comment: reviewForm.comment,
      });
      setReviewMsg('Review submitted!');
      const rd = (await api.get(`/api/venues/${slug}/reviews`)).data;
      setReviews(rd.reviews || []);
      setReviewForm({ rating: 0, comment: '' });
    } catch (e2) {
      setReviewMsg(e2.response?.data?.error || e2.message);
    } finally {
      setReviewLoading(false);
    }
  }

  function handleClaimDeal(offerId) {
    if (!authed) {
      navigate('/login');
      return;
    }
    navigate(`/deals/${offerId}/claim`);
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

  const title = venue.name || 'Venue';
  const city = venue.city || '';
  const address = venue.address;
  const img = venue.image_url;
  const cuisines = venue.cuisine_tags || [];
  const hours = venue.opening_hours;
  const DAY_LABELS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

  const crumbItems = [
    { label: 'Home', to: '/' },
    { label: 'Venues', to: '/venues' },
    ...(city ? [{ label: city, to: `/venues?city=${encodeURIComponent(city)}` }] : []),
    { label: title },
  ];

  const tabs = [
    { key: 'offers', label: 'Offers', count: offers.length },
    { key: 'menu', label: 'Menu', count: menu.reduce((s, c) => s + (c.items?.length || 0), 0) },
    { key: 'reviews', label: 'Reviews', count: reviews.length },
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
            <MapPin className="h-5 w-5 shrink-0 text-stone-400" />
            {address && <span>{address}</span>}
            {address && city && <span className="text-stone-400">,</span>}
            {city && <span>{city}</span>}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {cuisines.length > 0 && cuisines.map((c) => (
            <span key={c} className="rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand">
              {c}
            </span>
          ))}
          {venue.avg_rating > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-700">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              {Number(venue.avg_rating).toFixed(1)} ({venue.review_count})
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm text-stone-500">
          {venue.phone && (
            <a href={`tel:${venue.phone}`} className="flex items-center gap-1 hover:text-brand">
              <Phone className="h-4 w-4" /> {venue.phone}
            </a>
          )}
          {venue.email && (
            <a href={`mailto:${venue.email}`} className="flex items-center gap-1 hover:text-brand">
              <Mail className="h-4 w-4" /> {venue.email}
            </a>
          )}
        </div>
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

      {/* Tabs */}
      <div className="mt-12 border-b border-stone-200">
        <nav className="flex gap-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`relative px-4 py-3 text-sm font-medium transition ${
                activeTab === t.key
                  ? 'text-brand after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-brand'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              {t.label}
              {t.count > 0 && (
                <span className="ml-1.5 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-600">
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Offers tab */}
      {activeTab === 'offers' && (
        <section className="mt-8">
          <p className="text-stone-600">Claim a deal and show your QR code at the venue.</p>
          <ul className="mt-6 space-y-4">
            {offers.map((o) => (
              <li
                key={o.id}
                className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-accent/10 px-3 py-1 text-sm font-bold text-accent">
                      {formatDiscount(o)}
                    </span>
                    <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600">
                      {formatOfferType(o.offer_type)}
                    </span>
                  </div>
                  <h3 className="mt-2 font-semibold text-stone-900">{o.title}</h3>
                  {o.description && <p className="mt-1 text-sm text-stone-600">{o.description}</p>}
                  {o.min_spend_cents > 0 && (
                    <p className="mt-1 text-xs text-stone-500">Min spend: ${(o.min_spend_cents / 100).toFixed(2)}</p>
                  )}
                </div>
                <div className="shrink-0 flex gap-2">
                  {(o.offer_type === 'takeaway' || o.offer_type === 'both') && (
                    <Link
                      to={`/venues/${slug}/takeaway?offer=${o.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-full border-2 border-brand px-5 py-2 text-sm font-semibold text-brand transition hover:bg-brand/5"
                    >
                      <UtensilsCrossed className="h-4 w-4" />
                      Order Takeaway
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => handleClaimDeal(o.id)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white shadow transition hover:bg-accent-dark"
                  >
                    Claim Deal
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {offers.length === 0 && <p className="mt-6 text-stone-500">No active offers right now.</p>}
        </section>
      )}

      {/* Menu tab */}
      {activeTab === 'menu' && (
        <section className="mt-8">
          {menu.length === 0 ? (
            <p className="text-stone-500">No menu available yet.</p>
          ) : (
            <div className="space-y-8">
              {menu.map((cat) => (
                <div key={cat.id}>
                  <h3 className="text-lg font-bold text-stone-900">{cat.name}</h3>
                  <ul className="mt-3 divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
                    {(cat.items || []).map((item) => (
                      <li key={item.id} className="flex items-start gap-4 px-4 py-3">
                        {item.image_url && (
                          <img src={item.image_url} alt="" className="h-14 w-14 rounded-xl object-cover" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-stone-900">{item.name}</span>
                            <span className="shrink-0 font-semibold text-stone-700">
                              ${(item.price_cents / 100).toFixed(2)}
                            </span>
                          </div>
                          {item.description && (
                            <p className="mt-0.5 text-sm text-stone-500">{item.description}</p>
                          )}
                          {item.dietary_tags?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {item.dietary_tags.map((t) => (
                                <span key={t} className="rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">{t}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Reviews tab */}
      {activeTab === 'reviews' && (
        <section className="mt-8">
          {reviews.length > 0 && (
            <ul className="space-y-4">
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

          {reviews.length === 0 && <p className="text-stone-500">No reviews yet. Be the first!</p>}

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
                {reviewLoading ? 'Submitting...' : 'Submit review'}
              </button>
            </form>
          )}
        </section>
      )}
    </article>
  );
}
