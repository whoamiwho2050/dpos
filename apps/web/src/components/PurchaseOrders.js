import React, { useState, useEffect, useCallback } from 'react';
import { purchaseOrdersAPI } from '../api';
import api from '../api';
import { ShoppingCart, Plus, ChevronLeft, Zap, Package, Check, X, Edit2 } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

const STATUS_PIPELINE = ['draft', 'pending_approval', 'approved', 'sent', 'received'];
const STATUS_LABELS = {
  draft:            'Draft',
  pending_approval: 'Pending Approval',
  approved:         'Approved',
  sent:             'Sent to Supplier',
  received:         'Received',
  cancelled:        'Cancelled',
};
const STATUS_COLORS = {
  draft:            'bg-gray-100 text-gray-600',
  pending_approval: 'bg-yellow-100 text-yellow-700',
  approved:         'bg-blue-100 text-blue-700',
  sent:             'bg-purple-100 text-purple-700',
  received:         'bg-green-100 text-green-700',
  cancelled:        'bg-red-100 text-red-600',
};

const NEXT_STATUS = {
  draft:            'pending_approval',
  pending_approval: 'approved',
  approved:         'sent',
  sent:             null, // receive handled separately
};

function NewPOModal({ suppliers, stockItems, onSave, onClose }) {
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [expectedDelivery, setExpectedDelivery] = useState('');
  const [items, setItems] = useState([{ stock_id: '', quantity_ordered: '', unit_price: '', notes: '' }]);
  const [saving, setSaving] = useState(false);

  const addItem = () => setItems(prev => [...prev, { stock_id: '', quantity_ordered: '', unit_price: '', notes: '' }]);
  const removeItem = (idx) => setItems(prev => prev.filter((_, i) => i !== idx));
  const updateItem = (idx, field, value) => setItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));

  const total = items.reduce((s, i) => s + ((parseFloat(i.quantity_ordered) || 0) * (parseFloat(i.unit_price) || 0)), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supplierId) return toast.error('Select a supplier');
    const validItems = items.filter(i => i.stock_id && i.quantity_ordered);
    if (!validItems.length) return toast.error('Add at least one item with quantity');
    setSaving(true);
    try {
      await purchaseOrdersAPI.create({
        supplier_id: parseInt(supplierId),
        notes: notes || null,
        expected_delivery: expectedDelivery || null,
        items: validItems.map(i => ({
          stock_id: parseInt(i.stock_id),
          quantity_ordered: parseFloat(i.quantity_ordered),
          unit_price: parseFloat(i.unit_price) || 0,
          notes: i.notes || null,
        })),
      });
      toast.success('Purchase order created');
      onSave();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create PO');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="New Purchase Order" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Supplier *</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={supplierId} onChange={e => setSupplierId(e.target.value)} required>
              <option value="">— select supplier —</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Expected Delivery</label>
            <input type="date" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={expectedDelivery} onChange={e => setExpectedDelivery(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-700">Order Items</h3>
            <button type="button" onClick={addItem}
              className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1">
              <Plus className="w-3 h-3" /> Add item
            </button>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select className="flex-1 text-sm border border-gray-200 rounded px-2 py-1.5"
                  value={item.stock_id} onChange={e => updateItem(idx, 'stock_id', e.target.value)}>
                  <option value="">— select stock item —</option>
                  {stockItems.map(s => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
                </select>
                <input type="number" min="0.01" step="0.01" placeholder="Qty"
                  className="w-20 text-sm border border-gray-200 rounded px-2 py-1.5"
                  value={item.quantity_ordered} onChange={e => updateItem(idx, 'quantity_ordered', e.target.value)} />
                <div className="relative w-24">
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">$</span>
                  <input type="number" min="0" step="0.01" placeholder="Price"
                    className="w-full text-sm border border-gray-200 rounded pl-5 pr-2 py-1.5"
                    value={item.unit_price} onChange={e => updateItem(idx, 'unit_price', e.target.value)} />
                </div>
                <button type="button" onClick={() => removeItem(idx)}
                  className="text-red-400 hover:text-red-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          {total > 0 && (
            <div className="text-right text-sm font-semibold text-gray-700 mt-2">
              Total: ${total.toFixed(2)}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create PO'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ReceiveModal({ po, onSave, onClose }) {
  const [receivedQtys, setReceivedQtys] = useState(
    () => Object.fromEntries((po.items || []).map(i => [i.id, i.quantity_ordered]))
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const items = (po.items || []).map(i => ({
        po_item_id: i.id,
        quantity_received: parseFloat(receivedQtys[i.id]) || 0,
      }));
      await purchaseOrdersAPI.receive(po.id, items);
      toast.success('Stock updated — items received');
      onSave();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to receive PO');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Receive: ${po.po_number}`} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">Enter the actual quantities received. Stock levels will be updated automatically.</p>
        <div className="space-y-3">
          {(po.items || []).map(item => (
            <div key={item.id} className="flex items-center justify-between gap-3 p-2 bg-gray-50 rounded-lg">
              <div className="flex-1">
                <span className="text-sm font-medium text-gray-900">{item.stock_name}</span>
                <span className="text-xs text-gray-400 ml-2">Ordered: {item.quantity_ordered} {item.unit}</span>
              </div>
              <input type="number" min="0" step="0.01"
                className="w-24 text-sm border border-gray-200 rounded px-2 py-1 text-right"
                value={receivedQtys[item.id] || ''}
                onChange={e => setReceivedQtys(prev => ({ ...prev, [item.id]: e.target.value }))} />
              <span className="text-xs text-gray-400">{item.unit}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Processing…' : 'Confirm Receipt'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function PODetail({ po: initialPo, onBack, onUpdate }) {
  const [po, setPo] = useState(initialPo);
  const [showReceive, setShowReceive] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    purchaseOrdersAPI.getById(initialPo.id)
      .then(res => setPo(res.data))
      .catch(() => {});
  }, [initialPo.id]);

  const handleStatusChange = async (newStatus) => {
    setUpdating(true);
    try {
      const res = await purchaseOrdersAPI.updateStatus(po.id, newStatus);
      toast.success(`Status updated to ${STATUS_LABELS[newStatus]}`);
      setPo(prev => ({ ...prev, ...res.data }));
      onUpdate();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update status');
    } finally {
      setUpdating(false);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Cancel this purchase order?')) return;
    setUpdating(true);
    try {
      await purchaseOrdersAPI.updateStatus(po.id, 'cancelled');
      toast.success('Purchase order cancelled');
      setPo(prev => ({ ...prev, status: 'cancelled' }));
      onUpdate();
    } catch {
      toast.error('Failed to cancel PO');
    } finally {
      setUpdating(false);
    }
  };

  const nextStatus = NEXT_STATUS[po.status];

  return (
    <div>
      <button onClick={onBack} className="text-sm text-blue-600 hover:text-blue-800 mb-3 flex items-center gap-1">
        <ChevronLeft className="w-4 h-4" /> Back to list
      </button>
      <Card>
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-gray-900">{po.po_number}</h2>
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[po.status]}`}>
                {STATUS_LABELS[po.status]}
              </span>
              {po.auto_generated === 1 && (
                <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Zap className="w-3 h-3" /> Auto-generated
                </span>
              )}
            </div>
            <div className="text-sm text-gray-500 mt-0.5">
              Supplier: <span className="font-medium text-gray-700">{po.supplier_name}</span>
              {po.expected_delivery && ` · Delivery: ${po.expected_delivery}`}
            </div>
          </div>
          <div className="text-right">
            <div className="text-lg font-bold text-gray-900">${parseFloat(po.total_amount || 0).toFixed(2)}</div>
            <div className="text-xs text-gray-400">{new Date(po.created_at).toLocaleDateString()}</div>
          </div>
        </div>

        {/* Items table */}
        <table className="w-full text-sm mb-4">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left pb-2 text-xs font-medium text-gray-500">Item</th>
              <th className="text-right pb-2 text-xs font-medium text-gray-500">Ordered</th>
              <th className="text-right pb-2 text-xs font-medium text-gray-500">Unit Price</th>
              <th className="text-right pb-2 text-xs font-medium text-gray-500">Total</th>
              {po.status === 'received' && (
                <th className="text-right pb-2 text-xs font-medium text-gray-500">Received</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {(po.items || []).map(item => (
              <tr key={item.id}>
                <td className="py-2 text-gray-900">{item.stock_name} <span className="text-gray-400">({item.unit})</span></td>
                <td className="py-2 text-right">{item.quantity_ordered}</td>
                <td className="py-2 text-right">${parseFloat(item.unit_price || 0).toFixed(2)}</td>
                <td className="py-2 text-right font-medium">
                  ${(item.quantity_ordered * item.unit_price).toFixed(2)}
                </td>
                {po.status === 'received' && (
                  <td className="py-2 text-right text-green-600">{item.quantity_received}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>

        {po.notes && (
          <p className="text-sm text-gray-500 mb-4">Notes: {po.notes}</p>
        )}

        {/* Actions */}
        {!['received', 'cancelled'].includes(po.status) && (
          <div className="flex items-center gap-2 pt-3 border-t">
            {nextStatus && (
              <Button onClick={() => handleStatusChange(nextStatus)} disabled={updating}
                className="flex items-center gap-2">
                <Check className="w-4 h-4" />
                {`Move to ${STATUS_LABELS[nextStatus]}`}
              </Button>
            )}
            {po.status === 'sent' && (
              <Button onClick={() => setShowReceive(true)} className="flex items-center gap-2">
                <Package className="w-4 h-4" /> Receive Stock
              </Button>
            )}
            {po.status !== 'cancelled' && (
              <Button variant="secondary" onClick={handleCancel} disabled={updating}
                className="text-red-600 border-red-200 hover:bg-red-50">
                Cancel PO
              </Button>
            )}
          </div>
        )}
      </Card>

      {showReceive && (
        <ReceiveModal
          po={po}
          onSave={() => { setShowReceive(false); purchaseOrdersAPI.getById(po.id).then(r => setPo(r.data)); onUpdate(); }}
          onClose={() => setShowReceive(false)}
        />
      )}
    </div>
  );
}

export default function PurchaseOrders() {
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedPO, setSelectedPO] = useState(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [autoDrafting, setAutoDrafting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      const [ordersRes, suppliersRes, stockRes] = await Promise.all([
        purchaseOrdersAPI.getAll(params),
        api.get('/suppliers', { params: { active: true } }),
        api.get('/stock'),
      ]);
      setOrders(ordersRes.data || []);
      setSuppliers(suppliersRes.data || []);
      setStockItems(Array.isArray(stockRes.data) ? stockRes.data : stockRes.data?.items || []);
    } catch {
      toast.error('Failed to load purchase orders');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  const handleAutoDraft = async () => {
    setAutoDrafting(true);
    try {
      const res = await purchaseOrdersAPI.autoDraft();
      if (res.data.created === 0) {
        toast.success('No items below reorder level — nothing to order');
      } else {
        toast.success(`Created ${res.data.created} draft PO${res.data.created !== 1 ? 's' : ''} for low-stock items`);
        load();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to auto-draft');
    } finally {
      setAutoDrafting(false);
    }
  };

  const statusCounts = STATUS_PIPELINE.reduce((acc, s) => {
    acc[s] = orders.filter(o => o.status === s).length;
    return acc;
  }, {});

  if (selectedPO) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <PODetail po={selectedPO} onBack={() => setSelectedPO(null)} onUpdate={load} />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <ShoppingCart className="w-7 h-7 text-indigo-500" />
          <h1 className="text-2xl font-bold text-gray-900">Purchase Orders</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleAutoDraft} disabled={autoDrafting}
            className="flex items-center gap-2">
            <Zap className={`w-4 h-4 ${autoDrafting ? 'animate-pulse' : ''}`} />
            {autoDrafting ? 'Checking…' : 'Auto-draft Low Stock'}
          </Button>
          <Button onClick={() => setShowNewModal(true)} className="flex items-center gap-2">
            <Plus className="w-4 h-4" /> New PO
          </Button>
        </div>
      </div>

      {/* Pipeline summary */}
      <div className="grid grid-cols-5 gap-2 mb-4">
        {STATUS_PIPELINE.map(status => (
          <button key={status} onClick={() => setStatusFilter(statusFilter === status ? '' : status)}
            className={`p-2 rounded-lg border text-center transition-colors ${
              statusFilter === status ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-gray-300'
            }`}>
            <div className="text-lg font-bold text-gray-900">{statusCounts[status]}</div>
            <div className="text-xs text-gray-500">{STATUS_LABELS[status]}</div>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40 text-gray-400">Loading…</div>
      ) : orders.length === 0 ? (
        <Card>
          <div className="text-center py-12 text-gray-400">
            <ShoppingCart className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">{statusFilter ? `No ${STATUS_LABELS[statusFilter]} orders` : 'No purchase orders yet'}</p>
            <p className="text-sm mt-1">
              Use "Auto-draft Low Stock" to create orders automatically, or click "New PO" to create manually.
            </p>
          </div>
        </Card>
      ) : (
        <div className="space-y-2">
          {orders.map(order => (
            <button key={order.id} onClick={() => setSelectedPO(order)} className="w-full text-left">
              <Card className="hover:shadow-md transition-shadow">
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-gray-900">{order.po_number}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[order.status]}`}>
                        {STATUS_LABELS[order.status]}
                      </span>
                      {order.auto_generated === 1 && (
                        <span className="text-xs text-purple-600 flex items-center gap-0.5">
                          <Zap className="w-3 h-3" /> Auto
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-gray-500 mt-0.5">
                      {order.supplier_name} · {order.item_count} item{order.item_count !== 1 ? 's' : ''}
                      {order.expected_delivery && ` · Delivery: ${order.expected_delivery}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-gray-900">${parseFloat(order.total_amount || 0).toFixed(2)}</div>
                    <div className="text-xs text-gray-400">{new Date(order.created_at).toLocaleDateString()}</div>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-gray-300 rotate-180" />
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}

      {showNewModal && (
        <NewPOModal
          suppliers={suppliers}
          stockItems={stockItems}
          onSave={() => { setShowNewModal(false); load(); }}
          onClose={() => setShowNewModal(false)}
        />
      )}
    </div>
  );
}
