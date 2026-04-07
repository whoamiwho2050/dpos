import React, { useState, useEffect } from 'react';
import { superAdminApi as api } from '../../api';
import {
  TrendingUp, DollarSign, Users, Activity,
  ArrowUp, ArrowDown, Download, Calendar
} from 'lucide-react';
import { Loading, PageHeader } from './ui';

function Analytics() {
  const [revenue, setRevenue] = useState(null);
  const [usage, setUsage] = useState(null);
  const [growth, setGrowth] = useState(null);
  const [churn, setChurn] = useState(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('month');

  useEffect(() => { loadAnalytics(); }, [period]);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      const [revenueRes, usageRes, growthRes, churnRes] = await Promise.all([
        api.get('/api/saas/analytics/revenue', { params: { period } }),
        api.get('/api/saas/analytics/usage', { params: { period } }),
        api.get('/api/saas/analytics/tenants/growth', { params: { period } }),
        api.get('/api/saas/analytics/churn', { params: { period } }),
      ]);

      setRevenue(revenueRes.data);
      setUsage(usageRes.data);
      setGrowth(growthRes.data);
      setChurn(churnRes.data);
    } catch (error) {
      console.error('Error loading analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const exportData = () => {
    const data = { revenue, usage, growth, churn, period, exported_at: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics-${period}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Loading />;

  const planData = revenue?.by_plan || [];
  const totalRevenue = planData.reduce((sum, p) => sum + (p.monthly_revenue || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" subtitle="Platform performance metrics">
        <select
          value={period}
          onChange={e => setPeriod(e.target.value)}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
        >
          <option value="week">Last Week</option>
          <option value="month">Last Month</option>
          <option value="quarter">Last Quarter</option>
          <option value="year">Last Year</option>
        </select>
        <button
          onClick={exportData}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 flex items-center gap-2"
        >
          <Download size={14} /> Export
        </button>
      </PageHeader>

      {/* Revenue Section */}
      {revenue && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Revenue</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <MetricCard
              label="Monthly Recurring Revenue"
              value={`$${(revenue.mrr || 0).toLocaleString()}`}
              icon={DollarSign}
              color="bg-blue-50 text-blue-700"
            />
            <MetricCard
              label="Annual Recurring Revenue"
              value={`$${(revenue.arr || 0).toLocaleString()}`}
              icon={TrendingUp}
              color="bg-violet-50 text-violet-700"
            />
            <div className="p-4 bg-emerald-50 rounded-xl">
              <p className="text-xs text-emerald-600 mb-2 font-medium">Revenue by Plan</p>
              <div className="space-y-2">
                {planData.map(plan => {
                  const pct = totalRevenue > 0 ? Math.round((plan.monthly_revenue / totalRevenue) * 100) : 0;
                  return (
                    <div key={plan.plan}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="capitalize text-gray-700">{plan.plan}</span>
                        <span className="font-medium">${(plan.monthly_revenue || 0).toLocaleString()}</span>
                      </div>
                      <div className="w-full h-1.5 bg-emerald-100 rounded-full">
                        <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Growth & Plan Distribution */}
      {growth && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Tenant Growth</h2>
            <div className="grid grid-cols-2 gap-3">
              <StatTile label="Total" value={growth.current?.total || 0} color="bg-gray-50" />
              <StatTile label="Active" value={growth.current?.active || 0} color="bg-emerald-50" textColor="text-emerald-700" />
              <StatTile label="Trial" value={growth.current?.trial || 0} color="bg-blue-50" textColor="text-blue-700" />
              <StatTile label="Suspended" value={growth.current?.suspended || 0} color="bg-red-50" textColor="text-red-700" />
            </div>
          </div>

          {/* Plan Distribution */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Plan Distribution</h2>
            {planData.length > 0 ? (
              <div className="space-y-3">
                {planData.map(plan => {
                  const total = growth.current?.total || 1;
                  const count = plan.tenant_count || 0;
                  const pct = Math.round((count / total) * 100);
                  const colors = { basic: 'bg-gray-400', pro: 'bg-indigo-500', enterprise: 'bg-violet-500' };
                  return (
                    <div key={plan.plan}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="capitalize font-medium text-gray-700">{plan.plan}</span>
                        <span className="text-gray-500">{count} tenants ({pct}%)</span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-100 rounded-full">
                        <div className={`h-full rounded-full transition-all ${colors[plan.plan] || 'bg-gray-400'}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-400 text-center py-4">No plan data</p>
            )}
          </div>
        </div>
      )}

      {/* Usage Trends */}
      {usage && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Usage Trends</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <MetricCard
              label="Total Orders"
              value={(usage.trends?.reduce((s, t) => s + (t.orders_count || 0), 0) || 0).toLocaleString()}
              icon={Activity}
              color="bg-blue-50 text-blue-700"
            />
            <MetricCard
              label="Active Tenants (Avg)"
              value={usage.trends?.length > 0 ? Math.round(usage.trends.reduce((s, t) => s + (t.active_tenants || 0), 0) / usage.trends.length) : 0}
              icon={Users}
              color="bg-emerald-50 text-emerald-700"
            />
            {usage.top_tenants && usage.top_tenants.length > 0 && (
              <div className="col-span-2 p-4 bg-gray-50 rounded-xl">
                <p className="text-xs text-gray-500 font-medium mb-2">Top Tenants by Usage</p>
                <div className="space-y-1.5">
                  {usage.top_tenants.slice(0, 5).map((t, i) => (
                    <div key={i} className="flex justify-between text-sm">
                      <span className="text-gray-700">{t.name || t.tenant_name || `Tenant #${t.tenant_id}`}</span>
                      <span className="font-medium">{t.orders_count || 0} orders</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Churn Analysis */}
      {churn && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4">Churn Analysis</h2>
          <div className="grid grid-cols-3 gap-4">
            <div className="p-4 bg-red-50 rounded-xl">
              <p className="text-xs text-red-600 mb-1 font-medium">Churn Rate</p>
              <p className="text-3xl font-bold text-red-700">{churn.churn_rate || 0}%</p>
            </div>
            <MetricCard
              label="Total Active"
              value={churn.total_active || 0}
              icon={Users}
              color="bg-emerald-50 text-emerald-700"
            />
            <MetricCard
              label="Total Churned"
              value={churn.total_churned || 0}
              icon={ArrowDown}
              color="bg-gray-50 text-gray-700"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, icon: Icon, color }) {
  return (
    <div className={`p-4 rounded-xl ${color}`}>
      <div className="flex items-center justify-between mb-2">
        <Icon size={18} className="opacity-60" />
      </div>
      <p className="text-xs opacity-70 mb-1">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

function StatTile({ label, value, color, textColor = 'text-gray-900' }) {
  return (
    <div className={`p-3 rounded-lg ${color}`}>
      <p className="text-xs text-gray-500 mb-0.5">{label}</p>
      <p className={`text-xl font-bold ${textColor}`}>{value}</p>
    </div>
  );
}

export default Analytics;
