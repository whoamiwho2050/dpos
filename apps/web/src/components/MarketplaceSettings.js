import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL as API } from '../config';

export default function MarketplaceSettings() {
  const { token } = useAuth();
  const [offers, setOffers] = useState([]);
  const [form, setForm] = useState({
    city: '',
    address: '',
    slug: '',
    description: '',
    is_published: false,
  });
  const [offerForm, setOfferForm] = useState({
    title: 'Happy hour',
    discount_type: 'percent',
    discount_value: 20,
    status: 'draft',
  });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const authHeaders = { Authorization: `Bearer ${token}` };

  useEffect(() => {
    if (token) load();
  }, [token]);

  async function load() {
    setErr('');
    try {
      const [p, o] = await Promise.all([
        axios.get(`${API}/marketplace/tenant/profile`, { headers: authHeaders }),
        axios.get(`${API}/marketplace/tenant/offers`, { headers: authHeaders }),
      ]);
      setOffers(o.data || []);
      if (p.data) {
        setForm({
          city: p.data.city || '',
          address: p.data.address || '',
          slug: p.data.slug || '',
          description: p.data.description || '',
          is_published: !!p.data.is_published,
        });
      }
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const { data } = await axios.put(
        `${API}/marketplace/tenant/profile`,
        {
          city: form.city,
          address: form.address,
          slug: form.slug || undefined,
          description: form.description,
          is_published: form.is_published,
          cuisines_json: ['Restaurant'],
        },
        { headers: authHeaders }
      );
      setMsg('Profile saved.');
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  async function createOffer(e) {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      await axios.post(`${API}/marketplace/tenant/offers`, offerForm, { headers: authHeaders });
      setMsg('Offer created.');
      load();
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  async function setOfferStatus(id, status) {
    setErr('');
    try {
      await axios.put(`${API}/marketplace/tenant/offers/${id}`, { status }, { headers: authHeaders });
      load();
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  if (!token) return <p className="text-slate-600">Loading…</p>;

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-2xl font-semibold text-slate-800">Marketplace (EatClub-style)</h1>
      <p className="text-sm text-slate-600">
        Publish your venue for the consumer marketplace app and create offers. Customers redeem in-app; staff confirm on the{' '}
        <strong>Marketplace</strong> screen in Operations.
      </p>

      {err && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      {msg && <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}

      <form onSubmit={saveProfile} className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-medium">Venue profile</h2>
        <label className="block text-sm">
          City
          <input
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          Street address (shown on venue page)
          <input
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="e.g. 74 Victoria Street, Richmond"
          />
        </label>
        <label className="block text-sm">
          URL slug
          <input
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            placeholder="my-restaurant"
          />
        </label>
        <label className="block text-sm">
          Description
          <textarea
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.is_published}
            onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
          />
          Published on marketplace
        </label>
        <button type="submit" className="rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white">
          Save profile
        </button>
      </form>

      <form onSubmit={createOffer} className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-medium">New offer</h2>
        <label className="block text-sm">
          Title
          <input
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            value={offerForm.title}
            onChange={(e) => setOfferForm({ ...offerForm, title: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="text-sm">
            Type
            <select
              className="mt-1 block rounded border border-slate-300 px-3 py-2"
              value={offerForm.discount_type}
              onChange={(e) => setOfferForm({ ...offerForm, discount_type: e.target.value })}
            >
              <option value="percent">Percent off</option>
              <option value="fixed">Fixed amount off</option>
            </select>
          </label>
          <label className="text-sm">
            Value
            <input
              type="number"
              className="mt-1 block rounded border border-slate-300 px-3 py-2"
              value={offerForm.discount_value}
              onChange={(e) => setOfferForm({ ...offerForm, discount_value: parseFloat(e.target.value, 10) })}
            />
          </label>
          <label className="text-sm">
            Status
            <select
              className="mt-1 block rounded border border-slate-300 px-3 py-2"
              value={offerForm.status}
              onChange={(e) => setOfferForm({ ...offerForm, status: e.target.value })}
            >
              <option value="draft">draft</option>
              <option value="active">active</option>
              <option value="paused">paused</option>
            </select>
          </label>
        </div>
        <button type="submit" className="rounded bg-slate-800 px-4 py-2 text-sm font-medium text-white">
          Create offer
        </button>
      </form>

      <div>
        <h2 className="text-lg font-medium">Your offers</h2>
        <ul className="mt-2 space-y-2">
          {offers.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between rounded border border-slate-100 bg-white px-4 py-3">
              <div>
                <strong>{o.title}</strong> — {o.discount_type} {o.discount_value} —{' '}
                <span className="text-slate-500">{o.status}</span>
              </div>
              <div className="flex gap-2">
                {o.status !== 'active' && (
                  <button type="button" className="text-sm text-teal-700" onClick={() => setOfferStatus(o.id, 'active')}>
                    Activate
                  </button>
                )}
                {o.status === 'active' && (
                  <button type="button" className="text-sm text-slate-600" onClick={() => setOfferStatus(o.id, 'paused')}>
                    Pause
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
