import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardCheck, Plus, CheckCircle, XCircle } from 'lucide-react';
import { inventoryCountsAPI } from '../../../api';
import Button from '../../ui/Button';
import { toast } from 'react-hot-toast';

const STATUS_CONFIG = {
  draft:           { label: 'Draft',          bg: 'bg-gray-100',   text: 'text-gray-600' },
  in_progress:     { label: 'In Progress',    bg: 'bg-blue-100',   text: 'text-blue-700' },
  pending_review:  { label: 'Pending Review', bg: 'bg-amber-100',  text: 'text-amber-700' },
  approved:        { label: 'Approved',       bg: 'bg-green-100',  text: 'text-green-700' },
  rejected:        { label: 'Rejected',       bg: 'bg-red-100',    text: 'text-red-700' },
};

export default function ReconciliationPanel() {
  const [counts, setCounts] = useState([]);
  const [selectedCount, setSelectedCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ scope_type: 'all', scope_value: '', notes: '' });

  const loadCounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryCountsAPI.getAll();
      setCounts(res.data);
    } catch (err) {
      toast.error('Failed to load count sessions');
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadCounts(); }, [loadCounts]);

  const loadCountDetail = async (id) => {
    try {
      const res = await inventoryCountsAPI.getById(id);
      setSelectedCount(res.data);
    } catch (err) {
      toast.error('Failed to load count details');
    }
  };

  const handleCreate = async () => {
    try {
      const res = await inventoryCountsAPI.create(createForm);
      toast.success('Count session created');
      setCreating(false);
      setCreateForm({ scope_type: 'all', scope_value: '', notes: '' });
      loadCounts();
      loadCountDetail(res.data.id);
    } catch (err) {
      toast.error('Failed to create count session');
    }
  };

  const handleSubmitCounts = async () => {
    if (!selectedCount) return;
    const lines = selectedCount.lines
      .filter(l => l._counted !== undefined && l._counted !== '')
      .map(l => ({
        kitchen_item_id: l.kitchen_item_id,
        counted_quantity: parseFloat(l._counted),
        notes: l._notes || '',
      }));

    if (lines.length === 0) {
      toast.error('Enter at least one count');
      return;
    }

    try {
      await inventoryCountsAPI.submitLines(selectedCount.id, lines);
      toast.success(`${lines.length} counts submitted`);
      loadCountDetail(selectedCount.id);
      loadCounts();
    } catch (err) {
      toast.error('Failed to submit counts');
    }
  };

  const handleApprove = async () => {
    if (!selectedCount) return;
    if (!window.confirm('Apply all counted quantities to inventory? This cannot be undone.')) return;
    try {
      const res = await inventoryCountsAPI.approve(selectedCount.id);
      toast.success(`Reconciliation applied: ${res.data.adjustedCount} items adjusted`);
      loadCountDetail(selectedCount.id);
      loadCounts();
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error('Some items were modified during approval. Refresh and try again.');
        loadCountDetail(selectedCount.id);
        return;
      }
      toast.error('Approval failed');
    }
  };

  const handleReject = async () => {
    const reason = prompt('Rejection reason:');
    if (!reason) return;
    try {
      await inventoryCountsAPI.reject(selectedCount.id, reason);
      toast.success('Count rejected');
      loadCountDetail(selectedCount.id);
      loadCounts();
    } catch (err) {
      toast.error('Rejection failed');
    }
  };

  const updateLineCount = (kitchenItemId, value) => {
    setSelectedCount(prev => ({
      ...prev,
      lines: prev.lines.map(l =>
        l.kitchen_item_id === kitchenItemId ? { ...l, _counted: value } : l
      ),
    }));
  };

  const getVarianceColor = (variancePct) => {
    if (variancePct == null) return '';
    const abs = Math.abs(variancePct);
    if (abs === 0) return 'bg-green-50';
    if (abs <= 5) return 'bg-amber-50';
    return 'bg-red-50';
  };

  return (
    <div className="flex h-full">
      {/* Left: session list */}
      <div className="w-72 border-r flex flex-col">
        <div className="p-3 border-b flex items-center justify-between">
          <h3 className="text-sm font-bold">Count Sessions</h3>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus size={14} className="mr-1" /> New Count
          </Button>
        </div>

        {creating && (
          <div className="p-3 border-b bg-gray-50 space-y-2">
            <select value={createForm.scope_type} onChange={e => setCreateForm(f => ({ ...f, scope_type: e.target.value }))}
              className="w-full text-xs border rounded px-2 py-1.5">
              <option value="all">All Items</option>
              <option value="category">By Category</option>
              <option value="station">By Station</option>
            </select>
            {createForm.scope_type !== 'all' && (
              <input placeholder={`Enter ${createForm.scope_type}...`}
                className="w-full text-xs border rounded px-2 py-1.5"
                value={createForm.scope_value}
                onChange={e => setCreateForm(f => ({ ...f, scope_value: e.target.value }))} />
            )}
            <textarea placeholder="Notes (optional)" rows={2}
              className="w-full text-xs border rounded px-2 py-1.5"
              value={createForm.notes}
              onChange={e => setCreateForm(f => ({ ...f, notes: e.target.value }))} />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleCreate}>Start</Button>
              <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4 text-center text-xs text-gray-400">Loading...</div>
          ) : counts.length === 0 ? (
            <div className="p-4 text-center text-xs text-gray-400">No count sessions yet</div>
          ) : counts.map(c => {
            const status = STATUS_CONFIG[c.status] || STATUS_CONFIG.draft;
            return (
              <button key={c.id}
                onClick={() => loadCountDetail(c.id)}
                className={`w-full text-left px-3 py-2.5 border-b hover:bg-gray-50 transition-colors ${
                  selectedCount?.id === c.id ? 'bg-primary-50 border-l-2 border-l-primary-500' : ''
                }`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">Count #{c.id}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${status.bg} ${status.text}`}>
                    {status.label}
                  </span>
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {c.scope_type === 'all' ? 'All items' : `${c.scope_type}: ${c.scope_value}`}
                </div>
                <div className="text-[10px] text-gray-400">
                  {new Date(c.started_at).toLocaleDateString()} by {c.created_by_name || 'unknown'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: count detail */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {!selectedCount ? (
          <div className="flex-1 flex items-center justify-center text-gray-400">
            <div className="text-center">
              <ClipboardCheck size={40} className="mx-auto mb-2 text-gray-300" />
              <p className="text-sm">Select a count session</p>
            </div>
          </div>
        ) : (
          <>
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Count #{selectedCount.id}</h3>
                <div className="text-xs text-gray-500 mt-0.5">
                  {selectedCount.scope_type === 'all' ? 'All items' : `${selectedCount.scope_type}: ${selectedCount.scope_value}`}
                  {' '}&middot; {selectedCount.lines?.length || 0} items
                </div>
              </div>
              <div className="flex gap-2">
                {['in_progress', 'pending_review'].includes(selectedCount.status) && (
                  <Button size="sm" onClick={handleSubmitCounts}>
                    <CheckCircle size={14} className="mr-1" /> Submit Counts
                  </Button>
                )}
                {selectedCount.status === 'pending_review' && (
                  <>
                    <Button size="sm" variant="primary" onClick={handleApprove}>
                      Approve
                    </Button>
                    <Button size="sm" variant="ghost" onClick={handleReject}>
                      <XCircle size={14} className="mr-1" /> Reject
                    </Button>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium text-gray-600">Item</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">System Qty</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Adjustments</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Counted</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Variance</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Var %</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedCount.lines?.map(line => {
                    const isEditable = ['in_progress', 'pending_review'].includes(selectedCount.status);
                    const displayCounted = line.counted_quantity != null ? line.counted_quantity : (line._counted ?? '');

                    return (
                      <tr key={line.kitchen_item_id}
                        className={`border-b hover:bg-gray-50 ${getVarianceColor(line.variance_pct)}`}>
                        <td className="px-3 py-2">
                          <div className="font-medium">{line.name}</div>
                          <div className="text-gray-400">{line.unit} &middot; {typeof line.category === 'object' ? line.category?.name : line.category || 'Uncategorized'}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{line.system_quantity}</td>
                        <td className="px-3 py-2 text-right font-mono text-gray-400">
                          {(line.adjustments_during_count || 0) !== 0 ? (
                            <span className={line.adjustments_during_count > 0 ? 'text-green-600' : 'text-red-600'}>
                              {line.adjustments_during_count > 0 ? '+' : ''}{line.adjustments_during_count}
                            </span>
                          ) : '\u2014'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {isEditable ? (
                            <input type="number" step="any"
                              className="w-20 text-right border rounded px-1.5 py-0.5 text-xs"
                              value={line._counted !== undefined ? line._counted : (line.counted_quantity ?? '')}
                              onChange={e => updateLineCount(line.kitchen_item_id, e.target.value)}
                              placeholder="\u2014" />
                          ) : (
                            <span className="font-mono">{displayCounted || '\u2014'}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {line.variance != null ? (
                            <span className={line.variance > 0 ? 'text-green-600' : line.variance < 0 ? 'text-red-600' : ''}>
                              {line.variance > 0 ? '+' : ''}{line.variance}
                            </span>
                          ) : '\u2014'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {line.variance_pct != null ? (
                            <span className={Math.abs(line.variance_pct) > 10 ? 'text-red-600 font-bold' : ''}>
                              {line.variance_pct > 0 ? '+' : ''}{line.variance_pct}%
                            </span>
                          ) : '\u2014'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
