import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL as API } from '../config';
import { useMarketplace } from '../hooks/useMarketplace';

/**
 * MarketplaceWidget
 * Compact dashboard card showing active offers count, sync status,
 * today's redemptions, and quick links to marketplace screens.
 */
export default function MarketplaceWidget({ onNavigate }) {
  const { token } = useAuth();
  const { api: mktApi, isLinked } = useMarketplace();
  const [offers, setOffers] = useState([]);
  const [syncStatus, setSyncStatus] = useState(null);
  const [redemptionsToday, setRedemptionsToday] = useState(null);
  const [pendingOrders, setPendingOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (token) load();
  }, [token]);

  async function load() {
    setLoading(true);
    setErr('');
    try {
      const headers = { Authorization: `Bearer ${token}` };

      const [offersRes, syncRes, redRes] = await Promise.allSettled([
        axios.get(`${API}/pos/marketplace/active-offers`, { headers }),
        axios.get(`${API}/pos/marketplace/sync-status`, { headers }),
        axios.get(`${API}/marketplace/tenant/redemptions/today-count`, { headers }),
      ]);

      if (offersRes.status === 'fulfilled') {
        const d = offersRes.value.data;
        setOffers(Array.isArray(d) ? d : d?.offers || []);
      }
      if (syncRes.status === 'fulfilled') {
        setSyncStatus(syncRes.value.data);
      }
      if (redRes.status === 'fulfilled') {
        setRedemptionsToday(redRes.value.data?.count ?? redRes.value.data?.today_count ?? null);
      }

      if (isLinked) {
        try {
          const ordersRes = await mktApi.get('/api/vendor/orders', { params: { status: 'pending' } });
          const orders = Array.isArray(ordersRes.data) ? ordersRes.data : ordersRes.data?.orders || [];
          setPendingOrders(orders.length);
        } catch { /* silent */ }
      }
    } catch (e) {
      setErr('Could not load marketplace data');
    } finally {
      setLoading(false);
    }
  }

  const activeOfferCount = offers.filter(o => o.status === 'active').length;

  const syncConnected =
    syncStatus?.connected === true ||
    syncStatus?.status === 'connected' ||
    syncStatus?.marketplace_enabled === true;

  const pendingEvents =
    syncStatus?.pending_events ?? syncStatus?.pendingEvents ?? 0;

  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">Marketplace</h3>
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
            syncConnected
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-slate-100 text-slate-500'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              syncConnected ? 'bg-emerald-500' : 'bg-slate-400'
            }`}
          />
          {syncConnected ? 'Connected' : 'Not connected'}
        </span>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading…</p>
      ) : err ? (
        <p className="text-xs text-red-500">{err}</p>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {/* Active offers */}
          <div className="text-center">
            <p className="text-2xl font-bold text-teal-700">{activeOfferCount}</p>
            <p className="text-xs text-slate-500 mt-0.5">Active offers</p>
          </div>

          {/* Pending sync events */}
          <div className="text-center">
            <p
              className={`text-2xl font-bold ${
                pendingEvents > 0 ? 'text-amber-600' : 'text-slate-400'
              }`}
            >
              {pendingEvents}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Pending events</p>
          </div>

          {/* Redemptions today */}
          <div className="text-center">
            <p className="text-2xl font-bold text-slate-700">
              {redemptionsToday !== null ? redemptionsToday : '—'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Redeemed today</p>
          </div>
        </div>
      )}

      {/* Pending orders banner */}
      {!loading && pendingOrders > 0 && (
        <div className="flex items-center justify-between rounded-lg bg-yellow-50 px-3 py-2">
          <span className="text-sm font-medium text-yellow-800">{pendingOrders} pending order{pendingOrders !== 1 ? 's' : ''}</span>
          <a href="/marketplace-orders" className="text-xs font-medium text-yellow-700 hover:text-yellow-900 underline">View</a>
        </div>
      )}

      {/* Active offers quick list */}
      {!loading && offers.filter(o => o.status === 'active').length > 0 && (
        <ul className="space-y-1">
          {offers
            .filter(o => o.status === 'active')
            .slice(0, 3)
            .map(o => (
              <li
                key={o.id}
                className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 rounded px-2 py-1"
              >
                <span className="truncate max-w-[160px]">{o.title}</span>
                <span className="text-teal-700 font-medium ml-2 shrink-0">
                  {o.discount_type === 'percent'
                    ? `${o.discount_value}% off`
                    : o.discount_type === 'fixed'
                    ? `$${o.discount_value} off`
                    : 'Dynamic'}
                </span>
              </li>
            ))}
        </ul>
      )}

      {/* Quick links */}
      <div className="flex gap-2 pt-1">
        {onNavigate && (
          <>
            <button
              type="button"
              onClick={() => onNavigate('marketplace-redemption')}
              className="flex-1 text-xs rounded border border-teal-600 text-teal-700 py-1.5 hover:bg-teal-50 transition-colors font-medium"
            >
              Scan / Redeem
            </button>
            <button
              type="button"
              onClick={() => onNavigate('marketplace-settings')}
              className="flex-1 text-xs rounded border border-slate-300 text-slate-600 py-1.5 hover:bg-slate-50 transition-colors font-medium"
            >
              Settings
            </button>
          </>
        )}
      </div>

      {/* Navigation links */}
      <div className="flex gap-3 border-t border-slate-100 pt-3">
        <a href="/marketplace-orders" className="text-xs font-medium text-teal-700 hover:text-teal-800">Orders</a>
        <a href="/marketplace-analytics" className="text-xs font-medium text-teal-700 hover:text-teal-800">Analytics</a>
        <a href="/marketplace-settings" className="text-xs font-medium text-teal-700 hover:text-teal-800">Settings</a>
      </div>
    </div>
  );
}
