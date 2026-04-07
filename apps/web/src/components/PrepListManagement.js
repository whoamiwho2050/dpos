import React, { useState, useEffect, useCallback } from 'react';
import { prepListsAPI, kitchenStationsAPI, wasteLogAPI, prepCountsAPI, recipesAPI } from '../api';
import api from '../api';
import { ClipboardList, Plus, ChevronLeft, ChevronRight, RefreshCw, Printer, Check, ChevronDown, AlertTriangle, Trash2, Flame, Snowflake, CakeSlice, Salad, Wine, ChefHat, Settings } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

const STATUS_COLORS = {
  draft: 'bg-gray-100 text-gray-600', confirmed: 'bg-blue-100 text-blue-700',
  in_progress: 'bg-yellow-100 text-yellow-700', completed: 'bg-green-100 text-green-700',
};
const WASTE_REASONS = ['expired', 'burnt', 'dropped', 'over_prepped', 'spoiled', 'other'];
const FORECAST_METHODS = [
  { value: 'last_same_day', label: 'Last Same Day', desc: 'Same day of week, last week' },
  { value: 'last_7_avg', label: '7-Day Average', desc: 'Average of last 7 days' },
  { value: 'manual', label: 'Par Levels Only', desc: 'Use manual par levels from recipes' },
];
const STATION_ICONS = { hot: Flame, cold: Snowflake, pastry: CakeSlice, prep: Salad, bar: Wine };

