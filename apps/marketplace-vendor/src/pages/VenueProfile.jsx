import { useState, useEffect } from 'react';
import { Save, Store, MapPin, Clock, Camera, Globe } from 'lucide-react';
import api from '../api';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DEFAULT_HOURS = DAYS.reduce((acc, day) => {
  acc[day.toLowerCase()] = { open: '09:00', close: '21:00', closed: false };
  return acc;
}, {});

export default function VenueProfile() {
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
        // silently
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const update = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [key]: val });
    setSaved(false);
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
    try {
      await api.put('/api/vendor/profile', {
        ...form,
        cuisine_tags: form.cuisine_tags ? form.cuisine_tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
        opening_hours: hours,
      });
      setSaved(true);
      // Update stored user info
      try {
        const user = JSON.parse(localStorage.getItem('vendor_user') || '{}');
        user.venue_name = form.name;
        localStorage.setItem('vendor_user', JSON.stringify(user));
      } catch { /* */ }
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Venue Profile</h1>
          <p className="mt-1 text-sm text-gray-500">Manage your venue's marketplace listing</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <span className={form.is_published ? 'font-medium text-green-700' : 'text-gray-500'}>
              {form.is_published ? 'Published' : 'Unpublished'}
            </span>
            <div className="relative">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={update('is_published')}
                className="peer sr-only"
              />
              <div
                className={`h-6 w-11 cursor-pointer rounded-full transition ${form.is_published ? 'bg-green-500' : 'bg-gray-300'}`}
                onClick={() => setForm({ ...form, is_published: !form.is_published })}
              >
                <div className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${form.is_published ? 'left-[22px]' : 'left-0.5'}`} />
              </div>
            </div>
          </label>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Basic Info */}
        <div className="card">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
            <Store size={20} /> Basic Information
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Venue Name</label>
              <input className="input" value={form.name} onChange={update('name')} required />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Description</label>
              <textarea className="input min-h-[100px]" value={form.description} onChange={update('description')} placeholder="Tell customers about your venue..." />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Cuisine Tags (comma-separated)</label>
              <input className="input" value={form.cuisine_tags} onChange={update('cuisine_tags')} placeholder="Italian, Pizza, Pasta" />
            </div>
            <div>
              <label className="label">Phone</label>
              <input type="tel" className="input" value={form.phone} onChange={update('phone')} />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email} onChange={update('email')} />
            </div>
          </div>
        </div>

        {/* Location */}
        <div className="card">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
            <MapPin size={20} /> Location
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Address</label>
              <input className="input" value={form.address} onChange={update('address')} placeholder="123 Main Street" />
            </div>
            <div>
              <label className="label">City</label>
              <input className="input" value={form.city} onChange={update('city')} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">State</label>
                <input className="input" value={form.state} onChange={update('state')} placeholder="VIC" />
              </div>
              <div>
                <label className="label">Postcode</label>
                <input className="input" value={form.postcode} onChange={update('postcode')} />
              </div>
            </div>
          </div>
        </div>

        {/* Photos */}
        <div className="card">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
            <Camera size={20} /> Photos
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Cover Image URL</label>
              <input className="input" value={form.image_url} onChange={update('image_url')} placeholder="https://..." />
              {form.image_url && (
                <img src={form.image_url} alt="Cover" className="mt-2 h-32 w-full rounded-lg object-cover" />
              )}
            </div>
            <div>
              <label className="label">Logo URL</label>
              <input className="input" value={form.logo_url} onChange={update('logo_url')} placeholder="https://..." />
              {form.logo_url && (
                <img src={form.logo_url} alt="Logo" className="mt-2 h-32 w-32 rounded-lg object-cover" />
              )}
            </div>
          </div>
        </div>

        {/* Opening Hours */}
        <div className="card">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900">
            <Clock size={20} /> Opening Hours
          </h2>
          <div className="space-y-3">
            {DAYS.map((day) => {
              const dayKey = day.toLowerCase();
              const h = hours[dayKey] || { open: '09:00', close: '21:00', closed: false };
              return (
                <div key={day} className="flex items-center gap-4 rounded-lg bg-gray-50 px-4 py-2.5">
                  <span className="w-28 text-sm font-medium text-gray-700">{day}</span>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={!h.closed}
                      onChange={(e) => updateHours(day, 'closed', !e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-brand focus:ring-brand"
                    />
                    Open
                  </label>
                  {!h.closed && (
                    <>
                      <input type="time" className="input w-32 py-1.5 text-sm" value={h.open} onChange={(e) => updateHours(day, 'open', e.target.value)} />
                      <span className="text-gray-400">to</span>
                      <input type="time" className="input w-32 py-1.5 text-sm" value={h.close} onChange={(e) => updateHours(day, 'close', e.target.value)} />
                    </>
                  )}
                  {h.closed && <span className="text-sm text-gray-400">Closed</span>}
                </div>
              );
            })}
          </div>
        </div>

        {/* Save */}
        <div className="flex items-center gap-4">
          <button type="submit" disabled={saving} className="btn-primary">
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
          {saved && (
            <span className="text-sm font-medium text-green-600">Profile saved successfully!</span>
          )}
        </div>
      </form>
    </div>
  );
}
