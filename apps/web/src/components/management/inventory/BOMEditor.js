import React, { useState } from 'react';
import { Plus, X, Trash2, Package, ChefHat, Layers, AlertTriangle } from 'lucide-react';
import SearchCombobox from '../SearchCombobox';
import Button from '../../ui/Button';
import { kitchenItemsAPI } from '../../../api';
import { toast } from 'react-hot-toast';

/**
 * Bill of Materials editor — add/remove child components with quantities and waste factors.
 * Extracted from KitchenItemsManager for reuse in the unified inventory detail panel.
 */
export default function BOMEditor({ parentId, bom = [], allItems = [], onRefresh, compact = false }) {
  const [adding, setAdding] = useState(false);
  const [newEntry, setNewEntry] = useState({ child_id: null, quantity: '', unit: '', waste_factor: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const typeIcon = (type) => {
    if (type === 'purchased') return <Package size={13} className="text-blue-500" />;
    if (type === 'produced') return <ChefHat size={13} className="text-green-500" />;
    return <Layers size={13} className="text-purple-500" />;
  };

  const handleAdd = async () => {
    if (!newEntry.child_id || !newEntry.quantity) return toast.error('Select item and enter quantity');
    setSaving(true);
    try {
      await kitchenItemsAPI.addBOM(parentId, {
        child_id: newEntry.child_id,
        quantity: parseFloat(newEntry.quantity),
        unit: newEntry.unit || null,
        waste_factor: newEntry.waste_factor ? parseFloat(newEntry.waste_factor) / 100 : 0,
        notes: newEntry.notes || null,
      });
      setNewEntry({ child_id: null, quantity: '', unit: '', waste_factor: '', notes: '' });
      setAdding(false);
      onRefresh();
      toast.success('Component added');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add component');
    }
    setSaving(false);
  };

  const handleRemove = async (childId, childName) => {
    if (!window.confirm(`Remove ${childName} from this recipe?`)) return;
    try {
      await kitchenItemsAPI.removeBOM(parentId, childId);
      onRefresh();
      toast.success('Component removed');
    } catch (err) {
      toast.error('Failed to remove');
    }
  };

  const totalCost = bom.reduce((sum, b) => {
    const cost = b.child_computed_cost || b.child_cost || 0;
    return sum + cost * b.quantity * (1 + (b.waste_factor || 0));
  }, 0);

  const existingChildIds = bom.map(b => b.child_id);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Bill of Materials</h4>
          {bom.length > 0 && (
            <p className="text-xs text-gray-400 mt-0.5">
              {bom.length} component{bom.length !== 1 ? 's' : ''} · Total: ${totalCost.toFixed(2)}
            </p>
          )}
        </div>
        {!adding && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            <Plus size={14} className="mr-1" /> Add
          </Button>
        )}
      </div>

      {/* Add new component form */}
      {adding && (
        <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-2" style={{ animation: 'scaleIn 0.15s ease-out' }}>
          <SearchCombobox
            items={allItems}
            value={newEntry.child_id}
            onChange={(item) => setNewEntry(f => ({ ...f, child_id: item?.id || null, unit: item?.unit || '' }))}
            placeholder="Search for an ingredient or sub-recipe..."
            excludeIds={[parentId, ...existingChildIds]}
          />
          <div className="flex gap-2">
            <input type="number" step="0.001" placeholder="Qty *" value={newEntry.quantity}
              onChange={e => setNewEntry(f => ({ ...f, quantity: e.target.value }))}
              className="flex-1 text-sm border rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30" />
            <input placeholder="Unit" value={newEntry.unit}
              onChange={e => setNewEntry(f => ({ ...f, unit: e.target.value }))}
              className="w-20 text-sm border rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30" />
            <input type="number" step="1" placeholder="Waste %" value={newEntry.waste_factor}
              onChange={e => setNewEntry(f => ({ ...f, waste_factor: e.target.value }))}
              className="w-20 text-sm border rounded px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30" />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setAdding(false); setNewEntry({ child_id: null, quantity: '', unit: '', waste_factor: '', notes: '' }); }}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAdd} disabled={saving}>
              {saving ? 'Adding...' : 'Add Component'}
            </Button>
          </div>
        </div>
      )}

      {/* BOM list */}
      {bom.length === 0 && !adding ? (
        <div className="text-center py-6 text-gray-400">
          <AlertTriangle size={20} className="mx-auto mb-1 opacity-50" />
          <p className="text-xs">No components yet. Add ingredients to build this recipe.</p>
        </div>
      ) : (
        <div className="divide-y">
          {bom.map(entry => {
            const cost = (entry.child_computed_cost || entry.child_cost || 0) * entry.quantity * (1 + (entry.waste_factor || 0));
            return (
              <div key={entry.child_id} className="py-2 flex items-center gap-2 group hover:bg-gray-50 -mx-1 px-1 rounded transition-colors">
                <span className="flex-shrink-0">{typeIcon(entry.child_type)}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-gray-900 truncate">{entry.child_name}</div>
                  <div className="text-[11px] text-gray-400">
                    {entry.quantity} {entry.unit || entry.child_unit}
                    {entry.waste_factor > 0 && (
                      <span className="text-orange-500 ml-1">(+{(entry.waste_factor * 100).toFixed(0)}% waste)</span>
                    )}
                  </div>
                </div>
                <span className="text-xs text-gray-500 tabular-nums">${cost.toFixed(2)}</span>
                <button
                  onClick={() => handleRemove(entry.child_id, entry.child_name)}
                  className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-red-50 text-gray-300 hover:text-red-500 transition-all">
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Cost summary */}
      {bom.length > 0 && (
        <div className="flex justify-between items-center pt-2 border-t text-xs">
          <span className="text-gray-500 font-medium">Total material cost</span>
          <span className="font-semibold text-gray-900">${totalCost.toFixed(2)}</span>
        </div>
      )}
    </div>
  );
}
