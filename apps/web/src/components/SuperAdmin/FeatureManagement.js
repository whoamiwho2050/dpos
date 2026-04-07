import React, { useState, useEffect } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import { 
  Search, 
  Zap, 
  CheckCircle, 
  XCircle,
  Plus,
  X,
  Calendar
} from 'lucide-react';
import { Loading, PageHeader, Modal, formatDate } from './ui';

function FeatureManagement() {
  const [tenants, setTenants] = useState([]);
  const [features, setFeatures] = useState([]);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [tenantFeatures, setTenantFeatures] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showOverrideModal, setShowOverrideModal] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (selectedTenant) {
      loadTenantFeatures(selectedTenant);
    }
  }, [selectedTenant]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [tenantsRes, featuresRes] = await Promise.all([
        api.get('/api/saas/tenants'),
        api.get('/api/saas/features/available')
      ]);

      setTenants(tenantsRes.data || []);
      setFeatures(featuresRes.data || []);
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadTenantFeatures = async (tenantId) => {
    try {
      const res = await api.get(`/api/saas/features/tenants/${tenantId}`);
      setTenantFeatures(res.data);
    } catch (error) {
      console.error('Error loading tenant features:', error);
    }
  };

  const handleAddOverride = async (featureKey, enabled, reason, expiresAt) => {
    try {
      await api.post(`/api/saas/features/tenants/${selectedTenant}/override`, {
        feature_key: featureKey,
        enabled,
        reason,
        expires_at: expiresAt
      });
      loadTenantFeatures(selectedTenant);
      setShowOverrideModal(false);
    } catch (error) {
      console.error('Error adding override:', error);
      toast.error('Failed to add feature override');
    }
  };

  const handleRemoveOverride = async (featureKey) => {
    if (!window.confirm('Remove this feature override?')) return;

    try {
      await api.delete(`/api/saas/features/tenants/${selectedTenant}/override/${featureKey}`);
      loadTenantFeatures(selectedTenant);
    } catch (error) {
      console.error('Error removing override:', error);
      toast.error('Failed to remove override');
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Feature Management" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tenant List */}
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-900 mb-4">Select Tenant</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {tenants.map(tenant => (
              <button
                key={tenant.id}
                onClick={() => setSelectedTenant(tenant.id)}
                className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                  selectedTenant === tenant.id
                    ? 'bg-primary-100 text-primary-900'
                    : 'hover:bg-gray-50'
                }`}
              >
                <p className="font-medium">{tenant.name}</p>
                <p className="text-xs text-gray-500">{tenant.slug} - {tenant.plan}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Features */}
        {selectedTenant && tenantFeatures ? (
          <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">
                  {tenants.find(t => t.id === selectedTenant)?.name}
                </h3>
                <p className="text-sm text-gray-600">Plan: {tenantFeatures.tenant.plan.toUpperCase()}</p>
              </div>
              <button
                onClick={() => setShowOverrideModal(true)}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors flex items-center gap-2"
              >
                <Plus size={18} />
                Add Override
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <h4 className="font-medium text-gray-900 mb-2">Plan Features</h4>
                <div className="grid grid-cols-2 gap-2">
                  {tenantFeatures.plan_features.map(feature => (
                    <div key={feature} className="flex items-center gap-2 p-2 bg-gray-50 rounded">
                      <CheckCircle className="text-green-500" size={16} />
                      <span className="text-sm">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {tenantFeatures.overrides && tenantFeatures.overrides.length > 0 && (
                <div>
                  <h4 className="font-medium text-gray-900 mb-2">Feature Overrides</h4>
                  <div className="space-y-2">
                    {tenantFeatures.overrides.map(override => (
                      <div key={override.id} className="flex items-center justify-between p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            {override.enabled ? (
                              <CheckCircle className="text-green-500" size={16} />
                            ) : (
                              <XCircle className="text-red-500" size={16} />
                            )}
                            <span className="font-medium text-sm">{override.feature_key}</span>
                          </div>
                          {override.reason && (
                            <p className="text-xs text-gray-600 mt-1">{override.reason}</p>
                          )}
                          {override.expires_at && (
                            <p className="text-xs text-gray-500 mt-1">
                              Expires: {formatDate(override.expires_at)}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => handleRemoveOverride(override.feature_key)}
                          className="ml-4 text-red-600 hover:text-red-700"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-12 text-center">
            <p className="text-gray-500">Select a tenant to view features</p>
          </div>
        )}
      </div>

      {showOverrideModal && selectedTenant && (
        <OverrideModal
          features={features}
          onClose={() => setShowOverrideModal(false)}
          onSave={handleAddOverride}
        />
      )}
    </div>
  );
}

function OverrideModal({ features, onClose, onSave }) {
  const [formData, setFormData] = useState({
    feature_key: '',
    enabled: true,
    reason: '',
    expires_at: ''
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.feature_key) {
      toast.error('Please select a feature');
      return;
    }
    onSave(formData.feature_key, formData.enabled, formData.reason, formData.expires_at || null);
  };

  return (
    <Modal open title="Add Feature Override" onClose={onClose} maxWidth="max-w-md" footer={
      <div className="flex gap-2 w-full">
        <button type="button" onClick={onClose} className="flex-1 px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">Cancel</button>
        <button onClick={handleSubmit} className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">Add Override</button>
      </div>
    }>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Feature</label>
          <select value={formData.feature_key} onChange={(e) => setFormData({...formData, feature_key: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg" required>
            <option value="">Select feature...</option>
            {features.map(feature => (<option key={feature.key} value={feature.key}>{feature.name}</option>))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
          <select value={formData.enabled ? 'enabled' : 'disabled'} onChange={(e) => setFormData({...formData, enabled: e.target.value === 'enabled'})} className="w-full px-3 py-2 border border-gray-300 rounded-lg">
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
          <textarea value={formData.reason} onChange={(e) => setFormData({...formData, reason: e.target.value})} rows={3} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="Why is this override needed?" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Expires At (optional)</label>
          <input type="datetime-local" value={formData.expires_at} onChange={(e) => setFormData({...formData, expires_at: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg" />
        </div>
      </form>
    </Modal>
  );
}

export default FeatureManagement;
