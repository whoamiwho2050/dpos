import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search, Plus, Package, ChefHat, Layers, RefreshCw, Filter, BarChart3, AlertTriangle, SlidersHorizontal, ClipboardCheck
} from 'lucide-react';
import { kitchenItemsAPI, kitchenStationsAPI } from '../../../api';
import api from '../../../api';
import MasterDetailLayout from '../MasterDetailLayout';
import InventoryList from './InventoryList';
import InventoryDetail from './InventoryDetail';
import ReconciliationPanel from './ReconciliationPanel';
import Button from '../../ui/Button';
import { toast } from 'react-hot-toast';

const TYPE_FILTERS = [
  { value: '', label: 'All', icon: null },
  { value: 'purchased', label: 'Raw Materials', icon: Package },
  { value: 'produced', label: 'Prep Items', icon: ChefHat },
  { value: 'phantom', label: 'Assemblies', icon: Layers },
];

const STATUS_FILTERS = [
  { value: '', label: 'All Status' },
  { value: 'low', label: 'Low Stock' },
  { value: 'out', label: 'Out of Stock' },
];

export default function InventoryManager() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [items, setItems] = useState([]);
  const [allItems, setAllItems] = useState([]); // unfiltered for BOM editor combobox
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const selectedId = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;

  const [showCreate, setShowCreate] = useState(false);
  const [createType, setCreateType] = useState('purchased');
  const [showReconciliation, setShowReconciliation] = useState(false);

  const categories = [...new Set(items.map(i => i.category).filter(Boolean))].sort();

  const setSelectedId = (id) => {
    const params = new URLSearchParams(searchParams);
    if (id) params.set('id', id);
    else params.delete('id');
    setSearchParams(params, { replace: true });
  };

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = { is_active: 'true' };
      if (typeFilter) params.item_type = typeFilter;
      if (search) params.search = search;
      if (categoryFilter) params.category = categoryFilter;

      const [itemsRes, allRes, stationsRes] = await Promise.all([
        kitchenItemsAPI.getAll(params),
        kitchenItemsAPI.getAll({ is_active: 'true' }), // unfiltered for combobox
        kitchenStationsAPI.getAll().catch(() => ({ data: [] })),
      ]);

      let filtered = itemsRes.data;
      // Client-side status filter
      if (statusFilter === 'low') {
        filtered = filtered.filter(i => {
          const t = i.item_type === 'purchased' ? i.min_threshold : i.par_level;
          return t > 0 && i.quantity_on_hand > 0 && i.quantity_on_hand <= t;
        });
      } else if (statusFilter === 'out') {
        filtered = filtered.filter(i => (i.quantity_on_hand || 0) <= 0);
      }

      setItems(filtered);
      setAllItems(allRes.data);
      setStations(stationsRes.data || []);
    } catch (err) {
      toast.error('Failed to load inventory');
    }
    setLoading(false);
  }, [typeFilter, search, categoryFilter, statusFilter]);

  useEffect(() => { loadItems(); }, [loadItems]);

  // Debounce search
  const [searchDraft, setSearchDraft] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchDraft), 300);
    return () => clearTimeout(t);
  }, [searchDraft]);

  const stats = {
    total: allItems.length,
    raw: allItems.filter(i => i.item_type === 'purchased').length,
    prep: allItems.filter(i => i.item_type === 'produced').length,
    low: allItems.filter(i => {
      const t = i.item_type === 'purchased' ? i.min_threshold : i.par_level;
      return t > 0 && (i.quantity_on_hand || 0) <= t;
    }).length,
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

  const handleCreate = async (data) => {
    try {
      const res = await kitchenItemsAPI.create(data);
      toast.success('Item created');
      setShowCreate(false);
      loadItems();
      setSelectedId(res.data.id);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Create failed');
    }
  };

  // ─── Filter Bar ───
  const filterBar = (
    <div className="space-y-2">
      {/* Stats row */}
      <div className="flex items-center gap-3 text-xs text-gray-500">
        <span className="font-semibold text-gray-900 text-sm">{stats.total} Items</span>
        <span className="text-gray-300">|</span>
        <span>{stats.raw} raw</span>
        <span>{stats.prep} prep</span>
        {stats.low > 0 && <span className="text-amber-600 font-medium">{stats.low} low stock</span>}
        <div className="flex-1" />
        <button onClick={() => setShowReconciliation(!showReconciliation)}
          className={`p-1 hover:bg-gray-100 rounded ${showReconciliation ? 'bg-primary-50 text-primary-600' : ''}`}
          title="Inventory Reconciliation">
          <ClipboardCheck size={13} />
        </button>
        <button onClick={handleRecalcCosts} className="p-1 hover:bg-gray-100 rounded" title="Recalculate all costs">
          <RefreshCw size={13} />
        </button>
        <Button size="sm" onClick={() => setShowCreate(true)}>
          <Plus size={14} className="mr-1" /> New Item
        </Button>
      </div>

      {/* Search + type pills */}
      <div className="flex gap-2 items-center">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-2.5 top-2.5 text-gray-400" />
          <input
            className="w-full pl-8 pr-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/30 bg-white"
            placeholder="Search inventory..."
            value={searchDraft}
            onChange={e => setSearchDraft(e.target.value)} />
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`p-2 rounded-lg border transition-colors ${showFilters ? 'bg-primary-50 border-primary-300 text-primary-600' : 'hover:bg-gray-50'}`}>
          <SlidersHorizontal size={14} />
        </button>
      </div>

      {/* Type pills */}
      <div className="flex gap-1">
        {TYPE_FILTERS.map(f => (
          <button
            key={f.value}
            onClick={() => setTypeFilter(f.value)}
            className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors ${
              typeFilter === f.value
                ? 'bg-primary-100 text-primary-700 ring-1 ring-primary-300'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}>
            {f.icon && <f.icon size={11} className="inline mr-1 -mt-0.5" />}
            {f.label}
          </button>
        ))}
      </div>

      {/* Extended filters */}
      {showFilters && (
        <div className="flex gap-2 pt-1" style={{ animation: 'scaleIn 0.15s ease-out' }}>
          <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
            className="text-xs border rounded-lg px-2 py-1.5">
            <option value="">All Categories</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="text-xs border rounded-lg px-2 py-1.5">
            {STATUS_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
      )}
    </div>
  );

  // ─── Create drawer (simple inline form) ───
  const createDrawer = showCreate ? (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b">
        <h3 className="text-base font-bold">New Kitchen Item</h3>
        <p className="text-xs text-gray-500 mt-0.5">Choose a type and fill in the basics</p>
      </div>
      <div className="flex-1 overflow-y-auto p-5">
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { val: 'purchased', label: 'Raw Material', icon: Package, desc: 'From supplier', bg: 'bg-blue-50', border: 'border-blue-300' },
            { val: 'produced', label: 'Prep Item', icon: ChefHat, desc: 'Made in-house', bg: 'bg-green-50', border: 'border-green-300' },
            { val: 'phantom', label: 'Assembly', icon: Layers, desc: 'Pass-through', bg: 'bg-purple-50', border: 'border-purple-300' },
          ].map(t => (
            <button key={t.val}
              className={`p-2.5 border rounded-lg text-left transition-all ${createType === t.val ? `${t.bg} ${t.border} ring-1 ring-offset-1` : 'hover:bg-gray-50'}`}
              onClick={() => setCreateType(t.val)}>
              <t.icon size={16} className="mb-1" />
              <div className="text-xs font-semibold">{t.label}</div>
              <div className="text-[10px] text-gray-500">{t.desc}</div>
            </button>
          ))}
        </div>
        <CreateForm type={createType} onSave={handleCreate} onCancel={() => setShowCreate(false)} />
      </div>
    </div>
  ) : null;

  return (
    <div className="h-full">
      <MasterDetailLayout
        filterBar={filterBar}
        list={<InventoryList items={items} loading={loading} selectedId={selectedId} onSelect={setSelectedId} />}
        detail={
          showReconciliation ? <ReconciliationPanel /> :
          showCreate ? createDrawer :
          selectedId ? <InventoryDetail itemId={selectedId} allItems={allItems} onRefresh={loadItems} /> : null
        }
        emptyDetail={
          <div className="text-center">
            <Package size={40} className="mx-auto text-gray-300 mb-2" />
            <p className="text-sm text-gray-500">Select an item to view details</p>
            <p className="text-xs text-gray-400 mt-1">or create a new one</p>
          </div>
        }
      />
    </div>
  );
}

