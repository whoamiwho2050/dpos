import React, { useState, useEffect, useCallback } from 'react';
import { superAdminApi as api } from '../../api';
import {
  ScrollText, Search, Download, Filter, Calendar,
  User, Clock, ArrowRight
} from 'lucide-react';

function AuditLog() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    action: '', resource_type: '', limit: 100, from: '', to: '',
  });

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params = { limit: filters.limit };
      if (filters.action) params.action = filters.action;
      if (filters.resource_type) params.resource_type = filters.resource_type;
      if (filters.from) params.from = new Date(filters.from).toISOString();
      if (filters.to) params.to = new Date(filters.to).toISOString();
      const res = await api.get('/api/saas/audit-logs', { params });
      setLogs(res.data || []);
    } catch {} finally { setLoading(false); }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  const buildCsv = (entries) => {
    const headers = ['Date', 'Admin', 'Action', 'Resource Type', 'Resource ID', 'Details'];
    const rows = entries.map(l => [
      new Date(l.created_at).toISOString(),
      l.admin_username || l.admin_user_id || '',
      l.action,
      l.resource_type || '',
      l.resource_id || '',
      l.details_json || '',
    ]);
    return [headers.join(','), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
  };

  const exportCSV = () => {
    const csv = buildCsv(logs);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportFullRange = async () => {
    try {
      const params = { limit: 10000 };
      if (filters.action) params.action = filters.action;
      if (filters.resource_type) params.resource_type = filters.resource_type;
      if (filters.from) params.from = new Date(filters.from).toISOString();
      if (filters.to) params.to = new Date(filters.to).toISOString();
      const res = await api.get('/api/saas/audit-logs', { params });
      const entries = res.data || [];
      const csv = buildCsv(entries);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const tag = [filters.from && 'from', filters.to && 'to'].filter(Boolean).join('-') || 'full';
      a.download = `audit-export-${tag}-${entries.length}-rows.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      window.alert('Export failed. Check filters and try again.');
    }
  };

  const actionColors = {
    create_tenant: 'bg-emerald-100 text-emerald-700',
    suspend_tenant: 'bg-amber-100 text-amber-700',
    reactivate_tenant: 'bg-blue-100 text-blue-700',
    cancel_tenant: 'bg-red-100 text-red-700',
    delete_tenant: 'bg-red-100 text-red-700',
    impersonate_tenant: 'bg-violet-100 text-violet-700',
    create_admin: 'bg-emerald-100 text-emerald-700',
    deactivate_admin: 'bg-red-100 text-red-700',
    update_settings: 'bg-blue-100 text-blue-700',
    create_announcement: 'bg-indigo-100 text-indigo-700',
    notify_tenant: 'bg-amber-100 text-amber-700',
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Audit Log</h1>
          <p className="text-sm text-gray-500 mt-0.5">{logs.length} entries</p>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <button
            type="button"
            onClick={exportCSV}
            className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 flex items-center gap-2"
          >
            <Download size={14} /> Export this page
          </button>
          <button
            type="button"
            onClick={exportFullRange}
            className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
            title="Fetches up to 10,000 rows with current filters and date range"
          >
            <Download size={14} /> Full export (10k max)
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex gap-3">
          <select
            value={filters.action}
            onChange={e => setFilters({ ...filters, action: e.target.value })}
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Actions</option>
            <option value="create_tenant">Create Tenant</option>
            <option value="suspend_tenant">Suspend Tenant</option>
            <option value="reactivate_tenant">Reactivate Tenant</option>
            <option value="cancel_tenant">Cancel Tenant</option>
            <option value="delete_tenant">Delete Tenant</option>
            <option value="impersonate_tenant">Impersonate</option>
            <option value="create_admin">Create Admin</option>
            <option value="deactivate_admin">Deactivate Admin</option>
            <option value="update_settings">Update Settings</option>
            <option value="create_announcement">Create Announcement</option>
          </select>
          <select
            value={filters.resource_type}
            onChange={e => setFilters({ ...filters, resource_type: e.target.value })}
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Resources</option>
            <option value="tenant">Tenant</option>
            <option value="super_admin">Super Admin</option>
            <option value="platform_settings">Settings</option>
            <option value="announcement">Announcement</option>
          </select>
          <select
            value={filters.limit}
            onChange={e => setFilters({ ...filters, limit: parseInt(e.target.value, 10) })}
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
          >
            <option value={50}>50 entries</option>
            <option value={100}>100 entries</option>
            <option value={250}>250 entries</option>
            <option value={500}>500 entries</option>
          </select>
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Calendar size={14} className="text-gray-400" />
            <input
              type="datetime-local"
              value={filters.from}
              onChange={e => setFilters({ ...filters, from: e.target.value })}
              className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs"
            />
            <span className="text-gray-400">→</span>
            <input
              type="datetime-local"
              value={filters.to}
              onChange={e => setFilters({ ...filters, to: e.target.value })}
              className="px-2 py-1.5 border border-gray-300 rounded-lg text-xs"
            />
          </div>
        </div>
      </div>

      {/* Log entries */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-12 text-center">
            <ScrollText className="mx-auto text-gray-300 mb-3" size={32} />
            <p className="text-gray-500">No audit log entries</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {logs.map((log, i) => {
              let details = null;
              try { details = log.details_json ? JSON.parse(log.details_json) : null; } catch {}
              return (
                <div key={log.id || i} className="px-5 py-3 hover:bg-gray-50">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                      <ScrollText size={14} className="text-gray-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${actionColors[log.action] || 'bg-gray-100 text-gray-700'}`}>
                          {(log.action || '').replace(/_/g, ' ')}
                        </span>
                        {log.resource_type && (
                          <span className="text-xs text-gray-500">
                            {log.resource_type} {log.resource_id ? `#${log.resource_id}` : ''}
                          </span>
                        )}
                        {details && Object.keys(details).length > 0 && (
                          <span className="text-xs text-gray-400 truncate max-w-xs">
                            {Object.entries(details).map(([k, v]) => `${k}: ${v}`).join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs text-gray-500">{new Date(log.created_at).toLocaleString()}</p>
                      {log.ip_address && <p className="text-[10px] text-gray-400">{log.ip_address}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default AuditLog;
