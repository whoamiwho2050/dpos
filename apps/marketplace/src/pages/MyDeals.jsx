import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, AlertCircle } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';
import SkeletonCard from '../components/SkeletonCard';

function stateLabel(state, expiresAt) {
  if (state === 'confirmed') return { text: 'Confirmed', cls: 'bg-brand/10 text-brand' };
  if (new Date(expiresAt) < new Date()) return { text: 'Expired', cls: 'bg-red-100 text-red-700' };
  return { text: 'Pending', cls: 'bg-stone-100 text-stone-600' };
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDiscount(r) {
  if (r.discount_applied != null) return `$${Number(r.discount_applied).toFixed(2)}`;
  if (r.discount_type === 'percent') return `${Number(r.discount_value)}%`;
  return `$${Number(r.discount_value)}`;
}

function RedemptionRow({ r }) {
  const { text, cls } = stateLabel(r.state, r.expires_at);
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-stone-200 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/venues/${r.slug}`} className="font-semibold text-stone-900 hover:text-brand">
            {r.venue_name}
          </Link>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{text}</span>
        </div>
        <p className="mt-0.5 text-sm text-stone-600">{r.offer_title}</p>
        <p className="mt-1 text-xs text-stone-400">{formatDate(r.initiated_at)}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-lg font-bold text-accent">{formatDiscount(r)} off</p>
        {r.bill_subtotal && (
          <p className="text-xs text-stone-500">on ${Number(r.bill_subtotal).toFixed(2)} bill</p>
        )}
      </div>
    </li>
  );
}

export default function MyDeals() {
  const [redemptions, setRedemptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/api/marketplace/me/redemptions')
      .then((r) => setRedemptions(r.data || []))
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'My Account', to: '/profile' }, { label: 'My Deals' }];

  return (
    <div className="space-y-8">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">My Deals</h1>
        <p className="mt-1 text-stone-600">Your redemption history across all partner venues.</p>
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

      {!loading && !err && redemptions.length === 0 && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-8 py-16 text-center">
          <Ticket className="mx-auto mb-4 h-12 w-12 text-stone-300" />
          <p className="text-lg font-medium text-stone-800">No deals redeemed yet</p>
          <p className="mt-2 text-stone-600">Find a venue and redeem your first discount.</p>
          <Link
            to="/deals"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Browse deals
          </Link>
        </div>
      )}

      {!loading && redemptions.length > 0 && (
        <ul className="space-y-4">
          {redemptions.map((r) => <RedemptionRow key={r.id} r={r} />)}
        </ul>
      )}
    </div>
  );
}
