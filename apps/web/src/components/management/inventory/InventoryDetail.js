import React, { useState, useEffect, useCallback } from 'react';
import {
  Package, ChefHat, Layers, ArrowUpDown, Trash2, ShoppingCart, ClipboardList,
  History, Link2, TrendingDown, DollarSign, AlertTriangle, Edit2, Calendar
} from 'lucide-react';
import ParScheduleEditor from './ParScheduleEditor';
import { kitchenItemsAPI } from '../../../api';
import { PanelTabs } from '../DetailPanel';
import InlineEdit from '../InlineEdit';
import BOMEditor from './BOMEditor';
import Button from '../../ui/Button';
import Badge from '../../ui/Badge';
import { toast } from 'react-hot-toast';

const TYPE_CONFIG = {
  purchased: { icon: Package, label: 'Raw Material', bg: 'bg-blue-50', text: 'text-blue-700' },
  produced:  { icon: ChefHat, label: 'Prep Item', bg: 'bg-green-50', text: 'text-green-700' },
  phantom:   { icon: Layers, label: 'Assembly', bg: 'bg-purple-50', text: 'text-purple-700' },
};

export default function InventoryDetail({ itemId, allItems, onRefresh }) {
  const [item, setItem] = useState(null);
  const [costData, setCostData] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [adjusting, setAdjusting] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ qty: '', reason: 'adjustment', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await kitchenItemsAPI.getById(itemId);
      setItem(res.data);

      if (res.data.item_type !== 'purchased') {
        const costRes = await kitchenItemsAPI.getCost(itemId);
        setCostData(costRes.data);
      } else {
        setCostData(null);
      }
    } catch (err) {
      toast.error('Failed to load item details');
    }
    setLoading(false);
  }, [itemId]);

  useEffect(() => { load(); setActiveTab('overview'); }, [load]);

  const loadTransactions = useCallback(async () => {
    try {
      const res = await kitchenItemsAPI.getTransactions(itemId, { limit: 20 });
      setTransactions(res.data);
    } catch (e) { setTransactions([]); }
  }, [itemId]);

  useEffect(() => { if (activeTab === 'transactions') loadTransactions(); }, [activeTab, loadTransactions]);

  const updateField = async (field, value) => {
    try {
      await kitchenItemsAPI.update(itemId, { [field]: value });
      load();
      onRefresh();
      toast.success('Updated');
    } catch (err) {
      toast.error('Update failed');
    }
  };

  const handleAdjust = async () => {
    if (!adjustForm.qty) return;
    try {
      await kitchenItemsAPI.adjust(itemId, {
        quantity_change: parseFloat(adjustForm.qty),
        transaction_type: adjustForm.reason,
        notes: adjustForm.notes,
        version: item.version,
      });
      setAdjusting(false);
      setAdjustForm({ qty: '', reason: 'adjustment', notes: '' });
      load();
      onRefresh();
      toast.success('Stock adjusted');
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error('This item was updated by someone else. Refreshing...');
        load();
        return;
      }
      if (err.response?.status === 422 && err.response?.data?.error === 'insufficient_stock') {
        const { available, requested } = err.response.data;
        toast.error(`Insufficient stock: ${available} available, ${requested} requested`);
        return;
      }
      toast.error('Adjustment failed');
    }
  };

  const handlePrep = async () => {
    const qty = prompt('How many units to prep?');
    if (!qty || isNaN(qty)) return;
    try {
      await kitchenItemsAPI.completePrepProduction(itemId, { quantity: parseFloat(qty) });
      load();
      onRefresh();
      toast.success(`Prepped ${qty} units`);
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error('Item was updated by someone else. Please refresh and try again.');
        load();
        return;
      }
      if (err.response?.status === 422) {
        const shortages = err.response?.data?.shortages;
        if (shortages?.length) {
          const shortageList = shortages.map(s => `${s.name}: need ${s.needed}, have ${s.available}`).join(', ');
          toast.error(`Insufficient materials: ${shortageList}`);
        } else {
          toast.error(err.response?.data?.message || 'Insufficient materials for prep');
        }
        return;
      }
      toast.error(err.response?.data?.error || 'Prep failed');
    }
  };

  if (loading || !item) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full" /></div>;
  }

  const type = TYPE_CONFIG[item.item_type] || TYPE_CONFIG.purchased;
  const threshold = item.item_type === 'purchased' ? item.min_threshold : item.par_level;
  const qty = item.quantity_on_hand || 0;
  const statusRatio = threshold > 0 ? qty / threshold : 1;

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Edit2 },
    ...(item.item_type !== 'purchased' ? [{ id: 'bom', label: 'Recipe / BOM', icon: ClipboardList, count: item.bom?.length }] : []),
    ...(item.item_type !== 'purchased' ? [{ id: 'par_schedule', label: 'Par Schedule', icon: Calendar }] : []),
    { id: 'transactions', label: 'History', icon: History },
    { id: 'where_used', label: 'Where Used', icon: Link2, count: (item.menuItems?.length || 0) + (item.usedIn?.length || 0) },
    ...(item.item_type === 'purchased' ? [{ id: 'purchasing', label: 'Purchasing', icon: ShoppingCart }] : []),
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-5 py-4 border-b">
        <div className="flex items-start gap-3">
          <span className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${type.bg}`}>
            <type.icon size={20} className={type.text} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-gray-900">{item.name}</h3>
            <div className="flex items-center gap-2 mt-1">
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${type.bg} ${type.text}`}>{type.label}</span>
              {item.category && <span className="text-[11px] text-gray-400">{typeof item.category === 'object' ? item.category.name : item.category}</span>}
              {item.station_name && <span className="text-[11px] text-gray-400">· {item.station_name}</span>}
            </div>
          </div>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-3 gap-2 mt-3">
          <div className="bg-gray-50 rounded-lg p-2 text-center">
            <div className="text-[10px] text-gray-500 uppercase tracking-wider">On Hand</div>
            <div className={`text-lg font-bold ${statusRatio <= 0.3 ? 'text-red-600' : statusRatio <= 1 ? 'text-amber-600' : 'text-gray-900'}`}>
              {qty.toFixed(qty % 1 ? 1 : 0)}
            </div>
            <div className="text-[10px] text-gray-400">{item.unit}</div>
          </div>
          <div className="bg-gray-50 rounded-lg p-2 text-center">
            <div className="text-[10px] text-gray-500 uppercase tracking-wider">Cost/Unit</div>
            <div className="text-lg font-bold text-gray-900">
              ${(item.computed_cost_per_unit || item.cost_per_unit || 0).toFixed(2)}
            </div>
          </div>
          <div className="bg-gray-50 rounded-lg p-2 text-center">
            <div className="text-[10px] text-gray-500 uppercase tracking-wider">{item.item_type === 'purchased' ? 'Min Threshold' : 'Par Level'}</div>
            <div className="text-lg font-bold text-gray-900">{threshold || '—'}</div>
          </div>
        </div>

        {/* Quick actions */}
        <div className="flex gap-1.5 mt-3">
          <Button size="sm" variant="ghost" onClick={() => setAdjusting(!adjusting)}>
            <ArrowUpDown size={13} className="mr-1" /> Adjust
          </Button>
          {item.item_type === 'produced' && (
            <Button size="sm" variant="ghost" onClick={handlePrep}>
              <ChefHat size={13} className="mr-1" /> Prep
            </Button>
          )}
        </div>

        {/* Inline adjust form */}
        {adjusting && (
          <div className="mt-2 p-3 bg-gray-50 rounded-lg border space-y-2" style={{ animation: 'scaleIn 0.15s ease-out' }}>
            <div className="flex gap-2">
              <input type="number" step="0.01" placeholder="+/- quantity" value={adjustForm.qty}
                onChange={e => setAdjustForm(f => ({ ...f, qty: e.target.value }))}
                className="flex-1 text-sm border rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30" />
              <select value={adjustForm.reason} onChange={e => setAdjustForm(f => ({ ...f, reason: e.target.value }))}
                className="text-sm border rounded px-2 py-1.5">
                <option value="adjustment">Adjustment</option>
                <option value="restock">Restock</option>
                <option value="waste">Waste</option>
                <option value="damaged">Damaged</option>
                <option value="expired">Expired</option>
                <option value="correction">Correction</option>
              </select>
            </div>
            <input placeholder="Notes (optional)" value={adjustForm.notes}
              onChange={e => setAdjustForm(f => ({ ...f, notes: e.target.value }))}
              className="w-full text-sm border rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30" />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setAdjusting(false)}>Cancel</Button>
              <Button size="sm" onClick={handleAdjust}>Apply</Button>
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <PanelTabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-5">
        {activeTab === 'overview' && (
          <div className="space-y-4">
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider">Name</label>
                <InlineEdit value={item.name} onSave={v => updateField('name', v)} />
              </div>
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider">Description</label>
                <InlineEdit value={item.description || ''} type="textarea" onSave={v => updateField('description', v)} placeholder="Add a description..." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-gray-500 uppercase tracking-wider">Unit</label>
                  <InlineEdit value={item.unit} onSave={v => updateField('unit', v)} />
                </div>
                <div>
                  <label className="text-[11px] text-gray-500 uppercase tracking-wider">Category</label>
                  <InlineEdit value={typeof item.category === 'object' ? item.category.name : (item.category || '')} onSave={v => updateField('category', v)} placeholder="e.g. Produce" />
                </div>
              </div>
              {item.item_type === 'purchased' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-gray-500 uppercase tracking-wider">Cost per Unit</label>
                    <InlineEdit value={item.cost_per_unit || 0} type="number" prefix="$" onSave={v => updateField('cost_per_unit', v)} />
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-500 uppercase tracking-wider">Min Threshold</label>
                    <InlineEdit value={item.min_threshold || 0} type="number" onSave={v => updateField('min_threshold', v)} />
                  </div>
                </div>
              )}
              {item.item_type === 'produced' && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] text-gray-500 uppercase tracking-wider">Yield Qty</label>
                      <InlineEdit value={item.yield_quantity || 1} type="number" onSave={v => updateField('yield_quantity', v)} />
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-500 uppercase tracking-wider">Prep Time</label>
                      <InlineEdit value={item.prep_time_mins || ''} type="number" suffix=" min" onSave={v => updateField('prep_time_mins', v)} />
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-500 uppercase tracking-wider">Par Level</label>
                      <InlineEdit value={item.par_level || 0} type="number" onSave={v => updateField('par_level', v)} />
                    </div>
                  </div>
                  {item.chef_notes && (
                    <div>
                      <label className="text-[11px] text-gray-500 uppercase tracking-wider">Chef Notes</label>
                      <p className="text-sm text-gray-700 mt-0.5 italic">{item.chef_notes}</p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Cost breakdown for produced items */}
            {costData && (
              <div className="mt-4 p-3 bg-green-50 rounded-lg border border-green-200">
                <div className="flex justify-between text-sm font-semibold">
                  <span>Computed Cost per Unit</span>
                  <span className="text-green-700">${costData.costPerUnit}</span>
                </div>
                {costData.ingredients?.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {costData.ingredients.map((ing, i) => (
                      <div key={i} className="flex justify-between text-xs text-gray-600">
                        <span>{ing.name} ({ing.quantity} {ing.unit})</span>
                        <span>${ing.totalCost}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'bom' && item.item_type !== 'purchased' && (
          <BOMEditor
            parentId={item.id}
            bom={item.bom || []}
            allItems={allItems}
            onRefresh={load}
          />
        )}

        {activeTab === 'par_schedule' && item.item_type !== 'purchased' && (
          <ParScheduleEditor
            kitchenItemId={item.id}
            basePar={item.par_level || 0}
            unit={item.unit || 'portion'}
            onUpdated={load}
          />
        )}

        {activeTab === 'transactions' && (
          <div className="space-y-1">
            {transactions.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-6">No transactions yet.</p>
            ) : transactions.map(tx => (
              <div key={tx.id} className="flex items-center gap-2 py-2 border-b text-sm">
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${tx.quantity_change > 0 ? 'bg-green-400' : 'bg-red-400'}`} />
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{tx.quantity_change > 0 ? '+' : ''}{tx.quantity_change}</span>
                  <span className="text-gray-400 ml-1.5">{tx.transaction_type}</span>
                  {tx.notes && <span className="text-gray-400 ml-1.5 text-xs">— {tx.notes}</span>}
                </div>
                <span className="text-[11px] text-gray-400 flex-shrink-0">
                  {new Date(tx.created_at).toLocaleDateString()} {new Date(tx.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'where_used' && (
          <div className="space-y-4">
            {/* Menu items using this */}
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Menu Items</h4>
              {(item.menuItems || []).length === 0 ? (
                <p className="text-xs text-gray-400 italic">Not linked to any menu items.</p>
              ) : item.menuItems.map(m => (
                <div key={m.menu_item_id} className="flex items-center justify-between py-1.5 text-sm border-b">
                  <span className="font-medium">{m.menu_item_name}</span>
                  <span className="text-gray-400">qty: {m.quantity} · ${m.menu_item_price}</span>
                </div>
              ))}
            </div>

            {/* Parent BOMs using this as component */}
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Used as Component In</h4>
              {(item.usedIn || []).length === 0 ? (
                <p className="text-xs text-gray-400 italic">Not used as a component in other items.</p>
              ) : item.usedIn.map(u => (
                <div key={u.parent_id} className="flex items-center justify-between py-1.5 text-sm border-b">
                  <span className="font-medium">{u.parent_name}</span>
                  <span className="text-gray-400">{u.quantity} {u.unit || ''} per batch</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'purchasing' && item.item_type === 'purchased' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider">Supplier</label>
                <p className="text-sm font-medium">{item.supplier_name || 'Not assigned'}</p>
              </div>
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider">Lead Time</label>
                <InlineEdit value={item.lead_time_days || 7} type="number" suffix=" days" onSave={v => updateField('lead_time_days', v)} />
              </div>
            </div>
            {item.barcode && (
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider">Barcode</label>
                <p className="text-sm font-mono">{item.barcode}</p>
              </div>
            )}
            <Button size="sm" variant="secondary" className="w-full">
              <ShoppingCart size={14} className="mr-1" /> Create Purchase Order
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
