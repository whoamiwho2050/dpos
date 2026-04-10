import { useEffect, useState, useRef } from 'react';
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Clock, X, MapPin, AlertCircle, CheckCircle } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';

function formatTimeLeft(ms) {
  if (ms <= 0) return 'Expired';
  const hours = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export default function QRScreen() {
  const { claimId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [claim, setClaim] = useState(location.state?.claim || null);
  const [timeLeft, setTimeLeft] = useState(null);
  const [loading, setLoading] = useState(!location.state?.claim);
  const [err, setErr] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const intervalRef = useRef(null);

  useEffect(() => {
    if (!claim) {
      setLoading(true);
      api
        .get('/api/my-deals')
        .then((r) => {
          const claims = r.data?.claims || r.data || [];
          const found = claims.find((c) => String(c.id) === String(claimId));
          if (!found) throw new Error('Claim not found');
          setClaim(found);
        })
        .catch((e) => setErr(e.response?.data?.error || e.message))
        .finally(() => setLoading(false));
    }
  }, [claimId, claim]);

  useEffect(() => {
    if (!claim?.expires_at) return;
    function tick() {
      const ms = new Date(claim.expires_at).getTime() - Date.now();
      setTimeLeft(Math.max(0, ms));
    }
    tick();
    intervalRef.current = setInterval(tick, 1000);
    return () => clearInterval(intervalRef.current);
  }, [claim?.expires_at]);

  async function handleCancel() {
    if (!window.confirm('Cancel this claim? The deal will become available for others.')) return;
    setCancelling(true);
    setErr('');
    try {
      await api.delete(`/api/my-deals/${claimId}/cancel`);
      navigate('/my-deals', { replace: true });
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setCancelling(false);
    }
  }

  const crumbs = [
    { label: 'Home', to: '/' },
    { label: 'My Deals', to: '/my-deals' },
    { label: 'QR Code' },
  ];

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  if (err && !claim) {
    return (
      <div className="mx-auto max-w-md space-y-6">
        <Breadcrumbs items={crumbs} />
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
        <Link to="/my-deals" className="text-sm font-medium text-brand hover:underline">
          Back to My Deals
        </Link>
      </div>
    );
  }

  const isExpired = claim.status === 'expired' || (timeLeft !== null && timeLeft <= 0);
  const isRedeemed = claim.status === 'redeemed';
  const isCancelled = claim.status === 'cancelled';
  const isActive = claim.status === 'claimed' && !isExpired;

  return (
    <div className="mx-auto max-w-md space-y-8">
      <Breadcrumbs items={crumbs} />

      <header className="text-center">
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">Your Deal</h1>
        <p className="mt-1 text-stone-600">Show this to staff when you arrive.</p>
      </header>

      {/* Status badges */}
      {isRedeemed && (
        <div className="flex items-center gap-2 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-green-800">
          <CheckCircle className="h-5 w-5 shrink-0" />
          <p className="font-medium">This deal has been redeemed!</p>
        </div>
      )}
      {isCancelled && (
        <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-center text-stone-600">
          This claim was cancelled.
        </div>
      )}
      {isExpired && !isRedeemed && !isCancelled && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-amber-800">
          This claim has expired.
        </div>
      )}

      {/* QR Code card */}
      <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-card">
        <div className="flex flex-col items-center gap-6">
          {/* QR Code */}
          <div className={`rounded-2xl border-2 border-dashed p-6 ${isActive ? 'border-brand bg-brand/5' : 'border-stone-200 bg-stone-50'}`}>
            <QRCodeSVG
              value={claim.qr_token || `claim:${claim.id}`}
              size={200}
              level="M"
              className={isActive ? '' : 'opacity-40'}
            />
          </div>

          {/* Short code */}
          <div className="text-center">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">Short code</p>
            <p className={`mt-1 font-mono text-4xl font-bold tracking-widest ${isActive ? 'text-brand' : 'text-stone-400'}`}>
              {claim.short_code || '------'}
            </p>
          </div>

          {/* Countdown */}
          {isActive && timeLeft !== null && (
            <div className="flex items-center gap-2 rounded-full bg-stone-100 px-4 py-2 text-sm">
              <Clock className="h-4 w-4 text-stone-500" />
              <span className="font-medium text-stone-700">Expires in {formatTimeLeft(timeLeft)}</span>
            </div>
          )}

          {/* Deal info */}
          <div className="w-full border-t border-stone-100 pt-4">
            <p className="font-semibold text-stone-900">{claim.offer_title || claim.title}</p>
            {claim.venue_name && (
              <p className="mt-1 flex items-center gap-1 text-sm text-stone-500">
                <MapPin className="h-3.5 w-3.5" />
                {claim.venue_name}
              </p>
            )}
            {(claim.discount_type || claim.discount_value) && (
              <p className="mt-1 text-sm font-semibold text-accent">
                {claim.discount_type === 'percent'
                  ? `${Number(claim.discount_value)}% off`
                  : `$${Number(claim.discount_value)} off`}
              </p>
            )}
          </div>
        </div>
      </div>

      {err && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{err}</p>
        </div>
      )}

      {/* Actions */}
      {isActive && (
        <button
          type="button"
          onClick={handleCancel}
          disabled={cancelling}
          className="flex w-full items-center justify-center gap-2 min-h-[48px] rounded-full border-2 border-red-200 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
        >
          <X className="h-4 w-4" />
          {cancelling ? 'Cancelling...' : 'Cancel Claim'}
        </button>
      )}

      <Link
        to="/my-deals"
        className="block text-center text-sm font-medium text-brand hover:underline"
      >
        Back to My Deals
      </Link>
    </div>
  );
}
