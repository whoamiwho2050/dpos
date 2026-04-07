import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import QRCode from 'qrcode';
import { Plus, User, X, Copy, Check, Loader, ExternalLink, DollarSign } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import { API_BASE_URL } from '../../config';

const SYM = '$';

// Render a QR code data URL into an <img>
function QRImg({ url, size = 120 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(url, { width: size, margin: 1 }).then(setSrc).catch(() => {});
  }, [url, size]);
  if (!src) return <div style={{ width: size, height: size }} className="bg-gray-100 rounded animate-pulse" />;
  return <img src={src} alt="QR code" width={size} height={size} className="rounded" />;
}

function CopyButton({ value }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button onClick={copy} className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 transition-colors">
      {copied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
      {copied ? 'Copied' : 'Copy link'}
    </button>
  );
}

/**
 * SplitBill — three modes: Equal | By Items | Custom
 * Props:
 *   order      { id, order_number, total_amount, items[] }
 *   items      order item rows
 *   onClose    () => void
 *   currencySymbol
 */
export default function SplitBill({ order, items = [], onClose, currencySymbol = SYM }) {
  const sym = currencySymbol;
  const total = parseFloat(order?.total_amount || 0);
  const orderId = order?.id;

  const [mode, setMode] = useState('equal'); // 'equal' | 'by_items' | 'custom'
  const [people, setPeople] = useState([
    { name: 'Person 1' },
    { name: 'Person 2' },
  ]);
  const [customAmounts, setCustomAmounts] = useState({ 0: '', 1: '' });
  // by_items: { [personIdx]: Set<order_item_id> }
  const [itemAssignments, setItemAssignments] = useState({});

  const [submitting, setSubmitting] = useState(false);
  const [splits, setSplits] = useState(null); // created splits from server
  const [error, setError] = useState('');

  // Build share URL for a split
  const shareUrl = (splitId) =>
    `${window.location.origin}/pay/${orderId}/${splitId}`;

  const addPerson = () => {
    const idx = people.length;
    setPeople((p) => [...p, { name: `Person ${idx + 1}` }]);
    setCustomAmounts((a) => ({ ...a, [idx]: '' }));
  };

  const removePerson = (idx) => {
    if (people.length <= 2) return;
    setPeople((p) => p.filter((_, i) => i !== idx));
    setCustomAmounts((a) => {
      const next = {};
      Object.entries(a).forEach(([k, v]) => {
        if (Number(k) < idx) next[k] = v;
        else if (Number(k) > idx) next[Number(k) - 1] = v;
      });
      return next;
    });
  };

  const updateName = (idx, name) => setPeople((p) => p.map((x, i) => i === idx ? { ...x, name } : x));

  // By-items toggle
  const toggleItemForPerson = (personIdx, itemId) => {
    setItemAssignments((prev) => {
      const current = new Set(prev[personIdx] || []);
      if (current.has(itemId)) current.delete(itemId);
      else current.add(itemId);
      return { ...prev, [personIdx]: current };
    });
  };

  // Custom mode: sum validation
  const customSum = Object.values(customAmounts).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  const customDiff = Math.abs(total - customSum);

  // Compute per-person total for by_items mode
  const itemTotal = (personIdx) =>
    items
      .filter((it) => (itemAssignments[personIdx] || new Set()).has(it.id))
      .reduce((s, it) => s + (it.price || 0) * (it.quantity || 1), 0);

  const handleConfirm = async () => {
    setError('');
    setSubmitting(true);
    try {
      let payload;
      if (mode === 'equal') {
        payload = {
          mode: 'equal',
          splits: people.map((p) => ({ person_name: p.name })),
        };
      } else if (mode === 'custom') {
        if (customDiff > 0.01) { setError(`Amounts must sum to ${sym}${total.toFixed(2)}`); setSubmitting(false); return; }
        payload = {
          mode: 'custom',
          splits: people.map((p, i) => ({ person_name: p.name, amount: parseFloat(customAmounts[i]) || 0 })),
        };
      } else {
        // by_items
        payload = {
          mode: 'by_items',
          splits: people.map((p, i) => ({
            person_name: p.name,
            amount: itemTotal(i),
            items: items
              .filter((it) => (itemAssignments[i] || new Set()).has(it.id))
              .map((it) => ({ order_item_id: it.id, quantity: it.quantity || 1 })),
          })),
        };
      }
      const { data } = await axios.post(`${API_BASE_URL}/public/orders/${orderId}/split-request`, payload);
      setSplits(data.splits);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create split. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── After splits created — show share links ──────────────────────────────
  if (splits) {
    return (
      <BottomSheet isOpen onClose={onClose} title="Share payment links" maxHeight="90vh">
        <div className="px-5 pb-6 space-y-4">
          <p className="text-sm text-gray-500">Each person can scan their QR or tap the link to pay their share.</p>
          {splits.map((split) => {
            const url = shareUrl(split.id);
            return (
              <div key={split.id} className="border border-gray-200 rounded-2xl p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-semibold text-gray-800">{split.person_name}</p>
                    <p className="text-xl font-bold text-primary-600">{sym}{parseFloat(split.total_amount).toFixed(2)}</p>
                  </div>
                  {split.status === 'paid'
                    ? <span className="text-xs font-bold text-green-700 bg-green-100 px-2 py-1 rounded-full">Paid ✓</span>
                    : <span className="text-xs font-bold text-yellow-700 bg-yellow-100 px-2 py-1 rounded-full">Pending</span>
                  }
                </div>
                <div className="flex items-center gap-4">
                  <QRImg url={url} size={100} />
                  <div className="flex-1 space-y-2">
                    <p className="text-xs text-gray-400 break-all">{url}</p>
                    <CopyButton value={url} />
                    <a href={url} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs text-primary-600 hover:underline">
                      Open <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
          <button onClick={onClose} className="w-full py-3 rounded-xl bg-gray-100 text-gray-700 font-semibold text-sm hover:bg-gray-200 transition-colors">
            Done
          </button>
        </div>
      </BottomSheet>
    );
  }

  // ── Split configuration ──────────────────────────────────────────────────
  return (
    <BottomSheet isOpen onClose={onClose} title="Split the bill" maxHeight="90vh">
      <div className="px-5 pb-4 space-y-4">
        {/* Mode tabs */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
          {[['equal', 'Equal'], ['by_items', 'By Items'], ['custom', 'Custom']].map(([key, label]) => (
            <button key={key} onClick={() => setMode(key)}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all ${mode === key ? 'bg-white shadow text-primary-700' : 'text-gray-500 hover:text-gray-700'}`}>
              {label}
            </button>
          ))}
        </div>

        {error && <p className="text-sm text-red-600 bg-red-50 p-3 rounded-xl">{error}</p>}

        {/* ── Equal mode ── */}
        {mode === 'equal' && (
          <div className="space-y-3">
            <p className="text-sm text-gray-500">
              Split {sym}{total.toFixed(2)} equally — {sym}{(total / people.length).toFixed(2)} each
            </p>
            {people.map((p, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                  <User size={14} className="text-primary-600" />
                </div>
                <input type="text" value={p.name} onChange={(e) => updateName(i, e.target.value)}
                  placeholder={`Person ${i + 1}`}
                  className="flex-1 px-3 py-2 border border-gray-200 rounded-xl text-sm focus:border-primary-400 focus:outline-none" />
                <span className="text-sm font-semibold text-gray-700 w-16 text-right">
                  {sym}{(total / people.length).toFixed(2)}
                </span>
                {people.length > 2 && (
                  <button onClick={() => removePerson(i)} className="text-gray-400 hover:text-red-500">
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── By Items mode ── */}
        {mode === 'by_items' && (
          <div className="space-y-3">
            <p className="text-sm text-gray-500">Tick items for each person.</p>
            {/* Person headers + per-person totals */}
            <div className="grid gap-1" style={{ gridTemplateColumns: `1fr repeat(${people.length}, 80px)` }}>
              <span className="text-xs font-semibold text-gray-400 uppercase">Item</span>
              {people.map((p, i) => (
                <div key={i} className="text-center">
                  <input type="text" value={p.name} onChange={(e) => updateName(i, e.target.value)}
                    className="w-full text-xs text-center border border-gray-200 rounded-lg px-1 py-1 focus:outline-none focus:border-primary-400" />
                </div>
              ))}
            </div>
            {items.map((item) => (
              <div key={item.id} className="grid items-center gap-1" style={{ gridTemplateColumns: `1fr repeat(${people.length}, 80px)` }}>
                <span className="text-xs text-gray-700 truncate">{item.quantity}× {item.item_name || item.name}</span>
                {people.map((_, i) => (
                  <div key={i} className="flex justify-center">
                    <input type="checkbox"
                      checked={(itemAssignments[i] || new Set()).has(item.id)}
                      onChange={() => toggleItemForPerson(i, item.id)}
                      className="w-4 h-4 accent-primary-600" />
                  </div>
                ))}
              </div>
            ))}
            <div className="border-t border-gray-100 pt-2 grid gap-1" style={{ gridTemplateColumns: `1fr repeat(${people.length}, 80px)` }}>
              <span className="text-xs font-semibold text-gray-600">Total</span>
              {people.map((_, i) => (
                <span key={i} className="text-xs font-bold text-center text-primary-700">{sym}{itemTotal(i).toFixed(2)}</span>
              ))}
            </div>
          </div>
        )}

        {/* ── Custom mode ── */}
        {mode === 'custom' && (
          <div className="space-y-3">
            <p className="text-sm text-gray-500">Enter each person's amount. Total must equal {sym}{total.toFixed(2)}.</p>
            {people.map((p, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                  <User size={14} className="text-primary-600" />
                </div>
                <input type="text" value={p.name} onChange={(e) => updateName(i, e.target.value)}
                  placeholder={`Person ${i + 1}`}
                  className="flex-1 px-3 py-2 border border-gray-200 rounded-xl text-sm focus:border-primary-400 focus:outline-none" />
                <div className="relative w-24">
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">{sym}</span>
                  <input type="number" min="0" step="0.01"
                    value={customAmounts[i] || ''}
                    onChange={(e) => setCustomAmounts((a) => ({ ...a, [i]: e.target.value }))}
                    placeholder="0.00"
                    className="w-full pl-5 pr-2 py-2 border border-gray-200 rounded-xl text-sm text-right focus:border-primary-400 focus:outline-none" />
                </div>
                {people.length > 2 && (
                  <button onClick={() => removePerson(i)} className="text-gray-400 hover:text-red-500">
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
            <div className={`flex justify-between text-sm font-semibold ${customDiff > 0.01 ? 'text-red-600' : 'text-green-600'}`}>
              <span>Sum</span>
              <span>{sym}{customSum.toFixed(2)} {customDiff > 0.01 ? `(${sym}${customDiff.toFixed(2)} off)` : '✓'}</span>
            </div>
          </div>
        )}

        <button onClick={addPerson}
          className="w-full py-2.5 bg-gray-50 hover:bg-gray-100 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors">
          <Plus size={16} /> Add Person
        </button>

        {/* Summary */}
        <div className="pt-3 border-t border-gray-100 flex justify-between text-sm">
          <span className="text-gray-500">Order total</span>
          <span className="font-bold">{sym}{total.toFixed(2)}</span>
        </div>
      </div>

      <div className="border-t border-gray-100 p-4">
        <button onClick={handleConfirm} disabled={submitting}
          className="w-full py-3.5 rounded-xl gradient-primary text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60 transition-all active:scale-95">
          {submitting ? <Loader size={18} className="animate-spin" /> : <DollarSign size={18} />}
          {submitting ? 'Creating links...' : 'Create Payment Links'}
        </button>
      </div>
    </BottomSheet>
  );
}