// ─── Minimal create form ───
function CreateForm({ type, onSave, onCancel }) {
  const [form, setForm] = useState({ name: '', unit: 'each', cost_per_unit: 0, quantity_on_hand: 0, category: '' });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!form.name.trim()) return toast.error('Name is required');
    setSaving(true);
    await onSave({ ...form, item_type: type });
    setSaving(false);
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="text-xs text-gray-500 font-medium">Name *</label>
        <input className="w-full text-sm border rounded-lg px-3 py-2 mt-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
          value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Flour, Tomato Sauce, Burger Assembly" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-gray-500 font-medium">Unit</label>
          <input className="w-full text-sm border rounded-lg px-3 py-2 mt-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
            value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} placeholder="kg, L, each" />
        </div>
        <div>
          <label className="text-xs text-gray-500 font-medium">Category</label>
          <input className="w-full text-sm border rounded-lg px-3 py-2 mt-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
            value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} placeholder="e.g. Produce" />
        </div>
      </div>
      {type === 'purchased' && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-gray-500 font-medium">Cost per Unit ($)</label>
            <input type="number" step="0.01" className="w-full text-sm border rounded-lg px-3 py-2 mt-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
              value={form.cost_per_unit} onChange={e => setForm(f => ({ ...f, cost_per_unit: e.target.value }))} />
          </div>
          <div>
            <label className="text-xs text-gray-500 font-medium">Initial Qty</label>
            <input type="number" step="0.1" className="w-full text-sm border rounded-lg px-3 py-2 mt-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
              value={form.quantity_on_hand} onChange={e => setForm(f => ({ ...f, quantity_on_hand: e.target.value }))} />
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button onClick={handleSubmit} disabled={saving}>{saving ? 'Creating...' : 'Create Item'}</Button>
      </div>
      <p className="text-[11px] text-gray-400">You can add BOM components, supplier details, and more after creation.</p>
    </div>
  );
}
