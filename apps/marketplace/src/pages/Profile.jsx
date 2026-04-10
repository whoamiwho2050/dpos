import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Ticket, Heart, Copy, Check, Star, Gift, ShoppingBag } from 'lucide-react';
import { api } from '../api';
import Breadcrumbs from '../components/Breadcrumbs';

export default function Profile() {
  const [consumer, setConsumer] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [referral, setReferral] = useState(null);
  const [loyalty, setLoyalty] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get('/api/me'),
      api.get('/api/referral'),
      api.get('/api/loyalty'),
    ])
      .then(([meRes, refRes, loyaltyRes]) => {
        setConsumer(meRes.data);
        setName(meRes.data.name || '');
        setPhone(meRes.data.phone || '');
        setReferral(refRes.data);
        setLoyalty(loyaltyRes.data);
      })
      .catch((e) => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  function copyCode() {
    if (!referral?.code) return;
    navigator.clipboard.writeText(referral.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    setSaving(true);
    try {
      const { data } = await api.put('/api/me', { name, phone });
      setConsumer(data);
      setMsg('Profile updated.');
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    } finally {
      setSaving(false);
    }
  }

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'My Account' }];

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-10">
      <Breadcrumbs items={crumbs} />

      <header>
        <h1 className="text-3xl font-bold tracking-tight text-stone-900">My Account</h1>
        {consumer && (
          <p className="mt-1 text-stone-500">{consumer.email}</p>
        )}
      </header>

      {/* Loyalty Points */}
      {loyalty && (
        <section className="rounded-3xl bg-gradient-to-br from-brand to-brand-dark p-6 text-white shadow-card">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
              <Star className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-white/80">Loyalty Points</p>
              <p className="text-3xl font-bold">{loyalty.points_balance || 0}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between rounded-xl bg-white/10 px-4 py-2.5 text-sm">
            <span className="text-white/80">Lifetime earned</span>
            <span className="font-semibold">{loyalty.lifetime_points || 0} pts</span>
          </div>
          {loyalty.transactions?.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-white/60">Recent activity</p>
              {loyalty.transactions.slice(0, 3).map((t, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-1.5 text-sm">
                  <span className="capitalize text-white/80">{t.source}</span>
                  <span className={`font-semibold ${t.type === 'earn' ? 'text-green-300' : 'text-red-300'}`}>
                    {t.type === 'earn' ? '+' : '-'}{t.points} pts
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-stone-200/60">
        <h2 className="mb-5 text-lg font-semibold text-stone-900">Edit profile</h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-stone-700" htmlFor="name">
              Full name
            </label>
            <input
              id="name"
              type="text"
              placeholder="Jane Smith"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-stone-900 outline-none ring-brand/20 transition focus:border-brand focus:ring-2 min-h-[48px]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-stone-700" htmlFor="phone">
              Phone number
            </label>
            <input
              id="phone"
              type="tel"
              placeholder="+61 400 000 000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-stone-900 outline-none ring-brand/20 transition focus:border-brand focus:ring-2 min-h-[48px]"
            />
          </div>
          {err && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{err}</p>}
          {msg && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">{msg}</p>}
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-full bg-brand py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </form>
      </section>

      {referral && referral.code && (
        <section className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-stone-200/60">
          <h2 className="mb-1 text-lg font-semibold text-stone-900">Refer a Friend</h2>
          <p className="mb-5 text-sm text-stone-500">
            Share your code. When a friend joins, you both earn{' '}
            <strong>{referral.reward_points_per_use || 100}</strong> loyalty points.
          </p>
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-brand bg-brand/5 px-5 py-4">
            <span className="flex-1 font-mono text-2xl font-bold tracking-widest text-brand">{referral.code}</span>
            <button
              type="button"
              onClick={copyCode}
              className="flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <a
            href={`${window.location.origin}/register?ref=${referral.code}`}
            className="mt-3 block text-center text-sm text-brand hover:underline"
          >
            Or share this link
          </a>
          {referral.uses_count > 0 && (
            <p className="mt-4 text-sm text-stone-600">
              <strong>{referral.uses_count}</strong> friend{referral.uses_count !== 1 ? 's' : ''} joined
            </p>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-4 text-lg font-semibold text-stone-900">Quick links</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Link
            to="/wallet"
            className="flex flex-col items-center gap-2 rounded-2xl bg-white p-5 text-center shadow-card ring-1 ring-stone-200/60 transition hover:-translate-y-0.5 hover:shadow-card-hover"
          >
            <Wallet className="h-7 w-7 text-brand" />
            <span className="text-sm font-medium text-stone-700">Wallet</span>
          </Link>
          <Link
            to="/my-deals"
            className="flex flex-col items-center gap-2 rounded-2xl bg-white p-5 text-center shadow-card ring-1 ring-stone-200/60 transition hover:-translate-y-0.5 hover:shadow-card-hover"
          >
            <Ticket className="h-7 w-7 text-brand" />
            <span className="text-sm font-medium text-stone-700">My Deals</span>
          </Link>
          <Link
            to="/orders"
            className="flex flex-col items-center gap-2 rounded-2xl bg-white p-5 text-center shadow-card ring-1 ring-stone-200/60 transition hover:-translate-y-0.5 hover:shadow-card-hover"
          >
            <ShoppingBag className="h-7 w-7 text-brand" />
            <span className="text-sm font-medium text-stone-700">Orders</span>
          </Link>
          <Link
            to="/favourites"
            className="flex flex-col items-center gap-2 rounded-2xl bg-white p-5 text-center shadow-card ring-1 ring-stone-200/60 transition hover:-translate-y-0.5 hover:shadow-card-hover"
          >
            <Heart className="h-7 w-7 text-brand" />
            <span className="text-sm font-medium text-stone-700">Saved</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
