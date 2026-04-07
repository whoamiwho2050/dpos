import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  Search, Eye, Ban, CheckCircle, Plus, Users
} from 'lucide-react';
import { Loading, StatusBadge, PageHeader, formatDate } from './ui';

function TenantManagement() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [healthFilter, setHealthFilter] = useState('all');
  const [selectedTenants, setSelectedTenants] = useState([]);

  useEffect(() => { loadTenants(); }, [statusFilter, planFilter, healthFilter]);

  const loadTenants = async () => {
    try {
      setLoading(true);
      const params = { include_health: '1' };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (planFilter !== 'all') params.plan = planFilter;
      if (healthFilter !== 'all') params.health_tier = healthFilter;
      if (search) params.search = search;
      const res = await api.get('/api/saas/tenants', { params });
      setTenants(res.data || []);
    } catch (error) {
      console.error('Error loading tenants:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTenant = (tenantId) => {
    setSelectedTenants(prev =>
      prev.includes(tenantId) ? prev.filter(id => id !== tenantId) : [...prev, tenantId]
    );
  };

  const filteredTenants = tenants.filter(tenant => {
    if (search) {
      const s = search.toLowerCase();
      return tenant.name.toLowerCase().includes(s) || tenant.slug.toLowerCase().includes(s);
    }
    return true;
  });

  const handleSelectAll = () => {
    setSelectedTenants(
      selectedTenants.length === filteredTenants.length ? [] : filteredTenants.map(t => t.id)
    );
  };

  const handleBulkSuspend = async () => {
    if (selectedTenants.length === 0) return;
    if (!window.confirm(`Suspend ${selectedTenants.length} tenant(s)?`)) return;
    try {
      await api.post('/api/saas/bulk/tenants/suspend', {
        tenant_ids: selectedTenants,
        reason: 'Bulk suspension by admin'
      });
      setSelectedTenants([]);
      loadTenants();
    } catch {
      toast.error('Failed to suspend tenants');
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Tenants" subtitle={`${tenants.length} total tenants`}>
        {selectedTenants.length > 0 && (
          <>
            <button onClick={handleBulkSuspend} className="px-3 py-2 text-sm bg-amber-600 text-white rounded-lg hover:bg-amber-700 flex items-center gap-1.5">
              <Ban size={14} /> Suspend ({selectedTenants.length})
            </button>
            <button onClick={() => setSelectedTenants([])} className="px-3 py-2 text-sm bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300">
              Clear
            </button>
          </>
        )}
        <button
          onClick={() => navigate('/super-admin/tenants/new')}
          className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
        >
          <Plus size={16} /> New Tenant
        </button>
      </PageHeader>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Search tenants..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && loadTenants()}
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="trial">Trial</option>
            <option value="suspended">Suspended</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select value={planFilter} onChange={e => setPlanFilter(e.target.value)} className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
            <option value="all">All Plans</option>
            <option value="basic">Basic</option>
            <option value="pro">Pro</option>
            <option value="enterprise">Enterprise</option>
          </select>
          <select value={healthFilter} onChange={e => setHealthFilter(e.target.value)} className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
            <option value="all">All health</option>
            <option value="healthy">Healthy</option>
            <option value="watch">Watch</option>
            <option value="at_risk">At risk</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 w-10">
                <input type="checkbox" checked={selectedTenants.length === filteredTenants.length && filteredTenants.length > 0} onChange={handleSelectAll} className="rounded border-gray-300 text-indigo-600" />
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tenant</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Plan</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Health</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Created</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredTenants.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-gray-400">
                  <Users className="mx-auto mb-2" size={24} />
                  No tenants found
                </td>
              </tr>
            ) : (
              filteredTenants.map(tenant => (
                <tr key={tenant.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => navigate(`/super-admin/tenants/${tenant.id}`)}>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={selectedTenants.includes(tenant.id)} onChange={() => handleSelectTenant(tenant.id)} className="rounded border-gray-300 text-indigo-600" />
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{tenant.name}</p>
                    <p className="text-xs text-gray-400">{tenant.slug}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={tenant.plan} />
                  </td>
                  <td className="px-4 py-3">
                    <HealthCell tier={tenant.health_tier} score={tenant.health_score} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={tenant.subscription_status} />
                  </td>
                  <td className="px-4 py-3 text-gray-500">{formatDate(tenant.created_at)}</td>
                  <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => navigate(`/super-admin/tenants/${tenant.id}`)}
                      className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
                    >
                      <Eye size={16} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HealthCell({ tier, score }) {
  const label = (tier || '—').replace(/_/g, ' ');
  const styles = {
    healthy: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    watch: 'bg-amber-50 text-amber-900 border-amber-200',
    at_risk: 'bg-red-50 text-red-800 border-red-200',
    unknown: 'bg-gray-50 text-gray-600 border-gray-200',
  };
  const cls = styles[tier] || styles.unknown;
  return (
    <div className="flex flex-col gap-0.5">
      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border capitalize w-fit ${cls}`}>
        {label}
      </span>
      {score != null && <span className="text-[10px] text-gray-400">Score {score}</span>}
    </div>
  );
}

export default TenantManagement;
