import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, AlertCircle } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import SkeletonCard from '../components/SkeletonCard';
import VenueCard from '../components/VenueCard';

export default function Favourites() {
  const [favourites, setFavourites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/api/marketplace/me/favourites')
      .then((r) => setFavourites(r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  async function handleUnsave(slug) {
    try {
      await api.delete(`/api/marketplace/me/favourites/${slug}`);
      setFavourites((prev) => prev.filter((f) => f.slug !== slug));
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'My Account', to: '/profile' }, { label: 'Saved Venues' }];

  return (
    <div className="space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Saved Venues</h1>
        <p className="mt-1 text-stone-600">Your bookmarked restaurants with active deals.</p>
      </header>

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {loading && (
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <li key={i}><SkeletonCard /></li>)}
        </ul>
      )}

      {!loading && !err && favourites.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <Heart className="mx-auto mb-4 h-12 w-12 text-stone-300" />
          <p className="text-lg font-medium text-stone-800">No saved venues yet</p>
          <p className="mt-2 text-stone-600">Tap the heart on any venue to save it here.</p>
          <Link
            to="/venues"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Browse venues
          </Link>
        </div>
      )}

      {!loading && favourites.length > 0 && (
        <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {favourites.map((f) => (
            <li key={f.id} className="relative">
              <VenueCard venue={f} isFavourite onToggleFavourite={() => handleUnsave(f.slug)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
