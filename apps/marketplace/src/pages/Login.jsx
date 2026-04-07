import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, setMarketplaceToken } from '../api';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const nav = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setErr('');
    try {
      const { data } = await api.post('/api/marketplace/auth/login', { email, password });
      setMarketplaceToken(data.token);
      nav('/venues');
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-card sm:p-10">
        <h1 className="text-center text-2xl font-bold text-stone-900">Welcome back</h1>
        <p className="mt-2 text-center text-sm text-stone-600">Log in to redeem offers and manage your wallet.</p>
        <form onSubmit={submit} className="mt-8 space-y-5">
          {err && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-stone-700">Email</label>
            <input
              className="w-full min-h-[48px] rounded-xl border border-stone-200 px-4 py-3 text-stone-900 outline-none ring-brand/20 transition focus:border-brand focus:ring-2"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-stone-700">Password</label>
            <input
              className="w-full min-h-[48px] rounded-xl border border-stone-200 px-4 py-3 text-stone-900 outline-none ring-brand/20 transition focus:border-brand focus:ring-2"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-full bg-accent py-3 text-base font-semibold text-white shadow transition hover:bg-accent-dark"
          >
            Log in
          </button>
        </form>
        <p className="mt-8 text-center text-sm text-stone-600">
          No account?{' '}
          <Link to="/register" className="font-semibold text-brand hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
