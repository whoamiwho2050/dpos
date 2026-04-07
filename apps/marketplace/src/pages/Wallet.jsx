import { useEffect, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { Wallet as WalletIcon } from 'lucide-react';
import { api } from '../api';

const pk = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripePromise = pk ? loadStripe(pk) : null;

function TopUpForm({ onDone }) {
  const stripe = useStripe();
  const elements = useElements();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setErr('');
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href },
      redirect: 'if_required',
    });
    setBusy(false);
    if (error) setErr(error.message);
    else onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PaymentElement />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="w-full min-h-[48px] rounded-full bg-brand py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
      >
        {busy ? 'Processing…' : 'Pay'}
      </button>
    </form>
  );
}

export default function Wallet() {
  const [balance, setBalance] = useState(null);
  const [tx, setTx] = useState([]);
  const [amount, setAmount] = useState('20');
  const [clientSecret, setClientSecret] = useState('');
  const [err, setErr] = useState('');

  function load() {
    api.get('/api/marketplace/me/wallet').then((r) => setBalance(r.data));
    api.get('/api/marketplace/me/wallet/transactions').then((r) => setTx(r.data || []));
  }

  useEffect(() => {
    load();
  }, []);

  async function startTopUp() {
    setErr('');
    setClientSecret('');
    const aud = Math.round(parseFloat(amount, 10) * 100);
    if (!Number.isFinite(aud) || aud < 100) {
      setErr('Enter at least 1.00 AUD');
      return;
    }
    try {
      const { data } = await api.post('/api/marketplace/me/wallet/top-up-intent', {
        amount_cents: aud,
        currency: 'aud',
      });
      setClientSecret(data.clientSecret);
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <div className="text-center sm:text-left">
        <div className="inline-flex items-center gap-2 rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand">
          <WalletIcon className="h-4 w-4" />
          Your balance
        </div>
        <h1 className="mt-4 text-3xl font-bold text-stone-900">Wallet</h1>
        {balance && (
          <p className="mt-3 text-4xl font-bold tracking-tight text-stone-900">
            {(balance.balance_cents / 100).toFixed(2)}{' '}
            <span className="text-xl font-semibold text-stone-500">{balance.currency}</span>
          </p>
        )}
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-card sm:p-8">
        <h2 className="text-lg font-bold text-stone-900">Top up</h2>
        {!pk && (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Set <code className="rounded bg-amber-100 px-1">VITE_STRIPE_PUBLISHABLE_KEY</code> and server{' '}
            <code className="rounded bg-amber-100 px-1">STRIPE_SECRET_KEY</code> to enable card top-ups.
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-end gap-4">
          <div className="min-w-[140px] flex-1">
            <label className="mb-1.5 block text-sm font-medium text-stone-700">Amount (AUD)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              className="w-full min-h-[48px] rounded-xl border border-stone-200 px-4 py-3 text-stone-900 outline-none ring-brand/20 focus:border-brand focus:ring-2"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={startTopUp}
            disabled={!stripePromise}
            className="min-h-[48px] rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white shadow transition hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continue to payment
          </button>
        </div>
        {err && <p className="mt-4 text-sm text-red-600">{err}</p>}
        {clientSecret && stripePromise && (
          <div className="mt-8 rounded-2xl border border-stone-100 bg-stone-50 p-6">
            <Elements stripe={stripePromise} options={{ clientSecret }}>
              <TopUpForm onDone={load} />
            </Elements>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-lg font-bold text-stone-900">Recent transactions</h2>
        <ul className="mt-4 divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
          {tx.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span className="font-medium capitalize text-stone-800">{t.type.replace(/_/g, ' ')}</span>
              <span className="text-stone-900">{(t.amount_cents / 100).toFixed(2)}</span>
              <span className="text-xs text-stone-400">{t.created_at}</span>
            </li>
          ))}
        </ul>
        {tx.length === 0 && <p className="mt-4 text-center text-stone-500">No transactions yet.</p>}
      </div>
    </div>
  );
}
