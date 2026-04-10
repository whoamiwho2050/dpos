import { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Play,
  Pause,
  Clock,
  Percent,
  DollarSign,
  Timer,
  X,
  Save,
  Rocket,
  Tag,
} from 'lucide-react';
import api from '../api';

const DISCOUNT_TYPES = [
  { value: 'percent', label: 'Percentage Off', icon: Percent },
  { value: 'fixed', label: 'Fixed Amount Off', icon: DollarSign },
  { value: 'time_based', label: 'Time-Based Dynamic', icon: Timer },
];

const OFFER_TYPES = [
  { value: 'dine_in', label: 'Dine-in Only' },
  { value: 'takeaway', label: 'Takeaway Only' },
  { value: 'both', label: 'Both' },
];

const STATUS_STYLES = {
  active: 'bg-green-50 text-green-700',
  paused: 'bg-yellow-50 text-yellow-700',
  draft: 'bg-gray-100 text-gray-600',
  expired: 'bg-red-50 text-red-600',
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/* ─── Offer Form Modal ─── */
function OfferModal({ offer, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: offer?.title || '',
    description: offer?.description || '',
    discount_type: offer?.discount_type || offer?.discountType || 'percent',
    discount_value: offer?.discount_value ?? offer?.discountValue ?? '',
    min_spend_cents: offer?.min_spend_cents ?? offer?.minSpendCents ?? '',
    offer_type: offer?.offer_type || offer?.offerType || 'both',
    valid_from: offer?.valid_from || offer?.validFrom || '',
    valid_until: offer?.valid_until || offer?.validUntil || '',
    max_redemptions: offer?.max_redemptions ?? offer?.maxRedemptions ?? '',
    status: offer?.status || 'draft',
  });
  const [timeslots, setTimeslots] = useState(offer?.timeslots || []);
  const [saving, setSaving] = useState(false);

  const update = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const addTimeslot = () => {
    setTimeslots([...timeslots, { day_of_week: 1, start_time: '17:00', end_time: '19:00', discount_value: 20, max_claims: 10 }]);
  };

  const updateTimeslot = (i, key, val) => {
    const ts = [...timeslots];
    ts[i] = { ...ts[i], [key]: val };
    setTimeslots(ts);
  };

  const removeTimeslot = (i) => setTimeslots(timeslots.filter((_, idx) => idx !== i));

  const handleSave = async (e, publishStatus) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...form,
      status: publishStatus || form.status || 'draft',
      discount_value: form.discount_type !== 'time_based' ? parseFloat(form.discount_value) : null,
      min_spend_cents: form.min_spend_cents ? parseInt(form.min_spend_cents, 10) : null,
      max_redemptions: form.max_redemptions ? parseInt(form.max_redemptions, 10) : null,
      timeslots: form.discount_type === 'time_based' ? timeslots : undefined,
    };
    try {
      if (offer?.id) {
        await api.put(`/api/vendor/offers/${offer.id}`, payload);
      } else {
        await api.post('/api/vendor/offers', payload);
      }
      onSaved();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save offer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{offer?.id ? 'Edit Offer' : 'Create New Offer'}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <form onSubmit={handleSave} className="space-y-5">
          <div>
            <label className="label">Title</label>
            <input className="input" value={form.title} onChange={update('title')} placeholder="e.g. 20% off lunch" required />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input min-h-[60px]" value={form.description} onChange={update('description')} />
          </div>

          {/* Discount Type Selector */}
          <div>
            <label className="label">Discount Type</label>
            <div className="grid grid-cols-3 gap-2">
              {DISCOUNT_TYPES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setForm({ ...form, discount_type: value })}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border-2 p-3 text-center text-sm transition ${
                    form.discount_type === value
                      ? 'border-brand bg-brand/5 text-brand'
                      : 'border-gray-200 text-gray-500 hover:border-gray-300'
                  }`}
                >
                  <Icon size={20} />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {form.discount_type !== 'time_based' && (
            <div>
              <label className="label">
                Discount Value ({form.discount_type === 'percent' ? '%' : 'cents'})
              </label>
              <input
                type="number"
                className="input"
                value={form.discount_value}
                onChange={update('discount_value')}
                placeholder={form.discount_type === 'percent' ? 'e.g. 20' : 'e.g. 1000 ($10)'}
                required
              />
            </div>
          )}

          {/* Time-based slots */}
          {form.discount_type === 'time_based' && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="label mb-0">Timeslots</label>
                <button type="button" onClick={addTimeslot} className="text-sm font-medium text-brand hover:text-brand-dark">
                  + Add Timeslot
                </button>
              </div>
              {timeslots.length === 0 ? (
                <p className="text-sm text-gray-400">Add at least one timeslot for time-based pricing</p>
              ) : (
                <div className="space-y-3">
                  {timeslots.map((ts, i) => (
                    <div key={i} className="flex flex-wrap items-end gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <div className="w-32">
                        <label className="text-xs text-gray-500">Day</label>
                        <select className="input py-1.5 text-sm" value={ts.day_of_week} onChange={(e) => updateTimeslot(i, 'day_of_week', parseInt(e.target.value))}>
                          {DAY_NAMES.map((d, idx) => <option key={idx} value={idx}>{d}</option>)}
                        </select>
                      </div>
                      <div className="w-24">
                        <label className="text-xs text-gray-500">Start</label>
                        <input type="time" className="input py-1.5 text-sm" value={ts.start_time} onChange={(e) => updateTimeslot(i, 'start_time', e.target.value)} />
                      </div>
                      <div className="w-24">
                        <label className="text-xs text-gray-500">End</label>
                        <input type="time" className="input py-1.5 text-sm" value={ts.end_time} onChange={(e) => updateTimeslot(i, 'end_time', e.target.value)} />
                      </div>
                      <div className="w-20">
                        <label className="text-xs text-gray-500">Discount %</label>
                        <input type="number" className="input py-1.5 text-sm" value={ts.discount_value} onChange={(e) => updateTimeslot(i, 'discount_value', parseInt(e.target.value))} />
                      </div>
                      <div className="w-20">
                        <label className="text-xs text-gray-500">Seats</label>
                        <input type="number" className="input py-1.5 text-sm" value={ts.max_claims} onChange={(e) => updateTimeslot(i, 'max_claims', parseInt(e.target.value))} />
                      </div>
                      <button type="button" onClick={() => removeTimeslot(i)} className="rounded p-1.5 text-gray-400 hover:bg-red-100 hover:text-red-600">
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Offer Type</label>
              <select className="input" value={form.offer_type} onChange={update('offer_type')}>
                {OFFER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Min Spend (cents, optional)</label>
              <input type="number" className="input" value={form.min_spend_cents} onChange={update('min_spend_cents')} placeholder="e.g. 4000 ($40)" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Valid From</label>
              <input type="datetime-local" className="input" value={form.valid_from ? form.valid_from.slice(0, 16) : ''} onChange={update('valid_from')} />
            </div>
            <div>
              <label className="label">Valid Until</label>
              <input type="datetime-local" className="input" value={form.valid_until ? form.valid_until.slice(0, 16) : ''} onChange={update('valid_until')} />
            </div>
          </div>

          <div>
            <label className="label">Max Redemptions (optional)</label>
            <input type="number" className="input" value={form.max_redemptions} onChange={update('max_redemptions')} placeholder="Leave blank for unlimited" />
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-secondary">
              <Save size={16} />
              {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button type="button" disabled={saving} className="btn-primary" onClick={(e) => handleSave(e, 'active')}>
              <Rocket size={16} />
              {saving ? 'Publishing...' : 'Save & Publish'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Main Offers Page ─── */
export default function Offers() {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/offers');
      setOffers(Array.isArray(data) ? data : data?.offers || []);
    } catch {
      // silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleOffer = async (offer) => {
    try {
      await api.put(`/api/vendor/offers/${offer.id}/toggle`);
      load();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to toggle offer');
    }
  };

  const filtered = filter === 'all' ? offers : offers.filter((o) => o.status === filter);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Offers</h1>
          <p className="mt-1 text-sm text-gray-500">Create and manage your marketplace deals</p>
        </div>
        <button onClick={() => setModal({})} className="btn-primary">
          <Plus size={16} /> Create Offer
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2">
        {['all', 'active', 'paused', 'draft', 'expired'].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`badge cursor-pointer border px-3 py-1.5 text-sm capitalize transition ${
              filter === f ? 'border-brand bg-brand/5 text-brand' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            {f}
            {f !== 'all' && (
              <span className="ml-1.5 text-xs opacity-60">
                {offers.filter((o) => o.status === f).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Offers list */}
      {filtered.length === 0 ? (
        <div className="card py-12 text-center">
          <Tag size={40} className="mx-auto mb-3 text-gray-300" />
          <p className="text-gray-500">No offers found. Create your first deal to attract customers.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((offer) => {
            const discountType = offer.discount_type || offer.discountType;
            const discountValue = offer.discount_value ?? offer.discountValue;
            const status = offer.status;
            return (
              <div key={offer.id} className="card flex flex-col justify-between">
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <span className={`badge ${STATUS_STYLES[status] || STATUS_STYLES.draft}`}>
                      {status}
                    </span>
                    <span className="text-xs text-gray-400 capitalize">
                      {offer.offer_type || offer.offerType || 'both'}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-gray-900">{offer.title}</h3>
                  {offer.description && (
                    <p className="mt-1 text-sm text-gray-500 line-clamp-2">{offer.description}</p>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    {discountType === 'percent' && (
                      <span className="badge bg-teal-50 text-teal-700">{discountValue}% off</span>
                    )}
                    {discountType === 'fixed' && (
                      <span className="badge bg-green-50 text-green-700">${(discountValue / 100).toFixed(0)} off</span>
                    )}
                    {discountType === 'time_based' && (
                      <span className="badge bg-purple-50 text-purple-700">
                        <Timer size={12} className="mr-1" />Time-based
                      </span>
                    )}
                    {(offer.redemption_count ?? offer.redemptionCount ?? 0) > 0 && (
                      <span className="text-xs text-gray-400">
                        {offer.redemption_count ?? offer.redemptionCount} redeemed
                      </span>
                    )}
                  </div>
                  {(offer.valid_from || offer.validFrom) && (
                    <div className="mt-2 flex items-center gap-1 text-xs text-gray-400">
                      <Clock size={12} />
                      {new Date(offer.valid_from || offer.validFrom).toLocaleDateString()}
                      {(offer.valid_until || offer.validUntil) &&
                        ` - ${new Date(offer.valid_until || offer.validUntil).toLocaleDateString()}`}
                    </div>
                  )}
                </div>
                <div className="mt-4 flex gap-2 border-t pt-3">
                  <button onClick={() => setModal(offer)} className="btn-secondary flex-1 py-1.5 text-xs">
                    <Pencil size={14} /> Edit
                  </button>
                  {(status === 'active' || status === 'paused') && (
                    <button
                      onClick={() => toggleOffer(offer)}
                      className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        status === 'active'
                          ? 'bg-yellow-50 text-yellow-700 hover:bg-yellow-100'
                          : 'bg-green-50 text-green-700 hover:bg-green-100'
                      }`}
                    >
                      {status === 'active' ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Activate</>}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modal !== null && (
        <OfferModal
          offer={modal.id ? modal : null}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </div>
  );
}
