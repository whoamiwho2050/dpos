import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL as API } from '../config';

export default function MarketplaceRedemption() {
  const { token } = useAuth();
  const [code, setCode] = useState('');
  const [lookup, setLookup] = useState(null);
  const [bill, setBill] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const scannerRef = useRef(null);
  const regionId = 'mkt-qr-region';

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, []);

  function startScanner() {
    setErr('');
    if (scannerRef.current) return;
    const s = new Html5QrcodeScanner(regionId, { fps: 10, qrbox: { width: 250, height: 250 } }, false);
    scannerRef.current = s;
    s.render(
      (decoded) => {
        let c = decoded;
        try {
          const j = JSON.parse(decoded);
          if (j.t) c = j.t;
        } catch {
          /* plain token */
        }
        setCode(c);
        s.clear();
        scannerRef.current = null;
      },
      () => {}
    );
  }

  async function doLookup() {
    setErr('');
    setMsg('');
    setLookup(null);
    try {
      const { data } = await axios.post(
        `${API}/marketplace/tenant/redemptions/lookup`,
        { code: code.trim() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setLookup(data);
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  if (!token) {
    return <p className="text-sm text-slate-600">Sign in to use marketplace redemption.</p>;
  }

  async function confirmRedemption() {
    setErr('');
    setMsg('');
    if (!lookup) return;
    const sub = parseFloat(bill, 10);
    if (!Number.isFinite(sub) || sub <= 0) {
      setErr('Enter bill subtotal');
      return;
    }
    try {
      const { data } = await axios.post(
        `${API}/marketplace/tenant/redemptions/${lookup.id}/confirm`,
        { bill_subtotal: sub },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setMsg(
        `Confirmed. Discount (cents): ${data.discount_cents}. Wallet debited (cents): ${data.wallet_debit_cents}. ${data.settlement_note || ''}`
      );
      setLookup(null);
      setCode('');
      setBill('');
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  }

  return (
    <div className="max-w-lg space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow">
      <h2 className="text-lg font-semibold text-slate-800">Marketplace redemption</h2>
      <p className="text-sm text-slate-600">
        Scan the customer QR or enter the 6-character code from their phone, then enter the bill subtotal to confirm.
      </p>
      <div id={regionId} className="w-full" />
      <button
        type="button"
        onClick={startScanner}
        className="rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
      >
        Start QR scanner
      </button>
      <div className="flex gap-2">
        <input
          className="flex-1 rounded border border-slate-300 px-3 py-2"
          placeholder="Code or token"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button type="button" onClick={doLookup} className="rounded bg-slate-800 px-4 py-2 text-sm text-white">
          Lookup
        </button>
      </div>
      {lookup && (
        <div className="rounded border border-teal-200 bg-teal-50 p-4 text-sm">
          <p>
            <strong>{lookup.offer_title}</strong>
          </p>
          <p>State: {lookup.state}</p>
          <p>Guest: {lookup.consumer_email || '—'}</p>
          <label className="mt-2 block">
            Bill subtotal ($)
            <input
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
              type="number"
              step="0.01"
              value={bill}
              onChange={(e) => setBill(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={confirmRedemption}
            className="mt-3 rounded bg-teal-700 px-4 py-2 text-sm font-medium text-white"
          >
            Confirm redemption
          </button>
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {msg && <p className="text-sm text-green-700">{msg}</p>}
    </div>
  );
}
