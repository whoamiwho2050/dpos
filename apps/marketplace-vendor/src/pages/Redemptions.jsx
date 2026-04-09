import { useState, useEffect, useCallback } from 'react';
import {
  QrCode,
  Search,
  CheckCircle,
  XCircle,
  DollarSign,
  User,
  Clock,
  Tag,
  RefreshCw,
} from 'lucide-react';
import api from '../api';

export default function Redemptions() {
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [confirmResult, setConfirmResult] = useState(null);
  const [redemptions, setRedemptions] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/redemptions');
      setRedemptions(Array.isArray(data) ? data : data?.redemptions || []);
    } catch {
      // silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const handleScan = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setScanError('');
    setScanResult(null);
    setConfirmResult(null);
    setScanning(true);
    try {
      const { data } = await api.post('/api/vendor/redemptions/scan', {
        code: code.trim(),
        qr_token: code.trim(),
      });
      setScanResult(data);
      setBillAmount('');
    } catch (err) {
      setScanError(err.response?.data?.error || err.response?.data?.message || 'Invalid code or already redeemed');
    } finally {
      setScanning(false);
    }
  };

  const handleConfirm = async () => {
    if (!scanResult) return;
    setConfirming(true);
    try {
      const { data } = await api.post('/api/vendor/redemptions/confirm', {
        claimed_offer_id: scanResult.claimed_offer_id ?? scanResult.claimedOfferId ?? scanResult.id,
        bill_amount_cents: Math.round(parseFloat(billAmount) * 100),
      });
      setConfirmResult(data);
      setScanResult(null);
      setCode('');
      loadHistory();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to confirm redemption');
    } finally {
      setConfirming(false);
    }
  };

  const clearScan = () => {
    setScanResult(null);
    setScanError('');
    setConfirmResult(null);
    setCode('');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Redemptions</h1>
        <p className="mt-1 text-sm text-gray-500">Scan QR codes or enter short codes to redeem deals</p>
      </div>

      {/* Scanner Section */}
      <div className="card">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Scan / Enter Code</h2>

        <form onSubmit={handleScan} className="flex gap-3">
          <div className="relative flex-1">
            <QrCode size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              className="input pl-10"
              placeholder="Enter QR token or 6-character short code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <button type="submit" disabled={scanning || !code.trim()} className="btn-primary">
            <Search size={16} />
            {scanning ? 'Looking up...' : 'Lookup'}
          </button>
          {(scanResult || scanError || confirmResult) && (
            <button type="button" onClick={clearScan} className="btn-secondary">Clear</button>
          )}
        </form>

        {/* Scan Error */}
        {scanError && (
          <div className="mt-4 flex items-center gap-3 rounded-lg bg-red-50 px-4 py-3">
            <XCircle size={20} className="text-red-500" />
            <span className="text-sm text-red-700">{scanError}</span>
          </div>
        )}

        {/* Scan Result */}
        {scanResult && (
          <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50/50 p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-teal-800">
              <CheckCircle size={18} />
              Valid Deal Found
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center gap-2 text-sm">
                <User size={14} className="text-gray-400" />
                <span className="text-gray-600">Customer:</span>
                <span className="font-medium">
                  {scanResult.consumer_name || scanResult.consumerName || 'Customer'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Tag size={14} className="text-gray-400" />
                <span className="text-gray-600">Offer:</span>
                <span className="font-medium">
                  {scanResult.offer_title || scanResult.offerTitle || scanResult.offer?.title || 'Deal'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <DollarSign size={14} className="text-gray-400" />
                <span className="text-gray-600">Discount:</span>
                <span className="font-medium">
                  {scanResult.discount_type || scanResult.discountType || scanResult.offer?.discount_type || ''}
                  {' '}
                  {scanResult.discount_value ?? scanResult.discountValue ?? scanResult.offer?.discount_value ?? ''}
                  {(scanResult.discount_type || scanResult.discountType || scanResult.offer?.discount_type) === 'percent' && '%'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Clock size={14} className="text-gray-400" />
                <span className="text-gray-600">Claimed:</span>
                <span className="font-medium">
                  {scanResult.claimed_at || scanResult.claimedAt
                    ? new Date(scanResult.claimed_at || scanResult.claimedAt).toLocaleString('en-AU')
                    : 'Recently'}
                </span>
              </div>
            </div>

            {/* Confirm form */}
            <div className="mt-4 flex items-end gap-3 border-t border-teal-200 pt-4">
              <div className="flex-1">
                <label className="label text-teal-800">Bill Amount ($)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input"
                  placeholder="e.g. 45.00"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                />
              </div>
              <button
                onClick={handleConfirm}
                disabled={confirming || !billAmount}
                className="btn-primary"
              >
                <CheckCircle size={16} />
                {confirming ? 'Confirming...' : 'Confirm Redemption'}
              </button>
            </div>
          </div>
        )}

        {/* Confirm Result */}
        {confirmResult && (
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-5">
            <div className="flex items-center gap-2 text-green-800">
              <CheckCircle size={20} />
              <span className="font-semibold">Redemption Confirmed!</span>
            </div>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              <div>Bill: <span className="font-medium">${((confirmResult.bill_amount_cents ?? confirmResult.billAmountCents ?? 0) / 100).toFixed(2)}</span></div>
              <div>Discount: <span className="font-medium text-green-700">-${((confirmResult.discount_applied_cents ?? confirmResult.discountAppliedCents ?? 0) / 100).toFixed(2)}</span></div>
            </div>
          </div>
        )}
      </div>

      {/* Redemption History */}
      <div className="card">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Redemption History</h2>
          <button onClick={loadHistory} className="text-sm text-gray-400 hover:text-gray-600">
            <RefreshCw size={14} />
          </button>
        </div>

        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-3 border-brand border-t-transparent" />
          </div>
        ) : redemptions.length === 0 ? (
          <div className="py-8 text-center text-sm text-gray-400">No redemptions yet</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-xs font-medium uppercase text-gray-400">
                  <th className="pb-3 pr-4">Customer</th>
                  <th className="pb-3 pr-4">Offer</th>
                  <th className="pb-3 pr-4">Bill</th>
                  <th className="pb-3 pr-4">Discount</th>
                  <th className="pb-3 pr-4">Type</th>
                  <th className="pb-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {redemptions.map((r, i) => (
                  <tr key={r.id || i} className="hover:bg-gray-50/50">
                    <td className="py-3 pr-4 font-medium text-gray-900">
                      {r.consumer_name || r.consumerName || 'Customer'}
                    </td>
                    <td className="py-3 pr-4 text-gray-600">
                      {r.offer_title || r.offerTitle || '-'}
                    </td>
                    <td className="py-3 pr-4 font-medium">
                      ${((r.bill_amount_cents ?? r.billAmountCents ?? 0) / 100).toFixed(2)}
                    </td>
                    <td className="py-3 pr-4 text-green-600">
                      -${((r.discount_applied_cents ?? r.discountAppliedCents ?? 0) / 100).toFixed(2)}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="badge bg-gray-100 text-gray-600 capitalize">
                        {r.redemption_type || r.redemptionType || 'dine_in'}
                      </span>
                    </td>
                    <td className="py-3 text-gray-400">
                      {r.created_at || r.createdAt
                        ? new Date(r.created_at || r.createdAt).toLocaleString('en-AU', {
                            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                          })
                        : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
