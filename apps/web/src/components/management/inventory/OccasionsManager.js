import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Plus, Edit2, Trash2, Star, X, Zap, PartyPopper, Gift, Sun, Loader2 } from 'lucide-react';
import { parLevelAPI } from '../../../api';
import Button from '../../ui/Button';
import Modal from '../../ui/Modal';
import { toast } from 'react-hot-toast';

const OCCASION_TYPES = [
  { value: 'holiday', label: 'Public Holiday', icon: Star, color: '#ef4444' },
  { value: 'event', label: 'Special Event', icon: PartyPopper, color: '#a855f7' },
  { value: 'promotion', label: 'Promotion', icon: Zap, color: '#f59e0b' },
  { value: 'seasonal', label: 'Seasonal', icon: Sun, color: '#22c55e' },
  { value: 'private', label: 'Private Event', icon: Gift, color: '#3b82f6' },
];

const MULTIPLIER_PRESETS = [
  { value: 0, label: 'Closed', desc: 'No prep needed', color: 'bg-gray-200 text-gray-600' },
  { value: 0.5, label: '50%', desc: 'Half day / quiet', color: 'bg-blue-100 text-blue-700' },
  { value: 1.0, label: 'Normal', desc: 'Regular day', color: 'bg-gray-100 text-gray-700' },
  { value: 1.3, label: '+30%', desc: 'Slightly busy', color: 'bg-amber-100 text-amber-700' },
  { value: 1.5, label: '+50%', desc: 'Busy event', color: 'bg-orange-100 text-orange-700' },
  { value: 1.8, label: '+80%', desc: 'Very busy', color: 'bg-red-100 text-red-700' },
  { value: 2.0, label: '2x', desc: 'Double capacity', color: 'bg-red-200 text-red-800' },
];

