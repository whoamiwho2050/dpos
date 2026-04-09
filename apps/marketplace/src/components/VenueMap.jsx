import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { Link } from 'react-router-dom';
import '../utils/leafletIconFix';
import 'leaflet/dist/leaflet.css';

function FitBounds({ venues }) {
  const map = useMap();
  useEffect(() => {
    const pts = venues.filter((v) => v.lat && v.lng).map((v) => [parseFloat(v.lat), parseFloat(v.lng)]);
    if (pts.length > 0) {
      map.fitBounds(pts, { padding: [40, 40], maxZoom: 14 });
    }
  }, [venues, map]);
  return null;
}

export default function VenueMap({ venues }) {
  const withCoords = venues.filter((v) => v.lat && v.lng);

  if (withCoords.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white text-stone-500">
        No venue locations available yet.
      </div>
    );
  }

  const center = [parseFloat(withCoords[0].lat), parseFloat(withCoords[0].lng)];

  return (
    <div className="overflow-hidden rounded-3xl shadow-card ring-1 ring-stone-200/80" style={{ height: 480 }}>
      <MapContainer center={center} zoom={12} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds venues={withCoords} />
        {withCoords.map((v) => (
          <Marker key={v.id || v.slug} position={[parseFloat(v.lat), parseFloat(v.lng)]}>
            <Popup>
              <div className="min-w-[160px]">
                <p className="font-semibold text-stone-900">{v.name || v.venue_name}</p>
                {v.top_offer_label && (
                  <span className="mt-1 inline-block rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-white">
                    {v.top_offer_label} off
                  </span>
                )}
                <Link
                  to={`/venues/${v.slug}`}
                  className="mt-2 block text-sm font-medium text-brand hover:underline"
                >
                  View deals →
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
