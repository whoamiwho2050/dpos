import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, AlertCircle, QrCode, X as XIcon } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import SkeletonCard from '../components/SkeletonCard';

function stateLabel(status, expiresAt) {
  if (status === 'redeemed') return { text: 'Redeemed', cls: 'bg-green-100 text-green-700' };
  if (status === 'cancelled') return { text: 'Cancelled', cls: 'bg-stone-100 text-stone-600' };
  if (status === 'expired' || (expiresAt && new Date(expiresAt) < new Date())) return { text: 'Expired', cls: 'bg-red-100 text-red-700' };
  if (status === 'claimed') return { text: 'Active', cls: 'bg-brand/10 text-brand' };
  return { text: status || 'Unknown', cls: 'bg-stone-100 text-stone-600' };
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDiscount(claim) {
  if (claim.discount_type === 'percent') return `${Number(claim.discount_value)}% off`;
  if (claim.discount_value) return `$${Number(claim.discount_value)} off`;
  return '';
}

function ClaimRow({ claim, onCancel }) {
  const { text, cls } = stateLabel(claim.status, claim.expires_at);
  const isActive = claim.status === 'claimed' && (!claim.expires_at || new Date(claim.expires_at) > new Date());

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {claim.venue_name && (
            <Link to={`/venues/${claim.venue_slug}`} className="font-semibold text-stone-900 hover:text-brand">
              {claim.venue_name}
            </Link>
          )}
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{text}</span>
        </div>
        <p className="mt-0.5 text-sm text-stone-600">{claim.offer_title || claim.title}</p>
        <div className="mt-1 flex flex-wrap gap-3 text-xs text-stone-400">
          <span>{formatDate(claim.claimed_at)}</span>
          {claim.expires_at && (
            <span>Expires {formatDate(claim.expires_at)}</span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {formatDiscount(claim) && (
          <span className="text-lg font-bold text-accent">{formatDiscount(claim)}</span>
        )}
        {isActive && (
          <div className="flex gap-2">
            <Link
              to={`/my-deals/${claim.id}/qr`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
            >
              <QrCode className="h-4 w-4" />
              Show QR
            </Link>
            <button
              type="button"
              onClick={() => onCancel(claim.id)}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-stone-200 px-3 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-50"
              title="Cancel claim"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function MyDeals() {
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/api/my-deals')
      .then((r) => setClaims(r.data?.claims || r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  async function handleCancel(claimId) {
    if (!window.confirm('Cancel this claim?')) return;
    try {
      await api.delete(`/api/my-deals/${claimId}/cancel`);
      setClaims((prev) => prev.map((c) => c.id === claimId ? { ...c, status: 'cancelled' } : c));
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'My Account', to: '/profile' }, { label: 'My Deals' }];

  // Split into active and past
  const active = claims.filter((c) => c.status === 'claimed' && (!c.expires_at || new Date(c.expires_at) > new Date()));
  const past = claims.filter((c) => !active.includes(c));

  return (
    <div className="space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">My Deals</h1>
        <p className="mt-1 text-stone-600">Your claimed and redeemed deals across all venues.</p>
      </header>

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {loading && (
        <ul className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => <li key={i}><SkeletonCard /></li>)}
        </ul>
      )}

      {!loading && !err && claims.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <Ticket className="mx-auto mb-4 h-12 w-12 text-stone-300" />
          <p className="text-lg font-medium text-stone-800">No deals claimed yet</p>
          <p className="mt-2 text-stone-600">Find a venue and claim your first discount.</p>
          <Link
            to="/deals"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Browse deals
          </Link>
        </div>
      )}

      {!loading && active.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold text-stone-900">Active Claims</h2>
          <ul className="space-y-4">
            {active.map((c) => <ClaimRow key={c.id} claim={c} onCancel={handleCancel} />)}
          </ul>
        </section>
      )}

      {!loading && past.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold text-stone-900">Past Claims</h2>
          <ul className="space-y-4">
            {past.map((c) => <ClaimRow key={c.id} claim={c} onCancel={handleCancel} />)}
          </ul>
        </section>
      )}
    </div>
  );
}