export default function OccasionsManager() {
  const [occasions, setOccasions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const [editOccasion, setEditOccasion] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await parLevelAPI.getOccasions({ active_only: 'false' });
      setOccasions(res.data);
    } catch (err) { toast.error('Failed to load occasions'); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}"?`)) return;
    try {
      await parLevelAPI.deleteOccasion(id);
      toast.success('Occasion deleted');
      load();
    } catch (err) { toast.error('Delete failed'); }
  };

  const handleSeedDefaults = async () => {
    try {
      const res = await parLevelAPI.seedDefaults();
      toast.success(`${res.data.created} default occasions added`);
      load();
    } catch (err) { toast.error('Failed to seed defaults'); }
  };

  const now = new Date().toISOString().slice(0, 10);
  const upcoming = occasions.filter(o => o.start_date >= now && o.is_active).slice(0, 5);
  const past = occasions.filter(o => o.start_date < now || !o.is_active);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
            <Calendar size={16} className="text-primary-600" />
            Special Occasions & Holidays
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">Events that affect prep volumes — par levels auto-adjust</p>
        </div>
        <div className="flex gap-1.5">
          {occasions.length === 0 && (
            <Button size="sm" variant="ghost" onClick={handleSeedDefaults}>
              <Star size={13} className="mr-1" /> Seed Defaults
            </Button>
          )}
          <Button size="sm" onClick={() => { setEditOccasion(null); setShowEditor(true); }}>
            <Plus size={13} className="mr-1" /> Add Occasion
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-gray-400">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : occasions.length === 0 ? (
        <div className="text-center py-8 text-gray-400">
          <Calendar size={32} className="mx-auto mb-2 opacity-40" />
          <p className="text-sm">No occasions configured yet.</p>
          <p className="text-xs mt-1">Add holidays and events so par levels adjust automatically.</p>
          <Button size="sm" variant="ghost" className="mt-3" onClick={handleSeedDefaults}>
            <Star size={13} className="mr-1" /> Load Default Holidays
          </Button>
        </div>
      ) : (
        <>
          {/* Upcoming */}
          {upcoming.length > 0 && (
            <div>
              <h4 className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-2">Upcoming</h4>
              <div className="space-y-1.5">
                {upcoming.map(occ => (
                  <OccasionRow key={occ.id} occasion={occ}
                    onEdit={() => { setEditOccasion(occ); setShowEditor(true); }}
                    onDelete={() => handleDelete(occ.id, occ.name)} />
                ))}
              </div>
            </div>
          )}

          {/* Past / All */}
          {past.length > 0 && (
            <div>
              <h4 className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-2">Past & Inactive ({past.length})</h4>
              <div className="space-y-1 opacity-60">
                {past.slice(0, 10).map(occ => (
                  <OccasionRow key={occ.id} occasion={occ} compact
                    onEdit={() => { setEditOccasion(occ); setShowEditor(true); }}
                    onDelete={() => handleDelete(occ.id, occ.name)} />
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {showEditor && (
        <OccasionEditor
          occasion={editOccasion}
          onSave={() => { setShowEditor(false); load(); }}
          onClose={() => setShowEditor(false)}
        />
      )}
    </div>
  );
}

function OccasionRow({ occasion, compact, onEdit, onDelete }) {
  const typeInfo = OCCASION_TYPES.find(t => t.value === occasion.occasion_type) || OCCASION_TYPES[1];
  const mult = occasion.par_multiplier;
  const multLabel = mult === 0 ? 'Closed' : mult === 1 ? 'Normal' : mult < 1 ? `${Math.round(mult * 100)}%` : `+${Math.round((mult - 1) * 100)}%`;
  const multColor = mult === 0 ? 'text-gray-500' : mult < 1 ? 'text-blue-600' : mult > 1.3 ? 'text-red-600' : mult > 1 ? 'text-amber-600' : 'text-gray-600';

  return (
    <div className={`flex items-center gap-2.5 py-2 ${compact ? '' : 'px-3 bg-white border rounded-lg'} group`}>
      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: occasion.color || typeInfo.color }} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-gray-900">{occasion.name}</div>
        <div className="text-[11px] text-gray-400">
          {occasion.start_date}{occasion.end_date && occasion.end_date !== occasion.start_date ? ` — ${occasion.end_date}` : ''}
          <span className="ml-1.5 text-gray-300">·</span>
          <span className="ml-1.5">{typeInfo.label}</span>
        </div>
      </div>
      <span className={`text-xs font-semibold ${multColor}`}>{multLabel}</span>
      <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={onEdit} className="p-1 hover:bg-gray-100 rounded"><Edit2 size={12} /></button>
        <button onClick={onDelete} className="p-1 hover:bg-red-50 rounded text-red-400"><Trash2 size={12} /></button>
      </div>
    </div>
  );
}

function OccasionEditor({ occasion, onSave, onClose }) {
  const isEdit = !!occasion?.id;
  const [form, setForm] = useState({
    name: occasion?.name || '',
    occasion_type: occasion?.occasion_type || 'event',
    start_date: occasion?.start_date || new Date().toISOString().slice(0, 10),
    end_date: occasion?.end_date || '',
    par_multiplier: occasion?.par_multiplier ?? 1.5,
    color: occasion?.color || '#a855f7',
    notes: occasion?.notes || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!form.name || !form.start_date) return toast.error('Name and date required');
    setSaving(true);
    try {
      if (isEdit) {
        await parLevelAPI.updateOccasion(occasion.id, form);
      } else {
        await parLevelAPI.createOccasion(form);
      }
      toast.success(isEdit ? 'Occasion updated' : 'Occasion created');
      onSave();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Save failed');
    }
    setSaving(false);
  };

  return (
    <Modal title={isEdit ? `Edit: ${occasion.name}` : 'New Occasion'} onClose={onClose} size="sm">
      <div className="space-y-3 p-1">
        <div>
          <label className="text-xs font-medium text-gray-600">Name *</label>
          <input className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
            value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Christmas Eve, Valentine's Day" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-600">Type</label>
            <select className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5"
              value={form.occasion_type} onChange={e => setForm(f => ({ ...f, occasion_type: e.target.value }))}>
              {OCCASION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600">Color</label>
            <input type="color" className="w-full h-9 border rounded-lg mt-0.5 cursor-pointer"
              value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-gray-600">Start Date *</label>
            <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5"
              value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600">End Date</label>
            <input type="date" className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5"
              value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))}
              placeholder="Same day if blank" />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-gray-600 mb-1.5 block">Par Level Multiplier</label>
          <div className="flex flex-wrap gap-1.5">
            {MULTIPLIER_PRESETS.map(preset => (
              <button key={preset.value}
                onClick={() => setForm(f => ({ ...f, par_multiplier: preset.value }))}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                  form.par_multiplier === preset.value
                    ? `${preset.color} ring-2 ring-offset-1 ring-primary-300`
                    : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}>
                <div>{preset.label}</div>
                <div className="text-[9px] opacity-70">{preset.desc}</div>
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-gray-500">Custom:</span>
            <input type="number" step="0.1" min="0" max="5" className="w-20 text-sm border rounded px-2 py-1"
              value={form.par_multiplier} onChange={e => setForm(f => ({ ...f, par_multiplier: parseFloat(e.target.value) || 1 }))} />
            <span className="text-xs text-gray-400">x normal par</span>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-gray-600">Notes</label>
          <textarea className="w-full border rounded-lg px-3 py-2 text-sm mt-0.5 resize-none" rows={2}
            value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
            placeholder="e.g. Expect 200 covers, special set menu" />
        </div>
      </div>

      <div className="flex justify-end gap-2 mt-4 pt-3 border-t">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : isEdit ? 'Update' : 'Create'}</Button>
      </div>
    </Modal>
  );
}
