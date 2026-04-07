import React, { useState, useEffect } from 'react';
import { superAdminApi as api } from '../../api';
import { 
  Activity, 
  AlertCircle, 
  CheckCircle, 
  TrendingUp,
  Database,
  Server,
  HardDrive,
  Cpu
} from 'lucide-react';

function SystemHealth() {
  const [systemHealth, setSystemHealth] = useState(null);
  const [tenantHealth, setTenantHealth] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTenant, setSelectedTenant] = useState(null);

  useEffect(() => {
    loadHealthData();
    // Refresh every 30 seconds
    const interval = setInterval(loadHealthData, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadHealthData = async () => {
    try {
      setLoading(true);
      const [systemRes, tenantsRes, alertsRes] = await Promise.all([
        api.get('/api/saas/health/system'),
        api.get('/api/saas/health/tenants'),
        api.get('/api/saas/health/alerts', { params: { resolved: false } })
      ]);

      setSystemHealth(systemRes.data);
      setTenantHealth(tenantsRes.data || []);
      setAlerts(alertsRes.data || []);
    } catch (error) {
      console.error('Error loading health data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleResolveAlert = async (alertId) => {
    try {
      await api.post(`/api/saas/health/alerts/${alertId}/resolve`);
      loadHealthData();
    } catch (error) {
      console.error('Error resolving alert:', error);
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
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">System Health</h2>
        <button
          onClick={loadHealthData}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* System Status */}
      {systemHealth && (
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">System Status</h3>
            <span className={`px-3 py-1 rounded-full text-sm font-medium ${
              systemHealth.status === 'healthy' ? 'bg-green-100 text-green-800' :
              systemHealth.status === 'warning' ? 'bg-yellow-100 text-yellow-800' :
              'bg-red-100 text-red-800'
            }`}>
              {systemHealth.status?.toUpperCase() || 'UNKNOWN'}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <MetricCard
              title="Total Tenants"
              value={systemHealth.tenants?.total_tenants || 0}
              icon={Activity}
            />
            <MetricCard
              title="Active Tenants"
              value={systemHealth.tenants?.active_tenants || 0}
              icon={CheckCircle}
            />
            <MetricCard
              title="Database Size"
              value={`${systemHealth.database_size_mb || 0} MB`}
              icon={Database}
            />
            <MetricCard
              title="Active Alerts"
              value={alerts.filter(a => !a.tenant_id).length}
              icon={AlertCircle}
              alert={alerts.filter(a => !a.tenant_id).length > 0}
            />
          </div>
        </div>
      )}

      {/* Active Alerts */}
      {alerts.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Active Alerts</h3>
          <div className="space-y-3">
            {alerts.map(alert => (
              <div
                key={alert.id}
                className={`p-4 rounded-lg border-l-4 ${
                  alert.severity === 'critical' ? 'bg-red-50 border-red-500' :
                  alert.severity === 'warning' ? 'bg-yellow-50 border-yellow-500' :
                  'bg-blue-50 border-blue-500'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <AlertCircle className={`${
                        alert.severity === 'critical' ? 'text-red-600' :
                        alert.severity === 'warning' ? 'text-yellow-600' :
                        'text-blue-600'
                      }`} size={20} />
                      <h4 className="font-medium text-gray-900">{alert.title}</h4>
                      <span className={`px-2 py-1 rounded text-xs ${
                        alert.severity === 'critical' ? 'bg-red-100 text-red-800' :
                        alert.severity === 'warning' ? 'bg-yellow-100 text-yellow-800' :
                        'bg-blue-100 text-blue-800'
                      }`}>
                        {alert.severity}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600">{alert.message}</p>
                    {alert.tenant_name && (
                      <p className="text-xs text-gray-500 mt-1">Tenant: {alert.tenant_name}</p>
                    )}
                    <p className="text-xs text-gray-500 mt-1">
                      {new Date(alert.created_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleResolveAlert(alert.id)}
                    className="ml-4 px-3 py-1 bg-white border border-gray-300 rounded text-sm hover:bg-gray-50"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tenant Health */}
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Tenant Health</h3>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tenant</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Critical</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Warnings</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Last Metric</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {tenantHealth.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                    No tenant health data available
                  </td>
                </tr>
              ) : (
                tenantHealth.map(tenant => (
                  <tr key={tenant.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-medium text-gray-900">{tenant.name}</p>
                        <p className="text-xs text-gray-500">{tenant.slug}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded text-xs ${
                        tenant.critical_metrics > 0 ? 'bg-red-100 text-red-800' :
                        tenant.warning_metrics > 0 ? 'bg-yellow-100 text-yellow-800' :
                        'bg-green-100 text-green-800'
                      }`}>
                        {tenant.critical_metrics > 0 ? 'Critical' :
                         tenant.warning_metrics > 0 ? 'Warning' : 'Healthy'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">{tenant.critical_metrics || 0}</td>
                    <td className="px-4 py-3 text-sm text-gray-900">{tenant.warning_metrics || 0}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {tenant.last_metric_at ? new Date(tenant.last_metric_at).toLocaleString() : 'Never'}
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

function MetricCard({ title, value, icon: Icon, alert = false }) {
  return (
    <div className={`p-4 rounded-lg border ${alert ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`}>
      <div className="flex items-center justify-between mb-2">
        <Icon className={`${alert ? 'text-red-600' : 'text-gray-600'}`} size={20} />
      </div>
      <p className="text-sm text-gray-600 mb-1">{title}</p>
      <p className={`text-2xl font-bold ${alert ? 'text-red-600' : 'text-gray-900'}`}>{value}</p>
    </div>
  );
}

export default SystemHealth;
