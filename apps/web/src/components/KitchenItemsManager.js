import React, { useState, useEffect, useCallback } from 'react';
import { kitchenItemsAPI, kitchenStationsAPI, suppliersAPI } from '../api';
import api from '../api';
import {
  Plus, Edit2, Trash2, Search, Package, ChefHat, Layers, X, DollarSign,
  AlertTriangle, ArrowDown, ArrowUp, Filter, RefreshCw, Eye, Link2, Unlink,
  TrendingDown, ShoppingCart, BarChart3, Box
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

const ITEM_TYPES = [
  { value: 'purchased', label: 'Raw Material', icon: Package, desc: 'Purchased from supplier (leaf)' },
  { value: 'produced', label: 'Prep Item', icon: ChefHat, desc: 'Made in-house from other items' },
  { value: 'phantom', label: 'Assembly', icon: Layers, desc: 'Pass-through grouping (no inventory)' },
];

const CATEGORIES = ['raw', 'sub_assembly', 'prep_item', 'finished', 'sauce', 'base', 'protein', 'garnish', 'pastry', 'beverage', 'side', 'other'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

// ───────────────────────────── BOM Editor ─────────────────────────────
function BOMEditor({ parentId, bom, allItems, onRefresh }) {
  const [adding, setAdding] = useState(false);
  const [newEntry, setNewEntry] = useState({ child_id: '', quantity: '', unit: '', waste_factor: 0, notes: '' });
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!newEntry.child_id || !newEntry.quantity) return toast.error('Select item and quantity');
    setLoading(true);
    try {
      await kitchenItemsAPI.addBOM(parentId, {
        child_id: parseInt(newEntry.child_id),
        quantity: parseFloat(newEntry.quantity),
        unit: newEntry.unit || null,
        waste_factor: parseFloat(newEntry.waste_factor) || 0,
        notes: newEntry.notes || null,
      });
      setNewEntry({ child_id: '', quantity: '', unit: '', waste_factor: 0, notes: '' });
      setAdding(false);
      onRefresh();
      toast.success('Component added');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add');
    }
    setLoading(false);
  };

  const handleRemove = async (childId) => {
    if (!window.confirm('Remove this component?')) return;
    try {
      await kitchenItemsAPI.removeBOM(parentId, childId);
      onRefresh();
      toast.success('Component removed');
    } catch (err) {
      toast.error('Failed to remove');
    }
  };

  const typeIcon = (type) => {
    if (type === 'purchased') return <Package size={14} className="text-blue-500" />;
    if (type === 'produced') return <ChefHat size={14} className="text-green-500" />;
    return <Layers size={14} className="text-purple-500" />;
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <h4 className="font-semibold text-sm">Bill of Materials</h4>
        <Button size="sm" onClick={() => setAdding(!adding)}>
          {adding ? <X size={14} /> : <Plus size={14} />}
          {adding ? 'Cancel' : 'Add Component'}
        </Button>
      </div>

      {adding && (
        <div className="p-3 bg-gray-50 rounded-lg space-y-2">
          <div className="grid grid-cols-12 gap-2">
            <select className="col-span-5 text-sm border rounded px-2 py-1"
              value={newEntry.child_id} onChange={e => setNewEntry(f => ({ ...f, child_id: e.target.value }))}>
              <option value="">Select item...</option>
              {allItems.filter(i => i.id !== parentId).map(i => (
                <option key={i.id} value={i.id}>[{i.item_type}] {i.name}</option>
              ))}
            </select>
            <input className="col-span-2 text-sm border rounded px-2 py-1" type="number" step="0.001"
              placeholder="Qty" value={newEntry.quantity} onChange={e => setNewEntry(f => ({ ...f, quantity: e.target.value }))} />
            <input className="col-span-2 text-sm border rounded px-2 py-1"
              placeholder="Unit" value={newEntry.unit} onChange={e => setNewEntry(f => ({ ...f, unit: e.target.value }))} />
            <input className="col-span-2 text-sm border rounded px-2 py-1" type="number" step="0.01"
              placeholder="Waste %" value={newEntry.waste_factor} onChange={e => setNewEntry(f => ({ ...f, waste_factor: e.target.value }))} />
            <Button size="sm" className="col-span-1" onClick={handleAdd} disabled={loading}>
              <Plus size={14} />
            </Button>
          </div>
        </div>
      )}

      {bom.length === 0 ? (
        <p className="text-sm text-gray-400 italic">No components yet. Add raw materials or sub-recipes.</p>
      ) : (
        <div className="divide-y">
          {bom.map(entry => (
            <div key={entry.child_id} className="py-2 flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                {typeIcon(entry.child_type)}
                <span className="font-medium">{entry.child_name}</span>
                <span className="text-gray-500">
                  {entry.quantity} {entry.unit || entry.child_unit}
                  {entry.waste_factor > 0 && <span className="text-orange-500 ml-1">(+{(entry.waste_factor * 100).toFixed(0)}% waste)</span>}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-gray-500">
                  ${((entry.child_computed_cost || entry.child_cost || 0) * entry.quantity).toFixed(2)}
                </span>
                <button onClick={() => handleRemove(entry.child_id)} className="text-red-400 hover:text-red-600">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ───────────────────────────── Item Editor Modal ─────────────────────────────
function ItemEditorModal({ item, stations, suppliers, allItems, onSave, onClose }) {
  const isEdit = !!item?.id;
  const [form, setForm] = useState({
    name: item?.name || '', description: item?.description || '',
    item_type: item?.item_type || 'purchased', category: item?.category || '',
    unit: item?.unit || 'each', quantity_on_hand: item?.quantity_on_hand || 0,
    min_threshold: item?.min_threshold || 0, par_level: item?.par_level || 0,
    cost_per_unit: item?.cost_per_unit || 0, supplier_id: item?.supplier_id || '',
    barcode: item?.barcode || '', lead_time_days: item?.lead_time_days || 7,
    yield_quantity: item?.yield_quantity || 1, yield_unit: item?.yield_unit || 'portion',
    yield_loss_pct: item?.yield_loss_pct || 0, prep_time_mins: item?.prep_time_mins || '',
    station_id: item?.station_id || '', shelf_life_hours: item?.shelf_life_hours || '',
    difficulty: item?.difficulty || 'medium',
    instructions: item?.instructions || '', chef_notes: item?.chef_notes || '',
    allergens: item?.allergens || '',
    track_expiry: item?.track_expiry || false, expiry_alert_days: item?.expiry_alert_days || 7,
  });
  const [activeTab, setActiveTab] = useState('basic');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!form.name) return toast.error('Name is required');
    setSaving(true);
    try {
      const payload = { ...form };
      if (isEdit) {
        await kitchenItemsAPI.update(item.id, payload);
      } else {
        await kitchenItemsAPI.create(payload);
      }
      toast.success(isEdit ? 'Item updated' : 'Item created');
      onSave();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Save failed');
    }
    setSaving(false);
  };

  const isPurchased = form.item_type === 'purchased';
  const isProduced = form.item_type === 'produced';

  const tabs = [
    { key: 'basic', label: 'Basics' },
    ...(isPurchased ? [{ key: 'purchasing', label: 'Purchasing' }] : []),
    ...(!isPurchased ? [{ key: 'production', label: 'Production' }] : []),
    { key: 'inventory', label: 'Inventory' },
  ];

  return (
    <Modal title={isEdit ? `Edit: ${item.name}` : 'New Kitchen Item'} onClose={onClose} size="lg">
      {/* Type selector */}
      {!isEdit && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          {ITEM_TYPES.map(t => (
            <button key={t.value}
              className={`p-3 border rounded-lg text-left transition ${form.item_type === t.value ? 'border-blue-500 bg-blue-50' : 'hover:bg-gray-50'}`}
              onClick={() => setForm(f => ({ ...f, item_type: t.value }))}>
              <t.icon size={20} className="mb-1" />
              <div className="font-medium text-sm">{t.label}</div>
              <div className="text-xs text-gray-500">{t.desc}</div>
            </button>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b mb-4">
        {tabs.map(tab => (
          <button key={tab.key}
            className={`px-3 py-2 text-sm font-medium border-b-2 transition ${activeTab === tab.key ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            onClick={() => setActiveTab(tab.key)}>
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-3 max-h-96 overflow-y-auto">
        {activeTab === 'basic' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Name *</label>
                <input className="w-full border rounded px-3 py-2 text-sm" value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Category</label>
                <select className="w-full border rounded px-3 py-2 text-sm" value={form.category}
                  onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                  <option value="">Select...</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600">Description</label>
              <textarea className="w-full border rounded px-3 py-2 text-sm" rows={2} value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Unit</label>
                <input className="w-full border rounded px-3 py-2 text-sm" value={form.unit}
                  onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} placeholder="kg, L, each, portion" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Base Cost / Unit</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" step="0.01" value={form.cost_per_unit}
                  onChange={e => setForm(f => ({ ...f, cost_per_unit: e.target.value }))} />
              </div>
            </div>
          </>
        )}

        {activeTab === 'purchasing' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Supplier</label>
                <select className="w-full border rounded px-3 py-2 text-sm" value={form.supplier_id}
                  onChange={e => setForm(f => ({ ...f, supplier_id: e.target.value }))}>
                  <option value="">No supplier</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Lead Time (days)</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" value={form.lead_time_days}
                  onChange={e => setForm(f => ({ ...f, lead_time_days: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Barcode</label>
                <input className="w-full border rounded px-3 py-2 text-sm" value={form.barcode}
                  onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Cost per Unit ($)</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" step="0.01" value={form.cost_per_unit}
                  onChange={e => setForm(f => ({ ...f, cost_per_unit: e.target.value }))} />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <input type="checkbox" checked={form.track_expiry} onChange={e => setForm(f => ({ ...f, track_expiry: e.target.checked }))} />
              <label className="text-sm">Track expiry dates</label>
              {form.track_expiry && (
                <input className="border rounded px-2 py-1 text-sm w-24 ml-2" type="number" value={form.expiry_alert_days}
                  onChange={e => setForm(f => ({ ...f, expiry_alert_days: e.target.value }))} placeholder="Alert days" />
              )}
            </div>
          </>
        )}

        {activeTab === 'production' && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Yield Qty</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" step="0.1" value={form.yield_quantity}
                  onChange={e => setForm(f => ({ ...f, yield_quantity: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Yield Unit</label>
                <input className="w-full border rounded px-3 py-2 text-sm" value={form.yield_unit}
                  onChange={e => setForm(f => ({ ...f, yield_unit: e.target.value }))} placeholder="portion, L, kg" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Prep Time (min)</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" value={form.prep_time_mins}
                  onChange={e => setForm(f => ({ ...f, prep_time_mins: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Station</label>
                <select className="w-full border rounded px-3 py-2 text-sm" value={form.station_id}
                  onChange={e => setForm(f => ({ ...f, station_id: e.target.value }))}>
                  <option value="">None</option>
                  {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Difficulty</label>
                <select className="w-full border rounded px-3 py-2 text-sm" value={form.difficulty}
                  onChange={e => setForm(f => ({ ...f, difficulty: e.target.value }))}>
                  {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Shelf Life (hrs)</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" value={form.shelf_life_hours}
                  onChange={e => setForm(f => ({ ...f, shelf_life_hours: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600">Chef Notes</label>
              <textarea className="w-full border rounded px-3 py-2 text-sm" rows={2} value={form.chef_notes}
                onChange={e => setForm(f => ({ ...f, chef_notes: e.target.value }))} />
            </div>
          </>
        )}

        {activeTab === 'inventory' && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">On Hand</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" step="0.01" value={form.quantity_on_hand}
                  onChange={e => setForm(f => ({ ...f, quantity_on_hand: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">{isPurchased ? 'Min Threshold' : 'Par Level'}</label>
                <input className="w-full border rounded px-3 py-2 text-sm" type="number" step="0.1"
                  value={isPurchased ? form.min_threshold : form.par_level}
                  onChange={e => setForm(f => isPurchased ? { ...f, min_threshold: e.target.value } : { ...f, par_level: e.target.value })} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Unit</label>
                <input className="w-full border rounded px-3 py-2 text-sm" value={form.unit} disabled />
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 mt-4 pt-3 border-t">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : isEdit ? 'Update' : 'Create'}
        </Button>
      </div>
    </Modal>
  );
}

// ───────────────────────────── Detail Panel ─────────────────────────────
function ItemDetailPanel({ item, allItems, onClose, onRefresh }) {
  const [detail, setDetail] = useState(null);
  const [costData, setCostData] = useState(null);
  const [activeTab, setActiveTab] = useState('bom');

  const loadDetail = useCallback(async () => {
    try {
      const res = await kitchenItemsAPI.getById(item.id);
      setDetail(res.data);
      if (item.item_type !== 'purchased') {
        const costRes = await kitchenItemsAPI.getCost(item.id);
        setCostData(costRes.data);
      }
    } catch (err) { console.error(err); }
  }, [item.id, item.item_type]);

  useEffect(() => { loadDetail(); }, [loadDetail]);

  if (!detail) return <div className="p-4 text-gray-500">Loading...</div>;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between p-4 border-b">
        <div>
          <h3 className="font-bold text-lg">{detail.name}</h3>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            detail.item_type === 'purchased' ? 'bg-blue-100 text-blue-700' :
            detail.item_type === 'produced' ? 'bg-green-100 text-green-700' :
            'bg-purple-100 text-purple-700'
          }`}>
            {detail.item_type}
          </span>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-2 p-4">
        <div className="bg-gray-50 rounded p-2 text-center">
          <div className="text-xs text-gray-500">On Hand</div>
          <div className="font-bold">{(detail.quantity_on_hand || 0).toFixed(1)} {detail.unit}</div>
        </div>
        <div className="bg-gray-50 rounded p-2 text-center">
          <div className="text-xs text-gray-500">Cost/Unit</div>
          <div className="font-bold">${(detail.computed_cost_per_unit || detail.cost_per_unit || 0).toFixed(2)}</div>
        </div>
        <div className="bg-gray-50 rounded p-2 text-center">
          <div className="text-xs text-gray-500">{detail.item_type === 'purchased' ? 'Min Threshold' : 'Par Level'}</div>
          <div className="font-bold">{detail.item_type === 'purchased' ? detail.min_threshold : detail.par_level}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 px-4 border-b">
        {detail.item_type !== 'purchased' && (
          <button className={`px-3 py-2 text-xs font-medium border-b-2 ${activeTab === 'bom' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500'}`}
            onClick={() => setActiveTab('bom')}>BOM</button>
        )}
        <button className={`px-3 py-2 text-xs font-medium border-b-2 ${activeTab === 'used_in' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500'}`}
          onClick={() => setActiveTab('used_in')}>Used In</button>
        <button className={`px-3 py-2 text-xs font-medium border-b-2 ${activeTab === 'menu' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500'}`}
          onClick={() => setActiveTab('menu')}>Menu Items</button>
        {costData && (
          <button className={`px-3 py-2 text-xs font-medium border-b-2 ${activeTab === 'cost' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500'}`}
            onClick={() => setActiveTab('cost')}>Cost Breakdown</button>
        )}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'bom' && detail.item_type !== 'purchased' && (
          <BOMEditor parentId={detail.id} bom={detail.bom || []} allItems={allItems} onRefresh={loadDetail} />
        )}

        {activeTab === 'used_in' && (
          <div className="space-y-2">
            <h4 className="font-semibold text-sm mb-2">Used as component in:</h4>
            {(detail.usedIn || []).length === 0 ? (
              <p className="text-sm text-gray-400 italic">Not used as a component in any other item.</p>
            ) : (
              detail.usedIn.map(u => (
                <div key={u.parent_id} className="flex items-center justify-between py-1 text-sm">
                  <span>{u.parent_name} <span className="text-gray-400">({u.parent_type})</span></span>
                  <span className="text-gray-500">{u.quantity} {u.unit || ''}</span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'menu' && (
          <div className="space-y-2">
            <h4 className="font-semibold text-sm mb-2">Linked menu items:</h4>
            {(detail.menuItems || []).length === 0 ? (
              <p className="text-sm text-gray-400 italic">Not linked to any menu items.</p>
            ) : (
              detail.menuItems.map(m => (
                <div key={m.menu_item_id} className="flex items-center justify-between py-1 text-sm">
                  <span>{m.menu_item_name}</span>
                  <span className="text-gray-500">${m.menu_item_price} | qty: {m.quantity}</span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'cost' && costData && (
          <div className="space-y-3">
            <div className="flex justify-between font-semibold text-sm">
              <span>Total batch cost ({costData.yieldQuantity} yield)</span>
              <span>${costData.totalBatchCost}</span>
            </div>
            <div className="flex justify-between text-sm text-blue-600">
              <span>Cost per unit</span>
              <span>${costData.costPerUnit}</span>
            </div>
            <div className="border-t pt-2 space-y-1">
              {(costData.ingredients || []).map((ing, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span>{ing.name} <span className="text-gray-400">{ing.quantity} {ing.unit}</span></span>
                  <span>${ing.totalCost}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────────── Main Component ─────────────────────────────
export default function KitchenItemsManager() {
  const [items, setItems] = useState([]);
  const [stations, setStations] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = { is_active: 'true' };
      if (typeFilter) params.item_type = typeFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (search) params.search = search;
      const [itemsRes, stationsRes, suppliersRes] = await Promise.all([
        kitchenItemsAPI.getAll(params),
        kitchenStationsAPI.getAll().catch(() => ({ data: [] })),
        suppliersAPI ? api.get('/suppliers').catch(() => ({ data: [] })) : { data: [] }
      ]);
      setItems(itemsRes.data);
      setStations(stationsRes.data || []);
      setSuppliers(Array.isArray(suppliersRes.data) ? suppliersRes.data : []);
    } catch (err) {
      toast.error('Failed to load kitchen items');
    }
    setLoading(false);
  }, [typeFilter, categoryFilter, search]);

  useEffect(() => { loadItems(); }, [loadItems]);

  const handleDelete = async (id) => {
    if (!window.confirm('Archive this item?')) return;
    try {
      await kitchenItemsAPI.remove(id);
      toast.success('Item archived');
      loadItems();
      if (selectedItem?.id === id) setSelectedItem(null);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Delete failed');
    }
  };

  const handleRecalcCosts = async () => {
    try {
      await kitchenItemsAPI.recalculateAllCosts();
      toast.success('All costs recalculated');
      loadItems();
    } catch (err) {
      toast.error('Recalculation failed');
    }
  };

  const typeColor = (type) => {
    if (type === 'purchased') return 'bg-blue-100 text-blue-700';
    if (type === 'produced') return 'bg-green-100 text-green-700';
    return 'bg-purple-100 text-purple-700';
  };

  const stockStatus = (item) => {
    const threshold = item.item_type === 'purchased' ? item.min_threshold : item.par_level;
    if (!threshold) return null;
    const ratio = (item.quantity_on_hand || 0) / threshold;
    if (ratio <= 0.3) return 'critical';
    if (ratio <= 1) return 'low';
    return 'ok';
  };

  const stats = {
    total: items.length,
    purchased: items.filter(i => i.item_type === 'purchased').length,
    produced: items.filter(i => i.item_type === 'produced').length,
    phantom: items.filter(i => i.item_type === 'phantom').length,
    lowStock: items.filter(i => stockStatus(i) === 'low' || stockStatus(i) === 'critical').length,
  };

  return (
    <div className="p-6 flex gap-6 h-full">
      {/* Main list */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Kitchen Items</h2>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={handleRecalcCosts} title="Recalculate all costs">
              <RefreshCw size={16} />
            </Button>
            <Button onClick={() => { setEditItem(null); setShowEditor(true); }}>
              <Plus size={16} className="mr-1" /> New Item
            </Button>
          </div>
        </div>

        {/* Stats bar */}
        <div className="grid grid-cols-5 gap-2 mb-4">
          {[
            { label: 'Total', value: stats.total, color: 'bg-gray-100' },
            { label: 'Raw Materials', value: stats.purchased, color: 'bg-blue-50' },
            { label: 'Prep Items', value: stats.produced, color: 'bg-green-50' },
            { label: 'Assemblies', value: stats.phantom, color: 'bg-purple-50' },
            { label: 'Low Stock', value: stats.lowStock, color: stats.lowStock > 0 ? 'bg-red-50' : 'bg-gray-50' },
          ].map(s => (
            <div key={s.label} className={`${s.color} rounded-lg p-2 text-center`}>
              <div className="text-lg font-bold">{s.value}</div>
              <div className="text-xs text-gray-500">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex gap-2 mb-4">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
            <input className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
              placeholder="Search items..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="border rounded-lg px-3 py-2 text-sm" value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All Types</option>
            <option value="purchased">Raw Materials</option>
            <option value="produced">Prep Items</option>
            <option value="phantom">Assemblies</option>
          </select>
          <select className="border rounded-lg px-3 py-2 text-sm" value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}>
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Items table */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="text-center text-gray-500 py-8">Loading...</div>
          ) : items.length === 0 ? (
            <div className="text-center text-gray-400 py-8">
              <Box size={48} className="mx-auto mb-2 opacity-50" />
              <p>No kitchen items found. Create your first item to get started.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Name</th>
                  <th className="text-left px-3 py-2 font-medium">Type</th>
                  <th className="text-right px-3 py-2 font-medium">On Hand</th>
                  <th className="text-right px-3 py-2 font-medium">Cost/Unit</th>
                  <th className="text-left px-3 py-2 font-medium">Station</th>
                  <th className="text-center px-3 py-2 font-medium">Status</th>
                  <th className="text-right px-3 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map(item => {
                  const status = stockStatus(item);
                  return (
                    <tr key={item.id}
                      className={`hover:bg-gray-50 cursor-pointer ${selectedItem?.id === item.id ? 'bg-blue-50' : ''}`}
                      onClick={() => setSelectedItem(item)}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{item.name}</div>
                        {item.category && <div className="text-xs text-gray-400">{typeof item.category === 'object' ? item.category.name : item.category}</div>}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${typeColor(item.item_type)}`}>
                          {item.item_type === 'purchased' ? 'Raw' : item.item_type === 'produced' ? 'Prep' : 'Asm'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">{(item.quantity_on_hand || 0).toFixed(1)} {item.unit}</td>
                      <td className="px-3 py-2 text-right">${(item.computed_cost_per_unit || item.cost_per_unit || 0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-xs">{item.station_name || '-'}</td>
                      <td className="px-3 py-2 text-center">
                        {status === 'critical' && <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700">Critical</span>}
                        {status === 'low' && <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">Low</span>}
                        {status === 'ok' && <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700">OK</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                          <button className="p-1 hover:bg-gray-100 rounded" onClick={() => { setEditItem(item); setShowEditor(true); }}>
                            <Edit2 size={14} />
                          </button>
                          <button className="p-1 hover:bg-red-50 rounded text-red-400" onClick={() => handleDelete(item.id)}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Detail panel */}
      {selectedItem && (
        <div className="w-96 border-l bg-white flex-shrink-0">
          <ItemDetailPanel
            item={selectedItem}
            allItems={items}
            onClose={() => setSelectedItem(null)}
            onRefresh={() => { loadItems(); setSelectedItem(prev => prev); }}
          />
        </div>
      )}

      {/* Editor modal */}
      {showEditor && (
        <ItemEditorModal
          item={editItem}
          stations={stations}
          suppliers={suppliers}
          allItems={items}
          onSave={() => { setShowEditor(false); loadItems(); }}
          onClose={() => setShowEditor(false)}
        />
      )}
    </div>
  );
}
