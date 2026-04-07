import React, { useState, useEffect, useCallback } from 'react';
import { prepListsAPI, kitchenStationsAPI } from '../api';
import { useAuth } from '../contexts/AuthContext';
import { CheckSquare, Square, AlertTriangle, Clock, ChefHat } from 'lucide-react';
import { toast } from 'react-hot-toast';

export default function KitchenPrepDisplay() {
  const { user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [items, setItems] = useState([]);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stationFilter, setStationFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const [listsRes, stationsRes] = await Promise.all([
        prepListsAPI.getAll({ startDate: today, endDate: today }),
        kitchenStationsAPI.getAll(),
      ]);
      setStations(stationsRes.data || []);
      const lists = listsRes.data || [];
      if (lists.length) {
        const detail = await prepListsAPI.getById(lists[0].id);
        const allItems = (detail.data.items || []).map(i => ({ ...i, prep_list_id: lists[0].id }));
        // Filter for current user if not manager
        const isManager = ['admin', 'manager'].includes(user?.role);
        setItems(isManager ? allItems : allItems.filter(i => !i.assigned_to || i.assigned_to === user?.id));
      } else {
        setItems([]);
      }
    } catch { toast.error('Failed to load prep list'); }
    finally { setLoading(false); }
  }, [today, user]);

  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const handleComplete = async (item) => {
    try {
      await prepListsAPI.completeItem(item.prep_list_id, item.id, { quantity_prepped: item.quantity_required });
      toast.success(`${item.item_name} done`);
      load();
    } catch { toast.error('Failed'); }
  };

  const grouped = {};
  const filteredItems = stationFilter ? items.filter(i => String(i.station_id) === stationFilter) : items;
  filteredItems.forEach(item => {
    const key = item.station_id || 'other';
    if (!grouped[key]) grouped[key] = { station: stations.find(s => s.id === item.station_id), items: [] };
    grouped[key].items.push(item);
  });

  const doneCount = items.filter(i => i.status === 'done').length;
  const totalCount = items.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  if (loading) return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center text-gray-400 text-xl">Loading prep list...</div>
  );

  return (
    <div className="min-h-screen bg-gray-950 text-white p-4 select-none">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <ChefHat className="w-8 h-8 text-orange-400" />
          <div>
            <h1 className="text-xl font-bold">Kitchen Prep</h1>
            <p className="text-sm text-gray-500">{new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short' })}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-2xl font-bold text-green-400">{pct}%</div>
            <div className="text-xs text-gray-500">{doneCount}/{totalCount} done</div>
          </div>
          <div className="w-16 h-16 relative">
            <svg viewBox="0 0 36 36" className="w-16 h-16 -rotate-90">
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="#374151" strokeWidth="3" />
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="#22c55e" strokeWidth="3"
                strokeDasharray={`${pct} 100`} strokeLinecap="round" />
            </svg>
          </div>
        </div>
      </div>

      {/* Station tabs */}
      <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
        <button onClick={() => setStationFilter('')}
          className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${!stationFilter ? 'bg-white text-gray-900' : 'bg-gray-800 text-gray-400'}`}>
          All
        </button>
        {stations.map(s => (
          <button key={s.id} onClick={() => setStationFilter(String(s.id))}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${stationFilter === String(s.id) ? 'text-white' : 'bg-gray-800 text-gray-400'}`}
            style={stationFilter === String(s.id) ? { backgroundColor: s.color } : {}}>
            {s.name}
          </button>
        ))}
      </div>

      {totalCount === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-gray-600">
          <ChefHat className="w-16 h-16 mb-4 opacity-30" />
          <p className="text-xl">No prep items for today</p>
        </div>
      ) : (
        <div className="space-y-4">
          {Object.entries(grouped).map(([key, group]) => (
            <div key={key}>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: group.station?.color || '#6b7280' }} />
                <h2 className="text-lg font-bold">{group.station?.name || 'Other'}</h2>
                <span className="text-sm text-gray-500">
                  {group.items.filter(i => i.status === 'done').length}/{group.items.length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {group.items.map(item => {
                  const displayName = item.menu_item_names || item.item_name;
                  const showRecipeHint = item.recipe_name && item.menu_item_names && item.recipe_name !== item.menu_item_names;
                  return (
                    <button key={item.id} onClick={() => item.status !== 'done' && handleComplete(item)}
                      disabled={item.status === 'done'}
                      className={`p-4 rounded-xl text-left transition-all active:scale-98 ${
                        item.status === 'done'
                          ? 'bg-green-900/30 border-2 border-green-700/40'
                          : item.priority === 1
                            ? 'bg-red-900/30 border-2 border-red-600 hover:bg-red-900/50'
                            : 'bg-gray-800 border-2 border-gray-700 hover:bg-gray-750'
                      }`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {item.status === 'done'
                            ? <CheckSquare className="w-7 h-7 text-green-500" />
                            : <Square className="w-7 h-7 text-gray-500" />}
                          <div>
                            <span className={`text-lg font-bold ${item.status === 'done' ? 'line-through text-gray-500' : 'text-white'}`}>
                              {displayName}
                            </span>
                            {showRecipeHint && (
                              <div className="text-xs text-gray-500 mt-0.5">Recipe: {item.recipe_name}</div>
                            )}
                            {item.priority === 1 && <AlertTriangle className="inline w-4 h-4 text-red-400 ml-2" />}
                          </div>
                        </div>
                        <div className="text-right bg-gray-700/50 rounded-lg px-3 py-1.5">
                          <div className="text-2xl font-bold">{item.quantity_required}</div>
                          <div className="text-xs text-gray-400">{item.unit || 'portions'}</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
