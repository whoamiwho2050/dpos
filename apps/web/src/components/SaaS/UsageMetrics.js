import React, { useState, useEffect } from 'react';
import api from '../../api';
import { TrendingUp, Users, ShoppingCart, Database, AlertCircle } from 'lucide-react';

function UsageMetrics() {
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [usageData, setUsageData] = useState(null);

  useEffect(() => {
    loadTenants();
  }, []);

  useEffect(() => {
    if (selectedTenant) {
      loadUsageData(selectedTenant);
    }
  }, [selectedTenant]);

  const loadTenants = async () => {
    try {
      setLoading(true);
      const res = await api.get('/saas/tenants');
      setTenants(res.data || []);
    } catch (error) {
      console.error('Error loading tenants:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadUsageData = async (tenantId) => {
    try {
      const res = await api.get(`/saas/tenants/${tenantId}/usage`);
      setUsageData(res.data);
    } catch (error) {
      console.error('Error loading usage data:', error);
      setUsageData(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Select Tenant</h3>
        <select
          value={selectedTenant || ''}
          onChange={(e) => setSelectedTenant(e.target.value ? parseInt(e.target.value) : null)}
          className="w-full md:w-64 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">Select a tenant...</option>
          {tenants.map(tenant => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.name} ({tenant.slug})
            </option>
          ))}
        </select>
      </div>

      {selectedTenant && usageData && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <MetricCard
            title="Orders This Month"
            value={usageData.orders_count || 0}
            limit={usageData.plan_limits?.max_orders_per_month}
            icon={ShoppingCart}
            color="bg-blue-500"
          />
          <MetricCard
            title="Active Users"
            value={usageData.users_count || 0}
            limit={usageData.plan_limits?.max_users}
            icon={Users}
            color="bg-green-500"
          />
          <MetricCard
            title="Menu Items"
            value={usageData.menu_items_count || 0}
            limit={usageData.plan_limits?.max_menu_items}
            icon={Database}
            color="bg-purple-500"
          />
          <MetricCard
            title="Tables"
            value={usageData.tables_count || 0}
            limit={usageData.plan_limits?.max_tables}
            icon={TrendingUp}
            color="bg-indigo-500"
          />
        </div>
      )}

      {selectedTenant && !usageData && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="text-yellow-600" size={20} />
            <p className="text-yellow-800">No usage data available for this tenant.</p>
          </div>
        </div>
      )}

      {!selectedTenant && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center">
          <p className="text-gray-600">Select a tenant to view usage metrics</p>
        </div>
      )}
    </div>
  );
}

function MetricCard({ title, value, limit, icon: Icon, color }) {
  const percentage = limit && limit > 0 ? Math.min((value / limit) * 100, 100) : 0;
  const isNearLimit = percentage > 80;
  const isOverLimit = percentage >= 100;

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <div className={`${color} p-3 rounded-lg`}>
          <Icon className="text-white" size={24} />
        </div>
        {limit && limit > 0 && (
          <span className={`text-sm font-medium ${
            isOverLimit ? 'text-red-600' : isNearLimit ? 'text-yellow-600' : 'text-gray-600'
          }`}>
            {value} / {limit}
          </span>
        )}
      </div>
      <h4 className="text-sm font-medium text-gray-600 mb-1">{title}</h4>
      <p className="text-2xl font-bold text-gray-900">{value.toLocaleString()}</p>
      {limit && limit > 0 && (
        <div className="mt-4">
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className={`h-2 rounded-full transition-all ${
                isOverLimit ? 'bg-red-500' : isNearLimit ? 'bg-yellow-500' : 'bg-green-500'
              }`}
              style={{ width: `${percentage}%` }}
            />
          </div>
          <p className="text-xs text-gray-500 mt-1">{percentage.toFixed(1)}% of limit</p>
        </div>
      )}
    </div>
  );
}

export default UsageMetrics;
