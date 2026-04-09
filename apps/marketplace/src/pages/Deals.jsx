import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPin, AlertCircle, Ticket } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import SkeletonCard from '../components/SkeletonCard';
import CountdownTimer from '../components/CountdownTimer';
import CuisineFilterPills from '../components/CuisineFilterPills';

function formatDiscount(deal) {
  if (deal.discount_type === 'percent') return `${Number(deal.discount_value)}% off`;
  return `$${Number(deal.discount_value)} off`;
}

function formatTimeWindow(start, end) {
  if (start && end) return `${start}–${end}`;
  if (start) return `From ${start}`;
  if (end) return `Until ${end}`;
  return null;
}

function DealCard({ deal }) {
  const title = deal.venue_name || 'Venue';
  const img = deal.venue_image || deal.image_url;
  const remaining =
    deal.capacity_total != null && deal.capacity_used != null
      ? deal.capacity_total - deal.capacity_used
      : null;
  const timeWindow = formatTimeWindow(deal.daily_start_time, deal.daily_end_time);

  return (
    <Link
      to={`/venues/${deal.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-stone-200/80 transition hover:-translate-y-0.5 hover:shadow-card-hover"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-brand/20 to-stone-300/40">
        {img ? (
          <img
            src={img}
            alt=""
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand to-brand-dark text-4xl font-bold text-white/90">
            {title.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <span className="absolute bottom-3 left-3 rounded-full bg-accent px-3 py-1 text-sm font-bold text-white shadow">
          {formatDiscount(deal)}
        </span>
        {remaining !== null && remaining < 10 && remaining > 0 && (
          <span className="absolute right-3 top-3 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white shadow">
            {remaining} left
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div>
          <h3 className="font-semibold text-stone-900 group-hover:text-brand">{title}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-stone-500">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            {deal.city}
          </p>
        </div>
        <p className="text-sm text-stone-700">{deal.title}</p>
        {timeWindow && <p className="text-xs text-stone-500">{timeWindow}</p>}
        <div className="mt-auto flex items-center justify-between pt-1">
          <CountdownTimer endsAt={deal.ends_at} dailyEndTime={deal.daily_end_time} />
          <span className="text-xs font-medium text-brand group-hover:underline">View deal →</span>
        </div>
      </div>
    </Link>
  );
}

export default function Deals() {
  const [searchParams] = useSearchParams();
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [cuisine, setCuisine] = useState(() => searchParams.get('cuisine') || null);
  const [sortBy, setSortBy] = useState('discount_desc');
  const [discountType, setDiscountType] = useState('');

  useEffect(() => {
    setErr('');
    setLoading(true);
    api
      .get('/api/deals')
      .then((r) => setDeals(r.data?.deals || r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = deals
    .filter((d) => {
      if (cuisine) {
        const raw = d.cuisine_tags || d.cuisines_json || '[]';
        const cuisines = Array.isArray(raw) ? raw : (() => { try { return JSON.parse(raw); } catch { return []; } })();
        if (!cuisines.some((c) => c.toLowerCase() === cuisine.toLowerCase())) return false;
      }
      if (discountType && d.discount_type !== discountType) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'discount_asc') return a.discount_value - b.discount_value;
      if (sortBy === 'newest') return b.id - a.id;
      return b.discount_value - a.discount_value;
    });

  const crumbs = [{ label: 'Home', to: '/' }, { label: "Today's Deals" }];

  return (
    <div className="space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl">
          Today&apos;s Deals
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-stone-600">
          Exclusive dine-in discounts across our partner venues. Show the code at the door.
        </p>
      </header>

      <div className="space-y-4">
        <CuisineFilterPills selected={cuisine} onChange={setCuisine} />
        <div className="flex flex-wrap gap-3">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-full border border-stone-200 bg-white px-4 py-2 text-sm text-stone-700 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          >
            <option value="discount_desc">Biggest discount</option>
            <option value="discount_asc">Smallest discount</option>
            <option value="newest">Newest</option>
          </select>
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value)}
            className="rounded-full border border-stone-200 bg-white px-4 py-2 text-sm text-stone-700 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          >
            <option value="">All types</option>
            <option value="percent">% off</option>
            <option value="fixed">$ off</option>
          </select>
        </div>
      </div>

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {loading && (
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <li key={i}><SkeletonCard /></li>
          ))}
        </ul>
      )}

      {!loading && !err && filtered.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <Ticket className="mx-auto mb-4 h-12 w-12 text-stone-300" />
          <p className="text-lg font-medium text-stone-800">No deals match your filters</p>
          <p className="mt-2 text-stone-600">Try a different cuisine or check back soon.</p>
          <button
            type="button"
            onClick={() => { setCuisine(null); setDiscountType(''); }}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Clear filters
          </button>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((d) => (
            <li key={d.id}>
              <DealCard deal={d} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
