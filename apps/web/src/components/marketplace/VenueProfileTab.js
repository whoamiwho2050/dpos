import { useState, useEffect } from 'react';
import { Save, Store, MapPin, Clock, Camera } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DEFAULT_HOURS = DAYS.reduce((acc, day) => {
  acc[day.toLowerCase()] = { open: '09:00', close: '21:00', closed: false };
  return acc;
}, {});

export default function VenueProfileTab({ api }) {
  const [form, setForm] = useState({
    name: '',
    description: '',
    cuisine_tags: '',
    address: '',
    city: '',
    state: '',
    postcode: '',
    phone: '',
    email: '',
    image_url: '',
    logo_url: '',
    is_published: false,
  });
  const [hours, setHours] = useState(DEFAULT_HOURS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/api/vendor/profile');
        const profile = data.venue || data;
        setForm({
          name: profile.name || '',
          description: profile.description || '',
          cuisine_tags: (profile.cuisine_tags || profile.cuisineTags || []).join(', '),
          address: profile.address || '',
          city: profile.city || '',
          state: profile.state || '',
          postcode: profile.postcode || '',
          phone: profile.phone || '',
          email: profile.email || '',
          image_url: profile.image_url || profile.imageUrl || '',
          logo_url: profile.logo_url || profile.logoUrl || '',
          is_published: profile.is_published ?? profile.isPublished ?? false,
        });
        if (profile.opening_hours || profile.openingHours) {
          setHours({ ...DEFAULT_HOURS, ...(profile.opening_hours || profile.openingHours) });
        }
      } catch {
        // silently fail — venue may not have a profile yet
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [api]);

  const update = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [key]: val }));
    setSaved(false);
    setError('');
  };

  const updateHours = (day, field, val) => {
    setHours((prev) => ({
      ...prev,
      [day.toLowerCase()]: { ...prev[day.toLowerCase()], [field]: val },
    }));
    setSaved(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await api.put('/api/vendor/profile', {
        ...form,
        cuisine_tags: form.cuisine_tags
          ? form.cuisine_tags.split(',').map((t) => t.trim()).filter(Boolean)
          : [],
        opening_hours: hours,
      });
      setSaved(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-700 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with publish toggle */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Venue Profile</h2>
          <p className="mt-0.5 text-sm text-slate-500">Manage your venue's marketplace listing</p>
        </div>
        <label className="flex cursor-pointer items-center gap-3">
          <span className={`text-sm font-medium ${form.is_published ? 'text-green-700' : 'text-slate-400'}`}>
            {form.is_published ? 'Published' : 'Unpublished'}
          </span>
          <div
            className="relative"
            onClick={() => {
              setForm((prev) => ({ ...prev, is_published: !prev.is_published }));
              setSaved(false);
            }}
          >
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={update('is_published')}
              className="peer sr-only"
            />
            <div
              className={`h-6 w-11 cursor-pointer rounded-full transition-colors ${
                form.is_published ? 'bg-green-500' : 'bg-slate-300'
              }`}
            >
              <div
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                  form.is_published ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </div>
          </div>
        </label>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Basic Info */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-800">
            <Store size={18} className="text-teal-700" />
            Basic Information
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Venue Name</label>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.name}
                onChange={update('name')}
                required
                placeholder="Your venue name"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Description</label>
              <textarea
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                rows={3}
                value={form.description}
                onChange={update('description')}
                placeholder="Tell customers about your venue..."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">
                Cuisine Tags
                <span className="ml-1 font-normal text-slate-400">(comma-separated)</span>
              </label>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.cuisine_tags}
                onChange={update('cuisine_tags')}
                placeholder="Italian, Pizza, Pasta"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Phone</label>
              <input
                type="tel"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.phone}
                onChange={update('phone')}
                placeholder="+61 4xx xxx xxx"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.email}
                onChange={update('email')}
                placeholder="venue@example.com"
              />
            </div>
          </div>
        </div>

        {/* Location */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-800">
            <MapPin size={18} className="text-teal-700" />
            Location
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Address</label>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.address}
                onChange={update('address')}
                placeholder="123 Main Street"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">City</label>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.city}
                onChange={update('city')}
                placeholder="Melbourne"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">State</label>
                <input
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.state}
                  onChange={update('state')}
                  placeholder="VIC"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Postcode</label>
                <input
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.postcode}
                  onChange={update('postcode')}
                  placeholder="3000"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Photos */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-800">
            <Camera size={18} className="text-teal-700" />
            Photos
          </h3>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Cover Image URL</label>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.image_url}
                onChange={update('image_url')}
                placeholder="https://..."
              />
              {form.image_url && (
                <img
                  src={form.image_url}
                  alt="Cover preview"
                  className="mt-2 h-32 w-full rounded-lg object-cover border border-slate-200"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Logo URL</label>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={form.logo_url}
                onChange={update('logo_url')}
                placeholder="https://..."
              />
              {form.logo_url && (
                <img
                  src={form.logo_url}
                  alt="Logo preview"
                  className="mt-2 h-32 w-32 rounded-lg object-cover border border-slate-200"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Opening Hours */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-800">
            <Clock size={18} className="text-teal-700" />
            Opening Hours
          </h3>
          <div className="space-y-2">
            {DAYS.map((day) => {
              const dayKey = day.toLowerCase();
              const h = hours[dayKey] || { open: '09:00', close: '21:00', closed: false };
              return (
                <div
                  key={day}
                  className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-4 py-2.5"
                >
                  <span className="w-24 text-sm font-medium text-slate-700">{day}</span>
                  <label className="flex items-center gap-1.5 text-sm text-slate-600 select-none cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!h.closed}
                      onChange={(e) => updateHours(day, 'closed', !e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    Open
                  </label>
                  {!h.closed ? (
                    <>
                      <input
                        type="time"
                        className="rounded border border-slate-300 px-2 py-1 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                        value={h.open}
                        onChange={(e) => updateHours(day, 'open', e.target.value)}
                      />
                      <span className="text-slate-400 text-sm">to</span>
                      <input
                        type="time"
                        className="rounded border border-slate-300 px-2 py-1 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                        value={h.close}
                        onChange={(e) => updateHours(day, 'close', e.target.value)}
                      />
                    </>
                  ) : (
                    <span className="text-sm text-slate-400 italic">Closed</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Save bar */}
        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            <Save size={15} />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
          {saved && (
            <span className="text-sm font-medium text-green-600">Profile saved successfully!</span>
          )}
          {error && (
            <span className="text-sm font-medium text-red-600">{error}</span>
          )}
        </div>
      </form>
    </div>
  );
}
