import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';

function initials(name) {
  if (!name) return '?';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default function VenueCard({ venue, isFavourite, onToggleFavourite }) {
  const slug = venue.slug;
  const title = venue.name || venue.venue_name || 'Venue';
  const city = venue.city || '';
  const img = venue.image_url;
  const badge = venue.top_offer_label;

  return (
    <Link
      to={`/venues/${slug}`}
      className="group block overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-stone-200/80 transition hover:-translate-y-0.5 hover:shadow-card-hover"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-brand/20 to-stone-300/40">
        {img ? (
          <img src={img} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand to-brand-dark text-4xl font-bold text-white/90">
            {initials(title)}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
        {badge ? (
          <span className="absolute bottom-3 left-3 rounded-full bg-accent px-3 py-1 text-sm font-bold text-white shadow">
            {badge.includes('off') ? badge : `${badge} off`}
          </span>
        ) : (
          <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-sm font-semibold text-stone-800 shadow">
            View offers
          </span>
        )}
        {onToggleFavourite && (
          <button
            type="button"
            aria-label={isFavourite ? 'Remove from saved' : 'Save venue'}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleFavourite(); }}
            className="absolute right-3 top-3 rounded-full bg-white/80 p-1.5 shadow transition hover:bg-white"
          >
            <Heart
              className={`h-5 w-5 transition ${isFavourite ? 'fill-red-500 text-red-500' : 'text-stone-400'}`}
            />
          </button>
        )}
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-semibold text-stone-900 group-hover:text-brand">{title}</h3>
          {venue.avg_rating > 0 && (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
              ★ {Number(venue.avg_rating).toFixed(1)}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-sm text-stone-500">{city}</p>
        {venue.description && (
          <p className="mt-2 line-clamp-2 text-sm text-stone-600">{venue.description}</p>
        )}
      </div>
    </Link>
  );
}
