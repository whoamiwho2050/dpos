import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, MapPin, AlertCircle, List, Map } from 'lucide-react';
import { api } from '../api';
import VenueCard from '../components/VenueCard';
import CuisineFilterPills from '../components/CuisineFilterPills';
import SkeletonCard from '../components/SkeletonCard';
const VenueMap = lazy(() => import('../components/VenueMap'));

export default function Venues() {
  const [searchParams] = useSearchParams();
  const [venues, setVenues] = useState([]);
  const [cityInput, setCityInput] = useState(() => searchParams.get('city') || '');
  const [cityQuery, setCityQuery] = useState(() => searchParams.get('city')?.trim() || '');
  const [cuisine, setCuisine] = useState(() => searchParams.get('cuisine') || null);
  const [sort, setSort] = useState('name');
  const [viewMode, setViewMode] = useState('list');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fromUrl = searchParams.get('city');
    if (fromUrl !== null) {
      setCityInput(fromUrl);
      setCityQuery(fromUrl.trim());
    }
  }, [searchParams]);

  useEffect(() => {
    const t = setTimeout(() => setCityQuery(cityInput.trim()), 300);
    return () => clearTimeout(t);
  }, [cityInput]);

  useEffect(() => {
    setErr('');
    setLoading(true);
    api
      .get('/api/venues', { params: cityQuery ? { city: cityQuery } : {} })
      .then((r) => setVenues(r.data?.venues || r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, [cityQuery]);

  const filtered = venues
    .filter((v) => {
      if (!cuisine) return true;
      const tags = v.cuisine_tags || [];
      // Handle both array and JSON string formats
      const arr = Array.isArray(tags) ? tags : (() => { try { return JSON.parse(tags); } catch { return []; } })();
      return arr.some((x) => x.toLowerCase() === cuisine.toLowerCase());
    })
    .sort((a, b) => {
      if (sort === 'discount') {
        const aVal = parseFloat(a.top_offer_label) || 0;
        const bVal = parseFloat(b.top_offer_label) || 0;
        return bVal - aVal;
      }
      return (a.name || a.venue_name || '').localeCompare(b.name || b.venue_name || '');
    });

  return (
    <div className="space-y-8">
      <header className="text-center sm:text-left">
        <h1 className="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl">
          Discover restaurant deals
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-stone-600 sm:mx-0">
          Save on the total bill at partner venues. Filter by cuisine, then tap a venue for today&apos;s offers.
        </p>
      </header>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            placeholder="Filter by city (e.g. Sydney)"
            className="w-full rounded-full border border-stone-200 bg-white py-3.5 pl-12 pr-4 text-stone-900 shadow-sm outline-none ring-brand/20 transition focus:border-brand focus:ring-2 min-h-[48px]"
            value={cityInput}
            onChange={(e) => setCityInput(e.target.value)}
            aria-label="Filter by city"
          />
        </div>
        <div className="flex items-center gap-3">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm text-stone-700 shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 min-h-[44px]"
          >
            <option value="name">Sort: A–Z</option>
            <option value="discount">Sort: Best deal</option>
          </select>
          <div className="flex overflow-hidden rounded-full border border-stone-200 bg-white shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex min-h-[44px] items-center gap-1.5 px-3 py-2 text-sm font-medium transition ${viewMode === 'list' ? 'bg-brand text-white' : 'text-stone-600 hover:bg-stone-50'}`}
              aria-label="List view"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`flex min-h-[44px] items-center gap-1.5 px-3 py-2 text-sm font-medium transition ${viewMode === 'map' ? 'bg-brand text-white' : 'text-stone-600 hover:bg-stone-50'}`}
              aria-label="Map view"
            >
              <Map className="h-4 w-4" />
            </button>
          </div>
          <p className="flex items-center gap-2 text-sm text-stone-500 whitespace-nowrap">
            <MapPin className="h-4 w-4 shrink-0" />
            {loading ? 'Loading…' : `${filtered.length} venue${filtered.length === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>

      <CuisineFilterPills selected={cuisine} onChange={setCuisine} />

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {loading && (
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <li key={i}><SkeletonCard /></li>)}
        </ul>
      )}

      {!loading && !err && filtered.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <p className="text-lg font-medium text-stone-800">No venues match your search</p>
          <p className="mt-2 text-stone-600">Try another city or cuisine, or check back soon.</p>
          <Link
            to="/"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Back to home
          </Link>
        </div>
      )}

      {!loading && filtered.length > 0 && viewMode === 'list' && (
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v) => (
            <li key={v.id}>
              <VenueCard venue={v} />
            </li>
          ))}
        </ul>
      )}

      {!loading && filtered.length > 0 && viewMode === 'map' && (
        <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-stone-200" />}>
          <VenueMap venues={filtered} />
        </Suspense>
      )}
    </div>
  );
}
