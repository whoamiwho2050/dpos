import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, TrendingUp, Sparkles, Save, RotateCcw, Sun, Info, Zap } from 'lucide-react';
import { parLevelAPI } from '../../../api';
import Button from '../../ui/Button';
import { toast } from 'react-hot-toast';

const DAYS = [
  { idx: 1, short: 'Mon', full: 'Monday', vibe: 'slow' },
  { idx: 2, short: 'Tue', full: 'Tuesday', vibe: 'slow' },
  { idx: 3, short: 'Wed', full: 'Wednesday', vibe: 'moderate' },
  { idx: 4, short: 'Thu', full: 'Thursday', vibe: 'moderate' },
  { idx: 5, short: 'Fri', full: 'Friday', vibe: 'busy' },
  { idx: 6, short: 'Sat', full: 'Saturday', vibe: 'busy' },
  { idx: 0, short: 'Sun', full: 'Sunday', vibe: 'moderate' },
];

const VIBE_COLORS = {
  slow: 'bg-blue-50 border-blue-200 text-blue-700',
  moderate: 'bg-amber-50 border-amber-200 text-amber-700',
  busy: 'bg-red-50 border-red-200 text-red-700',
};

/**
 * Day-of-week par level editor.
 * Shows a 7-day grid where each day can have its own par level.
 * Empty = uses base par. Filled = day-specific override.
 */
export default function ParScheduleEditor({ kitchenItemId, basePar, unit, onUpdated }) {
  const [schedule, setSchedule] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [suggestion, setSuggestion] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await parLevelAPI.getSchedule(kitchenItemId);
      setSchedule(res.data.schedule || []);
      // Build draft map: day_of_week → par_level (null means use base)
      const map = {};
      (res.data.schedule || []).forEach(s => { map[s.day_of_week] = s.par_level; });
      setDrafts(map);
    } catch (err) { /* no schedule yet */ }
    setLoading(false);
  }, [kitchenItemId]);

  useEffect(() => { load(); }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const entries = DAYS.map(d => ({
        day_of_week: d.idx,
        par_level: drafts[d.idx] !== undefined && drafts[d.idx] !== '' ? parseFloat(drafts[d.idx]) : null,
      }));
      await parLevelAPI.setSchedule(kitchenItemId, entries);
      toast.success('Par schedule saved');
      load();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error('Failed to save schedule');
    }
    setSaving(false);
  };

  const handleAutoSuggest = async () => {
    try {
      toast.loading('Analyzing sales patterns...', { id: 'suggest' });
      const res = await parLevelAPI.suggestSchedules();
      const itemSuggestion = res.data.find(s => s.kitchen_item_id === kitchenItemId);
      if (itemSuggestion) {
        setSuggestion(itemSuggestion);
        // Pre-fill drafts from suggestion
        const newDrafts = {};
        itemSuggestion.schedule.forEach(s => { newDrafts[s.day_of_week] = s.suggested_par; });
        setDrafts(newDrafts);
        toast.success('Suggestions applied! Review and save.', { id: 'suggest' });
      } else {
        toast.error('Not enough sales data to suggest pars for this item', { id: 'suggest' });
      }
    } catch (err) {
      toast.error('Failed to compute suggestions', { id: 'suggest' });
    }
  };

  const handleReset = () => {
    setDrafts({});
    setSuggestion(null);
  };

  const maxPar = Math.max(basePar, ...Object.values(drafts).filter(v => v).map(Number));

  if (loading) {
    return <div className="animate-pulse space-y-2">{[1, 2, 3].map(i => <div key={i} className="h-10 bg-gray-100 rounded" />)}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
            <Calendar size={13} /> Day-of-Week Par Levels
          </h4>
          <p className="text-[11px] text-gray-400 mt-0.5">
            Base par: <span className="font-semibold">{basePar} {unit}</span> — override per day below
          </p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={handleAutoSuggest} title="Auto-suggest from sales data">
            <Sparkles size={13} className="mr-1" /> Suggest
          </Button>
          <Button size="sm" variant="ghost" onClick={handleReset} title="Reset to base par">
            <RotateCcw size={13} />
          </Button>
        </div>
      </div>

      {/* Day grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {DAYS.map(day => {
          const val = drafts[day.idx];
          const hasOverride = val !== undefined && val !== '' && val !== null;
          const effectivePar = hasOverride ? parseFloat(val) : basePar;
          const barHeight = maxPar > 0 ? (effectivePar / maxPar) * 100 : 0;

          return (
            <div key={day.idx} className="text-center">
              {/* Bar visualization */}
              <div className="h-16 flex items-end justify-center mb-1">
                <div
                  className={`w-6 rounded-t transition-all duration-300 ${hasOverride ? 'bg-primary-500' : 'bg-gray-200'}`}
                  style={{ height: `${Math.max(barHeight, 4)}%` }}
                  title={`${effectivePar} ${unit}`}
                />
              </div>
              {/* Day label */}
              <div className={`text-[10px] font-semibold mb-1 ${
                day.vibe === 'busy' ? 'text-red-600' : day.vibe === 'slow' ? 'text-blue-600' : 'text-gray-600'
              }`}>
                {day.short}
              </div>
              {/* Input */}
              <input
                type="number"
                step="0.5"
                min="0"
                placeholder={String(basePar)}
                value={hasOverride ? val : ''}
                onChange={e => setDrafts(d => ({ ...d, [day.idx]: e.target.value }))}
                className={`w-full text-center text-xs border rounded px-1 py-1 focus:outline-none focus:ring-2 focus:ring-primary-500/30 ${
                  hasOverride ? 'border-primary-300 bg-primary-50 font-semibold' : 'border-gray-200 text-gray-400'
                }`}
              />
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-3 text-[10px] text-gray-400">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-primary-500 inline-block" /> Custom par</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-gray-200 inline-block" /> Base par ({basePar})</span>
        <span className="flex items-center gap-1 text-blue-500">Mon-Tue: Slow</span>
        <span className="flex items-center gap-1 text-red-500">Fri-Sat: Busy</span>
      </div>

      {/* Suggestion info */}
      {suggestion && (
        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
          <div className="flex items-center gap-1 font-semibold mb-1"><Sparkles size={12} /> Auto-Suggested from {suggestion.schedule[0]?.sample_weeks || '?'} weeks of data</div>
          <div className="flex gap-2 flex-wrap">
            {suggestion.schedule.map(s => (
              <span key={s.day_of_week} className="px-1.5 py-0.5 bg-white rounded">
                {s.day_name}: <strong>{s.suggested_par}</strong> <span className="text-gray-400">({s.ratio}% of peak)</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Save */}
      <div className="flex justify-end">
        <Button size="sm" onClick={handleSave} disabled={saving}>
          <Save size={13} className="mr-1" /> {saving ? 'Saving...' : 'Save Schedule'}
        </Button>
      </div>
    </div>
  );
}
