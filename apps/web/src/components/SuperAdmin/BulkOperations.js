import React, { useState, useEffect } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import { 
  Users, 
  Zap, 
  Ban, 
  Settings,
  CheckCircle,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { Loading, PageHeader } from './ui';

function BulkOperations() {
  const [tenants, setTenants] = useState([]);
  const [selectedTenants, setSelectedTenants] = useState([]);
  const [operation, setOperation] = useState(null);
  const [operationData, setOperationData] = useState({});
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [results, setResults] = useState(null);

  useEffect(() => {
    loadTenants();
  }, []);

  const loadTenants = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/saas/tenants');
      setTenants(res.data || []);
    } catch (error) {
      console.error('Error loading tenants:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTenant = (tenantId) => {
    setSelectedTenants(prev => 
      prev.includes(tenantId)
        ? prev.filter(id => id !== tenantId)
        : [...prev, tenantId]
    );
  };

  const handleSelectAll = () => {
    if (selectedTenants.length === tenants.length) {
      setSelectedTenants([]);
    } else {
      setSelectedTenants(tenants.map(t => t.id));
    }
  };

  const handleSelectOperation = (op) => {
    setOperation(op);
    setOperationData({});
    setResults(null);
  };

  const handleExecute = async () => {
    if (selectedTenants.length === 0) {
      toast.error('Please select at least one tenant');
      return;
    }

    if (!operation) {
      toast.error('Please select an operation');
      return;
    }

    if (!window.confirm(`Execute "${operation.name}" on ${selectedTenants.length} tenant(s)?`)) {
      return;
    }

    try {
      setExecuting(true);
      setResults(null);

      let response;
      switch (operation.id) {
        case 'suspend':
          response = await api.post('/api/saas/bulk/tenants/suspend', {
            tenant_ids: selectedTenants,
            reason: operationData.reason || 'Bulk suspension by admin'
          });
          break;
        case 'update':
          response = await api.post('/api/saas/bulk/tenants/update', {
            tenant_ids: selectedTenants,
            updates: operationData.updates || {}
          });
          break;
        case 'enable_feature':
          response = await api.post('/api/saas/bulk/features/enable', {
            tenant_ids: selectedTenants,
            feature_key: operationData.feature_key,
            enabled: operationData.enabled !== false,
            reason: operationData.reason,
            expires_at: operationData.expires_at
          });
          break;
        case 'notify':
          response = await api.post('/api/saas/bulk/notifications', {
            tenant_ids: selectedTenants,
            subject: operationData.subject,
            message: operationData.message,
            notification_type: operationData.notification_type || 'info'
          });
          break;
        default:
          throw new Error('Unknown operation');
      }

      setResults({
        success: true,
        message: response.data.message || 'Operation completed successfully',
        details: response.data
      });
      setSelectedTenants([]);
      loadTenants();
    } catch (error) {
      setResults({
        success: false,
        message: error.response?.data?.error || 'Operation failed',
        details: error.response?.data
      });
    } finally {
      setExecuting(false);
    }
  };

  const operations = [
    {
      id: 'suspend',
      name: 'Suspend Tenants',
      icon: Ban,
      description: 'Suspend selected tenants',
      form: (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
            <textarea
              value={operationData.reason || ''}
              onChange={(e) => setOperationData({...operationData, reason: e.target.value})}
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              placeholder="Reason for suspension..."
            />
          </div>
        </div>
      )
    },
    {
      id: 'update',
      name: 'Update Tenants',
      icon: Settings,
      description: 'Bulk update tenant properties',
      form: (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Plan</label>
            <select
              value={operationData.updates?.plan || ''}
              onChange={(e) => setOperationData({
                ...operationData,
                updates: {...operationData.updates, plan: e.target.value || undefined}
              })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="">No change</option>
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
            <select
              value={operationData.updates?.subscription_status || ''}
              onChange={(e) => setOperationData({
                ...operationData,
                updates: {...operationData.updates, subscription_status: e.target.value || undefined}
              })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="">No change</option>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>
      )
    },
    {
      id: 'enable_feature',
      name: 'Enable/Disable Feature',
      icon: Zap,
      description: 'Bulk enable or disable a feature',
      form: (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Feature Key</label>
            <input
              type="text"
              value={operationData.feature_key || ''}
              onChange={(e) => setOperationData({...operationData, feature_key: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              placeholder="e.g., online_ordering"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Enable</label>
            <select
              value={operationData.enabled !== false ? 'true' : 'false'}
              onChange={(e) => setOperationData({...operationData, enabled: e.target.value === 'true'})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="true">Enable</option>
              <option value="false">Disable</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
            <textarea
              value={operationData.reason || ''}
              onChange={(e) => setOperationData({...operationData, reason: e.target.value})}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              placeholder="Reason for override..."
            />
          </div>
        </div>
      )
    },
    {
      id: 'notify',
      name: 'Send Notifications',
      icon: Users,
      description: 'Send bulk notifications to tenants',
      form: (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
            <input
              type="text"
              value={operationData.subject || ''}
              onChange={(e) => setOperationData({...operationData, subject: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              placeholder="Notification subject..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Message</label>
            <textarea
              value={operationData.message || ''}
              onChange={(e) => setOperationData({...operationData, message: e.target.value})}
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              placeholder="Notification message..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
            <select
              value={operationData.notification_type || 'info'}
              onChange={(e) => setOperationData({...operationData, notification_type: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>
      )
    }
  ];

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Bulk Operations">
        {selectedTenants.length > 0 && (
          <>
            <span className="text-sm text-gray-600">{selectedTenants.length} selected</span>
            <button onClick={() => setSelectedTenants([])} className="px-3 py-1 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200">Clear</button>
          </>
        )}
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tenant Selection */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">Select Tenants</h3>
            <button
              onClick={handleSelectAll}
              className="text-sm text-primary-600 hover:text-primary-700"
            >
              {selectedTenants.length === tenants.length ? 'Deselect All' : 'Select All'}
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto space-y-2">
            {tenants.map(tenant => (
              <label
                key={tenant.id}
                className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-lg cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selectedTenants.includes(tenant.id)}
                  onChange={() => handleSelectTenant(tenant.id)}
                  className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                <div className="flex-1">
                  <p className="font-medium text-gray-900">{tenant.name}</p>
                  <p className="text-xs text-gray-500">{tenant.slug} - {tenant.plan}</p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Operation Selection */}
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h3 className="font-semibold text-gray-900 mb-4">Operations</h3>
          <div className="space-y-2">
            {operations.map(op => {
              const Icon = op.icon;
              return (
                <button
                  key={op.id}
                  onClick={() => handleSelectOperation(op)}
                  className={`w-full text-left px-4 py-3 rounded-lg border transition-colors ${
                    operation?.id === op.id
                      ? 'border-primary-500 bg-primary-50'
                      : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon size={20} className={operation?.id === op.id ? 'text-primary-600' : 'text-gray-600'} />
                    <div>
                      <p className="font-medium text-gray-900">{op.name}</p>
                      <p className="text-xs text-gray-500">{op.description}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Operation Form */}
      {operation && (
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h3 className="font-semibold text-gray-900 mb-4">{operation.name}</h3>
          {operation.form}
          <div className="mt-6 flex gap-2">
            <button
              onClick={handleExecute}
              disabled={executing || selectedTenants.length === 0}
              className="px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {executing ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  Executing...
                </>
              ) : (
                <>
                  <CheckCircle size={18} />
                  Execute on {selectedTenants.length} tenant(s)
                </>
              )}
            </button>
            <button
              onClick={() => {
                setOperation(null);
                setOperationData({});
                setResults(null);
              }}
              className="px-6 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {results && (
        <div className={`rounded-lg border p-6 ${
          results.success
            ? 'bg-green-50 border-green-200'
            : 'bg-red-50 border-red-200'
        }`}>
          <div className="flex items-start gap-3">
            {results.success ? (
              <CheckCircle className="text-green-600 flex-shrink-0 mt-0.5" size={20} />
            ) : (
              <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
            )}
            <div className="flex-1">
              <p className={`font-medium ${results.success ? 'text-green-800' : 'text-red-800'}`}>
                {results.message}
              </p>
              {results.details && (
                <pre className="mt-2 text-xs text-gray-600 overflow-auto">
                  {JSON.stringify(results.details, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default BulkOperations;