function fmt(date) {
  return new Date(date + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
}

function OnHandModal({ recipes, onSave, onClose }) {
  const [counts, setCounts] = useState({});
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const [recipeId, qty] of Object.entries(counts)) {
        if (qty !== '' && qty !== undefined) {
          await prepCountsAPI.record({ recipe_id: parseInt(recipeId), quantity_on_hand: parseFloat(qty) });
        }
      }
      toast.success('On-hand counts saved');
      onSave();
    } catch { toast.error('Failed to save counts'); }
    finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} title="Update On-Hand Counts" size="md">
      <p className="text-sm text-gray-500 mb-3">Enter current on-hand quantities for each recipe. This will be subtracted from the prep target.</p>
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {recipes.map(r => (
          <div key={r.id} className="flex items-center justify-between gap-3 p-2 bg-gray-50 rounded-lg">
            <span className="text-sm font-medium text-gray-900 flex-1">{r.name}</span>
            <span className="text-xs text-gray-400">{r.yield_unit || 'portion'}</span>
            <input type="number" min="0" step="0.1" className="w-20 text-sm border border-gray-200 rounded px-2 py-1 text-right"
              value={counts[r.id] ?? ''} onChange={e => setCounts(prev => ({ ...prev, [r.id]: e.target.value }))}
              placeholder="0" />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save Counts'}</Button>
      </div>
    </Modal>
  );
}

function WasteLogModal({ stations, onSave, onClose }) {
  const [form, setForm] = useState({ stock_id: '', recipe_id: '', quantity: '', unit: '', reason: '', station_id: '', notes: '' });
  const [stockItems, setStockItems] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [logType, setLogType] = useState('stock');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/stock'), recipesAPI.getAll({ active: 'true' })]).then(([sRes, rRes]) => {
      setStockItems(Array.isArray(sRes.data) ? sRes.data : sRes.data?.items || []);
      setRecipes(rRes.data || []);
    });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.quantity || !form.reason) return toast.error('Quantity and reason required');
    setSaving(true);
    try {
      await wasteLogAPI.create({
        ...form, stock_id: logType === 'stock' ? parseInt(form.stock_id) || null : null,
        recipe_id: logType === 'recipe' ? parseInt(form.recipe_id) || null : null,
        quantity: parseFloat(form.quantity), station_id: form.station_id ? parseInt(form.station_id) : null,
      });
      toast.success('Waste logged');
      onSave();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to log waste'); }
    finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} title="Log Waste" size="md">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex gap-2 mb-2">
          <button type="button" onClick={() => setLogType('stock')} className={`px-3 py-1 rounded text-xs font-medium ${logType === 'stock' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>Stock Item</button>
          <button type="button" onClick={() => setLogType('recipe')} className={`px-3 py-1 rounded text-xs font-medium ${logType === 'recipe' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>Prepped Recipe</button>
        </div>
        {logType === 'stock' ? (
          <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.stock_id} onChange={e => setForm(f => ({ ...f, stock_id: e.target.value }))}>
            <option value="">Select stock item</option>
            {stockItems.map(s => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
          </select>
        ) : (
          <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.recipe_id} onChange={e => setForm(f => ({ ...f, recipe_id: e.target.value }))}>
            <option value="">Select recipe</option>
            {recipes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Quantity</label>
            <input type="number" min="0.01" step="0.01" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} required />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Reason</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.reason}
              onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} required>
              <option value="">Select</option>
              {WASTE_REASONS.map(r => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
            </select>
          </div>
        </div>
        <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.station_id}
          onChange={e => setForm(f => ({ ...f, station_id: e.target.value }))}>
          <option value="">Station (optional)</option>
          {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Notes (optional)"
          value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Logging...' : 'Log Waste'}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function PrepListManagement() {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const [prepDate, setPrepDate] = useState(tomorrow);
  const [forecastMethod, setForecastMethod] = useState('last_same_day');
  const [bufferPct, setBufferPct] = useState(10);
  const [lists, setLists] = useState([]);
  const [selected, setSelected] = useState(null);
  const [stations, setStations] = useState([]);
  const [users, setUsers] = useState([]);
  const [allRecipes, setAllRecipes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [stationFilter, setStationFilter] = useState('');
  const [showOnHand, setShowOnHand] = useState(false);
  const [showWaste, setShowWaste] = useState(false);
  const [expandedItems, setExpandedItems] = useState({});
  const [showAdvanced, setShowAdvanced] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [listsRes, stationsRes, usersRes, recipesRes] = await Promise.all([
        prepListsAPI.getAll({ startDate: prepDate, endDate: prepDate }),
        kitchenStationsAPI.getAll(),
        api.get('/users'),
        recipesAPI.getAll({ active: 'true' }),
      ]);
      const listData = listsRes.data || [];
      setLists(listData);
      setStations(stationsRes.data || []);
      setUsers(Array.isArray(usersRes.data) ? usersRes.data : usersRes.data?.users || []);
      setAllRecipes(recipesRes.data || []);
      if (listData.length && !selected) loadDetail(listData[0].id);
    } catch { toast.error('Failed to load prep lists'); }
    finally { setLoading(false); }
  }, [prepDate]);

  useEffect(() => { load(); }, [load]);

  const loadDetail = async (id) => {
    try {
      const res = await prepListsAPI.getById(id);
      setSelected(res.data);
    } catch { toast.error('Failed to load details'); }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await prepListsAPI.generate({ prep_date: prepDate, forecast_method: forecastMethod, buffer_pct: bufferPct });
      const summary = res.data.summary;
      toast.success(`Generated ${res.data.items?.length || 0} items across ${summary?.stations || 0} stations`);
      await load();
      if (res.data.id) loadDetail(res.data.id);
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to generate'); }
    finally { setGenerating(false); }
  };

  const handleCompleteItem = async (item) => {
    if (!selected) return;
    try {
      await prepListsAPI.completeItem(selected.id, item.id, { quantity_prepped: item.quantity_required });
      toast.success(`${item.item_name} completed — stock deducted`);
      loadDetail(selected.id);
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to complete'); }
  };

  const handleItemUpdate = async (item, field, value) => {
    if (!selected) return;
    try {
      const update = {};
      if (field === 'status') update.status = value;
      if (field === 'quantity_prepped') update.quantity_prepped = parseFloat(value) || 0;
      if (field === 'assigned_to') update.assigned_to = value || null;
      await prepListsAPI.updateItem(selected.id, item.id, update);
      loadDetail(selected.id);
    } catch { toast.error('Failed to update'); }
  };

  const handleStatusChange = async (newStatus) => {
    if (!selected) return;
    try {
      await prepListsAPI.update(selected.id, { status: newStatus });
      toast.success(`Status: ${newStatus}`);
      loadDetail(selected.id);
      load();
    } catch { toast.error('Failed to update status'); }
  };

  const shiftDate = (days) => {
    const d = new Date(prepDate); d.setDate(d.getDate() + days);
    setPrepDate(d.toISOString().slice(0, 10)); setSelected(null);
  };

  const toggleExpand = (id) => setExpandedItems(prev => ({ ...prev, [id]: !prev[id] }));

  // Group items by station
  const groupedItems = {};
  if (selected?.items) {
    selected.items.forEach(item => {
      const key = item.station_id || 'unassigned';
      if (!groupedItems[key]) {
        const station = stations.find(s => s.id === item.station_id);
        groupedItems[key] = { station, items: [], done: 0, total: 0 };
      }
      groupedItems[key].items.push(item);
      groupedItems[key].total++;
      if (item.status === 'done') groupedItems[key].done++;
    });
  }

  // Filter by station
  const filteredGroups = stationFilter
    ? { [stationFilter]: groupedItems[stationFilter] }
    : groupedItems;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <ClipboardList className="w-7 h-7 text-blue-500" />
          <h1 className="text-2xl font-bold text-gray-900">Prep Board</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowWaste(true)} className="flex items-center gap-2 text-red-600 border-red-200 hover:bg-red-50">
            <Trash2 className="w-4 h-4" /> Log Waste
          </Button>
          <Button variant="secondary" onClick={() => setShowOnHand(true)} className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4" /> On-Hand Counts
          </Button>
        </div>
      </div>

      {/* Generation panel — chef-friendly */}
      <Card className="mb-4 border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1">
            <button onClick={() => shiftDate(-1)} className="p-2 rounded-lg hover:bg-white/50"><ChevronLeft className="w-5 h-5 text-blue-600" /></button>
            <div className="text-center min-w-[120px]">
              <div className="text-lg font-bold text-gray-900">{fmt(prepDate)}</div>
              <input type="date" className="border border-blue-200 rounded px-2 py-0.5 text-xs bg-white mt-0.5"
                value={prepDate} onChange={e => { setPrepDate(e.target.value); setSelected(null); }} />
            </div>
            <button onClick={() => shiftDate(1)} className="p-2 rounded-lg hover:bg-white/50"><ChevronRight className="w-5 h-5 text-blue-600" /></button>
          </div>
          <Button onClick={handleGenerate} disabled={generating} className="flex items-center gap-2 text-base px-5 py-2.5">
            <RefreshCw className={`w-5 h-5 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Building...' : 'Build Prep List'}
          </Button>
          <button onClick={() => setShowAdvanced(!showAdvanced)} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 ml-auto">
            <Settings className="w-3.5 h-3.5" /> {showAdvanced ? 'Hide' : 'Settings'}
          </button>
        </div>
        {showAdvanced && (
          <div className="flex flex-wrap items-end gap-4 mt-3 pt-3 border-t border-blue-200">
            <div>
              <label className="block text-xs font-medium text-blue-700 mb-1">Forecast Based On</label>
              <select className="border border-blue-200 rounded px-2 py-1 text-sm bg-white" value={forecastMethod}
                onChange={e => setForecastMethod(e.target.value)}>
                {FORECAST_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-blue-700 mb-1">Extra %</label>
              <input type="number" min="0" max="100" className="w-16 border border-blue-200 rounded px-2 py-1 text-sm bg-white"
                value={bufferPct} onChange={e => setBufferPct(parseInt(e.target.value) || 0)} />
            </div>
            <p className="text-xs text-blue-500">
              {FORECAST_METHODS.find(m => m.value === forecastMethod)?.desc} + {bufferPct}% extra
            </p>
          </div>
        )}
      </Card>

      {/* Lists sidebar + station board */}
      {lists.length === 0 && !loading ? (
        <Card>
          <div className="text-center py-12 text-gray-400">
            <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No prep lists for {fmt(prepDate)}</p>
            <p className="text-sm mt-1">Click "Generate Prep List" to create one from sales forecast.</p>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* List sidebar */}
          <div className="space-y-2">
            {lists.map(list => (
              <button key={list.id} onClick={() => loadDetail(list.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors ${selected?.id === list.id ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-900">{fmt(list.prep_date)}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[list.status]}`}>{list.status}</span>
                </div>
                <div className="text-xs text-gray-400 mt-0.5">{list.item_count || 0} items</div>
              </button>
            ))}
          </div>

          {/* Station board */}
          <div className="lg:col-span-3">
            {!selected ? (
              <Card><div className="text-center py-8 text-gray-400">Select a prep list</div></Card>
            ) : (
              <div>
                {/* Header + status actions */}
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="font-semibold text-gray-900">Prep for {fmt(selected.prep_date)}</h2>
                    <p className="text-xs text-gray-400">{selected.notes || ''}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm px-2 py-0.5 rounded-full ${STATUS_COLORS[selected.status]}`}>{selected.status}</span>
                    {selected.status === 'draft' && <Button size="sm" onClick={() => handleStatusChange('confirmed')}>Confirm</Button>}
                    {selected.status === 'confirmed' && <Button size="sm" onClick={() => handleStatusChange('in_progress')}>Start</Button>}
                    {selected.status === 'in_progress' && <Button size="sm" onClick={() => handleStatusChange('completed')}>Complete All</Button>}
                    <button onClick={() => window.print()} className="p-1.5 text-gray-400 hover:text-gray-700 rounded"><Printer className="w-4 h-4" /></button>
                  </div>
                </div>

                {/* Station filter */}
                <div className="flex gap-2 mb-3 overflow-x-auto pb-1">
                  <button onClick={() => setStationFilter('')}
                    className={`px-3 py-1 rounded text-xs font-medium whitespace-nowrap ${!stationFilter ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    All Stations
                  </button>
                  {stations.map(s => {
                    const g = groupedItems[s.id];
                    if (!g) return null;
                    const Icon = STATION_ICONS[s.code] || ChefHat;
                    return (
                      <button key={s.id} onClick={() => setStationFilter(String(s.id))}
                        className={`px-3 py-1 rounded text-xs font-medium whitespace-nowrap flex items-center gap-1 ${stationFilter === String(s.id) ? 'text-white' : 'bg-gray-100 text-gray-600'}`}
                        style={stationFilter === String(s.id) ? { backgroundColor: s.color } : {}}>
                        <Icon className="w-3 h-3" /> {s.name} ({g.done}/{g.total})
                      </button>
                    );
                  })}
                </div>

                {/* Station groups */}
                <div className="space-y-4">
                  {Object.entries(filteredGroups).map(([key, group]) => {
                    if (!group) return null;
                    const station = group.station;
                    const pct = group.total ? Math.round((group.done / group.total) * 100) : 0;
                    return (
                      <div key={key} className="border rounded-lg overflow-hidden">
                        <div className="px-4 py-2 flex items-center justify-between" style={{ backgroundColor: station?.color ? station.color + '15' : '#f3f4f6' }}>
                          <div className="flex items-center gap-2">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: station?.color || '#9ca3af' }} />
                            <h3 className="font-semibold text-gray-900 text-sm">{station?.name || 'Unassigned'}</h3>
                            <span className="text-xs text-gray-500">{group.done}/{group.total} done</span>
                          </div>
                          <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: station?.color || '#3b82f6' }} />
                          </div>
                        </div>
                        <div className="divide-y divide-gray-100">
                          {group.items.map(item => {
                            const displayName = item.menu_item_names || item.item_name;
                            const showRecipeHint = item.recipe_name && item.menu_item_names && item.recipe_name !== item.menu_item_names;
                            return (
                              <div key={item.id} className={`px-4 py-3 ${item.status === 'done' ? 'bg-green-50/50' : ''} ${item.priority === 1 ? 'bg-red-50 border-l-4 border-red-400' : ''}`}>
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className={`font-semibold text-base ${item.status === 'done' ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                                        {displayName}
                                      </span>
                                      {item.priority === 1 && <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                                      {item.status === 'done' && <Check className="w-4 h-4 text-green-500 flex-shrink-0" />}
                                    </div>
                                    {showRecipeHint && (
                                      <span className="text-xs text-gray-400">Recipe: {item.recipe_name}</span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3 flex-shrink-0">
                                    <div className="text-right bg-gray-100 rounded-lg px-3 py-1.5">
                                      <span className="text-xl font-bold text-gray-900">{item.quantity_required}</span>
                                      <span className="text-xs text-gray-500 ml-1">{item.unit || 'portions'}</span>
                                    </div>
                                    <select className="text-xs border border-gray-200 rounded px-1 py-0.5 w-24"
                                      value={item.assigned_to || ''} onChange={e => handleItemUpdate(item, 'assigned_to', e.target.value)}>
                                      <option value="">Assign to</option>
                                      {users.map(u => <option key={u.id} value={u.id}>{u.username}</option>)}
                                    </select>
                                    {item.status !== 'done' ? (
                                      <Button onClick={() => handleCompleteItem(item)} className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium">
                                        <Check className="w-4 h-4" /> Done
                                      </Button>
                                    ) : (
                                      <span className="text-xs text-green-600 font-medium px-3">Prepped</span>
                                    )}
                                  </div>
                                </div>
                                {/* Expandable details */}
                                <button onClick={() => toggleExpand(item.id)} className="text-xs text-gray-400 hover:text-gray-600 mt-1.5 flex items-center gap-0.5">
                                  <ChevronDown className={`w-3 h-3 transition-transform ${expandedItems[item.id] ? 'rotate-180' : ''}`} />
                                  {expandedItems[item.id] ? 'Hide' : 'Details'}
                                </button>
                                {expandedItems[item.id] && (
                                  <div className="mt-2 ml-1 p-2 bg-gray-50 rounded-lg">
                                    {(item.par_level > 0 || item.current_on_hand > 0) && (
                                      <div className="flex gap-4 text-xs text-gray-500 mb-1">
                                        {item.par_level > 0 && <span>Par level: {item.par_level}</span>}
                                        {item.current_on_hand > 0 && <span>On hand: {item.current_on_hand}</span>}
                                      </div>
                                    )}
                                    {item.recipe_id && <IngredientBreakdown recipeId={item.recipe_id} quantity={item.quantity_required} />}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showOnHand && <OnHandModal recipes={allRecipes} onSave={() => { setShowOnHand(false); load(); }} onClose={() => setShowOnHand(false)} />}
      {showWaste && <WasteLogModal stations={stations} onSave={() => setShowWaste(false)} onClose={() => setShowWaste(false)} />}
    </div>
  );
}

function IngredientBreakdown({ recipeId, quantity }) {
  const [ingredients, setIngredients] = useState(null);
  useEffect(() => {
    recipesAPI.getById(recipeId).then(res => {
      const recipe = res.data;
      const multiplier = quantity / (recipe.yield_quantity || 1);
      setIngredients((recipe.ingredients || []).map(ing => ({
        name: ing.stock_name || ing.sub_recipe_name || '?',
        qty: Math.round(ing.quantity * multiplier * 100) / 100,
        unit: ing.unit || ing.stock_unit || '',
      })));
    }).catch(() => setIngredients([]));
  }, [recipeId, quantity]);

  if (!ingredients) return <div className="text-xs text-gray-400 ml-6 mt-1">Loading...</div>;
  return (
    <div className="ml-6 mt-1 space-y-0.5">
      {ingredients.map((ing, i) => (
        <div key={i} className="text-xs text-gray-500">
          <span className="font-medium">{ing.qty}</span> {ing.unit} {ing.name}
        </div>
      ))}
    </div>
  );
}
