import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  DollarSign, AlertTriangle, Calendar, CreditCard, Building2, ExternalLink,
} from 'lucide-react';
import { Loading, PageHeader, formatDate } from './ui';

function Billing() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/saas/billing/overview');
      setData(res.data);
    } catch (e) {
      console.error(e);
      toast.error(e.response?.data?.error || 'Failed to load billing overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading || !data) return <Loading />;

  const mrr = Number(data.mrr_estimate || 0);
  const arr = Number(data.arr_estimate || 0);
  const byStatus = data.tenants_by_status || {};
  const byPlan = data.tenants_by_plan || {};

  return (
    <div className="space-y-6">
      <PageHeader title="Billing & revenue" subtitle="MRR estimate, dunning risk, and subscription health">
        <button
          type="button"
          onClick={load}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
        >
          Refresh
        </button>
      </PageHeader>

      {!data.stripe_configured && (
        <div className="flex items-start gap-2 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">
          <AlertTriangle className="flex-shrink-0 mt-0.5" size={18} />
          <div>
            <p className="font-medium">Stripe not configured</p>
            <p className="text-amber-800/90 mt-0.5">
              Set <code className="bg-amber-100 px-1 rounded">STRIPE_SECRET_KEY</code> in the server environment for live billing data.
              Amounts below use stored subscription rows from your database.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center gap-2 text-gray-500 text-sm mb-2">
            <DollarSign size={16} /> MRR (estimate)
          </div>
          <p className="text-3xl font-bold text-gray-900">${mrr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-xs text-gray-400 mt-1">Sum of active + trialing subscription amounts</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center gap-2 text-gray-500 text-sm mb-2">
            <Calendar size={16} /> ARR (estimate)
          </div>
          <p className="text-3xl font-bold text-gray-900">${arr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-xs text-gray-400 mt-1">MRR × 12</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center gap-2 text-gray-500 text-sm mb-2">
            <CreditCard size={16} /> Subscription rows
          </div>
          <p className="text-3xl font-bold text-gray-900">{data.subscription_rows}</p>
          <p className="text-xs text-gray-400 mt-1">Rows in <code className="text-[10px]">subscriptions</code> table</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Tenants by subscription status</h3>
          <div className="space-y-2">
            {Object.keys(byStatus).length === 0 ? (
              <p className="text-sm text-gray-400">No data</p>
            ) : (
              Object.entries(byStatus).map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-gray-600 capitalize">{k || 'unknown'}</span>
                  <span className="font-medium">{v}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Tenants by plan</h3>
          <div className="space-y-2">
            {Object.keys(byPlan).length === 0 ? (
              <p className="text-sm text-gray-400">No data</p>
            ) : (
              Object.entries(byPlan).map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-gray-600 capitalize">{k}</span>
                  <span className="font-medium">{v}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-red-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-red-100 bg-red-50 flex items-center gap-2">
          <AlertTriangle className="text-red-600" size={18} />
          <h3 className="text-sm font-semibold text-red-900">Failed / past-due payments (dunning)</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase">
              <tr>
                <th className="px-4 py-3">Tenant</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Tenant status</th>
                <th className="px-4 py-3">Sub status</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(data.past_due_tenants || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">No tenants with past_due / unpaid / incomplete subscriptions</td>
                </tr>
              ) : (
                data.past_due_tenants.map((t) => (
                  <tr key={`${t.id}-${t.sub_status}`} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{t.name}</p>
                      <p className="text-xs text-gray-400">{t.slug}</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{t.plan}</td>
                    <td className="px-4 py-3"><span className="text-xs capitalize">{t.subscription_status}</span></td>
                    <td className="px-4 py-3"><span className="text-xs text-red-700 font-medium">{t.sub_status}</span></td>
                    <td className="px-4 py-3 text-right">{t.amount != null ? `$${Number(t.amount).toFixed(2)}` : '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/super-admin/tenants/${t.id}`)}
                        className="text-indigo-600 hover:underline inline-flex items-center gap-1"
                      >
                        Open <ExternalLink size={12} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-amber-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-amber-100 bg-amber-50 flex items-center gap-2">
          <Calendar className="text-amber-700" size={18} />
          <h3 className="text-sm font-semibold text-amber-900">Trials ending in the next 7 days</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase">
              <tr>
                <th className="px-4 py-3">Tenant</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Trial ends</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(data.trial_expiring_soon || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-gray-400">No trials expiring in this window</td>
                </tr>
              ) : (
                data.trial_expiring_soon.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{t.name}</p>
                      <p className="text-xs text-gray-400">{t.slug}</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{t.plan}</td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(t.trial_ends_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/super-admin/tenants/${t.id}`)}
                        className="text-indigo-600 hover:underline inline-flex items-center gap-1"
                      >
                        Open tenant <Building2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default Billing;
