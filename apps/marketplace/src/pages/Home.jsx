import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Wallet, Ticket } from 'lucide-react';
import StatStrip from '../components/StatStrip';
import SkeletonCard from '../components/SkeletonCard';
import { api } from '../api';

const steps = [
  { icon: MapPin, title: 'Explore', body: 'Browse partner restaurants and bars near you with live dine-in offers.' },
  { icon: Ticket, title: 'Redeem', body: 'Activate an offer in-app and show your code to staff when you arrive.' },
  { icon: Wallet, title: 'Pay with wallet', body: 'Top up your TKawa wallet and save when staff confirms your visit.' },
];

const CUISINE_TILES = [
  { label: 'Pizza', emoji: '🍕' },
  { label: 'Japanese', emoji: '🍣' },
  { label: 'Burgers', emoji: '🍔' },
  { label: 'Cafe', emoji: '☕' },
  { label: 'Thai', emoji: '🍜' },
  { label: 'Mexican', emoji: '🌮' },
];

const TILE_COLORS = [
  'from-red-400 to-orange-400',
  'from-pink-400 to-rose-500',
  'from-amber-400 to-yellow-400',
  'from-teal-500 to-emerald-500',
  'from-orange-400 to-red-400',
  'from-green-400 to-teal-400',
];

function formatDiscount(deal) {
  if (deal.discount_type === 'percent') return `${Number(deal.discount_value)}% off`;
  return `$${Number(deal.discount_value)} off`;
}

function HomeDealCard({ deal }) {
  const title = deal.venue_name || 'Venue';
  const img = deal.venue_image || deal.image_url;
  return (
    <Link
      to={`/venues/${deal.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-stone-200/80 transition hover:-translate-y-0.5 hover:shadow-card-hover"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-brand/20 to-stone-200">
        {img ? (
          <img src={img} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand to-brand-dark text-3xl font-bold text-white/90">
            {title.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <span className="absolute bottom-3 left-3 rounded-full bg-accent px-3 py-1 text-sm font-bold text-white shadow">
          {formatDiscount(deal)}
        </span>
      </div>
      <div className="flex flex-col gap-1 p-4">
        <h3 className="font-semibold text-stone-900 group-hover:text-brand">{title}</h3>
        <p className="flex items-center gap-1 text-xs text-stone-500">
          <MapPin className="h-3 w-3 shrink-0" />
          {deal.city}
        </p>
        <p className="mt-1 text-sm text-stone-700">{deal.title}</p>
      </div>
    </Link>
  );
}

export default function Home() {
  const [featuredDeals, setFeaturedDeals] = useState([]);
  const [dealsLoading, setDealsLoading] = useState(true);

  useEffect(() => {
    api
      .get('/api/deals')
      .then((r) => {
        const deals = r.data?.deals || r.data || [];
        setFeaturedDeals(deals.slice(0, 4));
      })
      .catch(() => {})
      .finally(() => setDealsLoading(false));
  }, []);

  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-brand via-brand-dark to-stone-900 px-6 py-16 text-center text-white sm:px-12 sm:py-24">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-accent/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <p className="relative text-sm font-semibold uppercase tracking-widest text-teal-200">Deals near you</p>
        <h1 className="relative mt-4 text-4xl font-bold tracking-tight sm:text-5xl lg:text-[2.75rem] lg:leading-[1.1]">
          Eat out without forking out
        </h1>
        <p className="relative mx-auto mt-6 max-w-2xl text-lg text-teal-100 sm:text-xl">
          Save on the total bill at great venues—browse offers, redeem in seconds, and use your wallet at the counter.
        </p>
        <div className="relative mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/deals"
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-white px-8 py-3 text-base font-semibold text-brand shadow-lg transition hover:bg-stone-100"
          >
            Browse today&apos;s deals
          </Link>
          <Link
            to="/register"
            className="inline-flex min-h-[48px] items-center justify-center rounded-full border-2 border-white/40 bg-transparent px-8 py-3 text-base font-semibold text-white transition hover:bg-white/10"
          >
            Create free account
          </Link>
        </div>
      </section>

      <StatStrip />

      {/* Cuisine category grid */}
      <section>
        <h2 className="text-2xl font-bold text-stone-900 sm:text-3xl">Browse by cuisine</h2>
        <p className="mt-2 text-stone-600">Jump straight to what you&apos;re craving.</p>
        <ul className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-6">
          {CUISINE_TILES.map((t, i) => (
            <li key={t.label}>
              <Link
                to={`/deals?cuisine=${encodeURIComponent(t.label)}`}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br ${TILE_COLORS[i]} p-5 text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover`}
              >
                <span className="text-3xl">{t.emoji}</span>
                <span className="text-sm font-semibold">{t.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Today's top deals */}
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-stone-900 sm:text-3xl">Today&apos;s top deals</h2>
          <Link to="/deals" className="text-sm font-semibold text-brand hover:underline">
            View all →
          </Link>
        </div>
        <p className="mt-2 text-stone-600">The biggest discounts right now across all partner venues.</p>

        {dealsLoading ? (
          <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <li key={i}><SkeletonCard /></li>)}
          </ul>
        ) : featuredDeals.length > 0 ? (
          <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {featuredDeals.map((d) => (
              <li key={d.id}><HomeDealCard deal={d} /></li>
            ))}
          </ul>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-stone-200 bg-white px-6 py-10 text-center text-stone-500">
            No deals active right now. Check back soon!
          </div>
        )}
      </section>

      {/* How it works */}
      <section>
        <h2 className="text-center text-2xl font-bold text-stone-900 sm:text-3xl">How it works</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-stone-600">
          Three simple steps—same idea as leading dining apps, built for TKawa partner venues.
        </p>
        <ol className="mt-12 grid gap-8 sm:grid-cols-3">
          {steps.map((s, i) => (
            <li
              key={s.title}
              className="relative rounded-2xl border border-stone-200 bg-white p-6 shadow-card"
            >
              <span className="absolute -top-3 left-6 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-bold text-white">
                {i + 1}
              </span>
              <s.icon className="mt-4 h-10 w-10 text-brand" aria-hidden />
              <h3 className="mt-4 text-lg font-semibold text-stone-900">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
