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
  Tag,
} from 'lucide-react';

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
function OfferModal({ offer, api, onClose, onSaved }) {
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
    setTimeslots([
      ...timeslots,
      { day_of_week: 1, start_time: '17:00', end_time: '19:00', discount_value: 20, max_claims: 10 },
    ]);
  };

  const updateTimeslot = (i, key, val) => {
    const ts = [...timeslots];
    ts[i] = { ...ts[i], [key]: val };
    setTimeslots(ts);
  };

  const removeTimeslot = (i) => setTimeslots(timeslots.filter((_, idx) => idx !== i));

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...form,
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

  const inputCls =
    'w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500';
  const labelCls = 'mb-1 block text-sm font-medium text-slate-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">
            {offer?.id ? 'Edit Offer' : 'Create New Offer'}
          </h3>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          {/* Title */}
          <div>
            <label className={labelCls}>Title</label>
            <input
              className={inputCls}
              value={form.title}
              onChange={update('title')}
              placeholder="e.g. 20% off lunch"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className={labelCls}>Description</label>
            <textarea
              className={`${inputCls} min-h-[60px] resize-y`}
              value={form.description}
              onChange={update('description')}
              placeholder="Optional description for customers"
            />
          </div>

          {/* Discount Type Selector */}
          <div>
            <label className={labelCls}>Discount Type</label>
            <div className="grid grid-cols-3 gap-2">
              {DISCOUNT_TYPES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setForm({ ...form, discount_type: value })}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border-2 p-3 text-center text-xs font-medium transition ${
                    form.discount_type === value
                      ? 'border-teal-500 bg-teal-50 text-teal-700'
                      : 'border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Icon size={18} />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Discount Value (percent or fixed) */}
          {form.discount_type !== 'time_based' && (
            <div>
              <label className={labelCls}>
                Discount Value ({form.discount_type === 'percent' ? '%' : 'cents'})
              </label>
              <input
                type="number"
                className={inputCls}
                value={form.discount_value}
                onChange={update('discount_value')}
                placeholder={form.discount_type === 'percent' ? 'e.g. 20' : 'e.g. 1000 ($10)'}
                required
              />
            </div>
          )}

          {/* Time-based Timeslot Builder */}
          {form.discount_type === 'time_based' && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className={`${labelCls} mb-0`}>Timeslots</label>
                <button
                  type="button"
                  onClick={addTimeslot}
                  className="text-sm font-medium text-teal-600 hover:text-teal-800"
                >
                  + Add Timeslot
                </button>
              </div>
              {timeslots.length === 0 ? (
                <p className="rounded-md border border-dashed border-slate-300 py-4 text-center text-sm text-slate-400">
                  Add at least one timeslot for time-based pricing
                </p>
              ) : (
                <div className="space-y-3">
                  {timeslots.map((ts, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="w-28">
                        <label className="mb-0.5 block text-xs text-slate-500">Day</label>
                        <select
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                          value={ts.day_of_week}
                          onChange={(e) => updateTimeslot(i, 'day_of_week', parseInt(e.target.value))}
                        >
                          {DAY_NAMES.map((d, idx) => (
                            <option key={idx} value={idx}>{d}</option>
                          ))}
                        </select>
                      </div>
                      <div className="w-24">
                        <label className="mb-0.5 block text-xs text-slate-500">Start</label>
                        <input
                          type="time"
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                          value={ts.start_time}
                          onChange={(e) => updateTimeslot(i, 'start_time', e.target.value)}
                        />
                      </div>
                      <div className="w-24">
                        <label className="mb-0.5 block text-xs text-slate-500">End</label>
                        <input
                          type="time"
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                          value={ts.end_time}
                          onChange={(e) => updateTimeslot(i, 'end_time', e.target.value)}
                        />
                      </div>
                      <div className="w-20">
                        <label className="mb-0.5 block text-xs text-slate-500">Discount %</label>
                        <input
                          type="number"
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                          value={ts.discount_value}
                          onChange={(e) => updateTimeslot(i, 'discount_value', parseInt(e.target.value))}
                        />
                      </div>
                      <div className="w-20">
                        <label className="mb-0.5 block text-xs text-slate-500">Seats</label>
                        <input
                          type="number"
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                          value={ts.max_claims}
                          onChange={(e) => updateTimeslot(i, 'max_claims', parseInt(e.target.value))}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeTimeslot(i)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-600"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Offer Type + Min Spend */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Offer Type</label>
              <select className={inputCls} value={form.offer_type} onChange={update('offer_type')}>
                {OFFER_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Min Spend (cents, optional)</label>
              <input
                type="number"
                className={inputCls}
                value={form.min_spend_cents}
                onChange={update('min_spend_cents')}
                placeholder="e.g. 4000 ($40)"
              />
            </div>
          </div>

          {/* Valid From / Until */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Valid From</label>
              <input
                type="datetime-local"
                className={inputCls}
                value={form.valid_from ? form.valid_from.slice(0, 16) : ''}
                onChange={update('valid_from')}
              />
            </div>
            <div>
              <label className={labelCls}>Valid Until</label>
              <input
                type="datetime-local"
                className={inputCls}
                value={form.valid_until ? form.valid_until.slice(0, 16) : ''}
                onChange={update('valid_until')}
              />
            </div>
          </div>

          {/* Max Redemptions */}
          <div>
            <label className={labelCls}>Max Redemptions (optional)</label>
            <input
              type="number"
              className={inputCls}
              value={form.max_redemptions}
              onChange={update('max_redemptions')}
              placeholder="Leave blank for unlimited"
            />
          </div>

          {/* Status */}
          <div>
            <label className={labelCls}>Status</label>
            <select className={inputCls} value={form.status} onChange={update('status')}>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
            </select>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60"
            >
              <Save size={15} />
              {saving ? 'Saving...' : 'Save Offer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Main OffersTab ─── */
export default function OffersTab({ api }) {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/offers');
      setOffers(Array.isArray(data) ? data : data?.offers || []);
    } catch {
      // silently ignore
    } finally {
      setLoading(false);
    }
  }, [api]);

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
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Offers</h2>
          <p className="mt-0.5 text-sm text-slate-500">Create and manage your marketplace deals</p>
        </div>
        <button
          onClick={() => setModal({})}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <Plus size={16} />
          Create Offer
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {['all', 'active', 'paused', 'draft', 'expired'].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1 text-sm font-medium capitalize transition ${
              filter === f
                ? 'border-teal-500 bg-teal-50 text-teal-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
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
        <div className="rounded-lg border border-dashed border-slate-300 bg-white py-14 text-center">
          <Tag size={40} className="mx-auto mb-3 text-slate-300" />
          <p className="text-slate-500">No offers found. Create your first deal to attract customers.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((offer) => {
            const discountType = offer.discount_type || offer.discountType;
            const discountValue = offer.discount_value ?? offer.discountValue;
            const status = offer.status;
            const offerType = offer.offer_type || offer.offerType || 'both';
            const redemptionCount = offer.redemption_count ?? offer.redemptionCount ?? 0;

            return (
              <div
                key={offer.id}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  {/* Status + offer type row */}
                  <div className="mb-3 flex items-center justify-between">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                        STATUS_STYLES[status] || STATUS_STYLES.draft
                      }`}
                    >
                      {status}
                    </span>
                    <span className="text-xs capitalize text-slate-400">{offerType}</span>
                  </div>

                  {/* Title + description */}
                  <h3 className="text-base font-semibold text-slate-900">{offer.title}</h3>
                  {offer.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-slate-500">{offer.description}</p>
                  )}

                  {/* Discount badge + redemption count */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {discountType === 'percent' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">
                        <Percent size={11} />
                        {discountValue}% off
                      </span>
                    )}
                    {discountType === 'fixed' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">
                        <DollarSign size={11} />
                        ${(discountValue / 100).toFixed(0)} off
                      </span>
                    )}
                    {discountType === 'time_based' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700">
                        <Timer size={11} />
                        Time-based
                      </span>
                    )}
                    {redemptionCount > 0 && (
                      <span className="text-xs text-slate-400">{redemptionCount} redeemed</span>
                    )}
                  </div>

                  {/* Date range */}
                  {(offer.valid_from || offer.validFrom) && (
                    <div className="mt-2 flex items-center gap-1 text-xs text-slate-400">
                      <Clock size={11} />
                      {new Date(offer.valid_from || offer.validFrom).toLocaleDateString()}
                      {(offer.valid_until || offer.validUntil) &&
                        ` – ${new Date(offer.valid_until || offer.validUntil).toLocaleDateString()}`}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                  <button
                    onClick={() => setModal(offer)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil size={13} />
                    Edit
                  </button>

                  {(status === 'active' || status === 'paused') && (
                    <button
                      onClick={() => toggleOffer(offer)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
                        status === 'active'
                          ? 'bg-yellow-50 text-yellow-700 hover:bg-yellow-100'
                          : 'bg-green-50 text-green-700 hover:bg-green-100'
                      }`}
                    >
                      {status === 'active' ? (
                        <><Pause size={13} /> Pause</>
                      ) : (
                        <><Play size={13} /> Activate</>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modal !== null && (
        <OfferModal
          offer={modal?.id ? modal : null}
          api={api}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </div>
  );
}
