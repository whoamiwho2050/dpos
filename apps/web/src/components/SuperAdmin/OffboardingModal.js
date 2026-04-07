import React, { useState } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  X, AlertTriangle, Ban, XCircle, Trash2,
  Download, Loader2, CheckCircle, RefreshCw
} from 'lucide-react';
import { StatusBadge } from './ui';

function OffboardingModal({ tenant, onClose, onUpdate, action: initialAction }) {
  const [action, setAction] = useState(initialAction || 'suspend');
  const [reason, setReason] = useState('');
  const [immediate, setImmediate] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    try {
      setExporting(true);
      const res = await api.post(`/api/saas/tenants/${tenant.id}/export`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tenant-${tenant.slug}-export.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Data exported successfully');
    } catch {
      toast.error('Failed to export data');
    } finally {
      setExporting(false);
    }
  };

  const handleExecute = async () => {
    try {
      setLoading(true);

      if (action === 'suspend') {
        await api.post(`/api/saas/tenants/${tenant.id}/suspend`, { reason });
        toast.success('Tenant suspended');
      } else if (action === 'reactivate') {
        await api.post(`/api/saas/tenants/${tenant.id}/reactivate`, {});
        toast.success('Tenant reactivated');
      } else if (action === 'cancel') {
        await api.post(`/api/saas/tenants/${tenant.id}/cancel`, { reason, immediate });
        toast.success('Tenant cancelled');
      } else if (action === 'delete') {
        if (deleteConfirm !== tenant.slug) {
          toast.error(`Type "${tenant.slug}" to confirm deletion`);
          setLoading(false);
          return;
        }
        await api.delete(`/api/saas/tenants/${tenant.id}`);
        toast.success('Tenant marked for deletion');
      }

      if (onUpdate) onUpdate();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Operation failed');
    } finally {
      setLoading(false);
    }
  };

  const actions = [
    { id: 'suspend', label: 'Suspend', icon: Ban, color: 'text-amber-600 bg-amber-50 border-amber-200', desc: 'Temporarily disable access. Can be reactivated.' },
    { id: 'reactivate', label: 'Reactivate', icon: RefreshCw, color: 'text-emerald-600 bg-emerald-50 border-emerald-200', desc: 'Restore access for a suspended tenant.', show: tenant.subscription_status === 'suspended' || tenant.subscription_status === 'cancelled' },
    { id: 'cancel', label: 'Cancel', icon: XCircle, color: 'text-orange-600 bg-orange-50 border-orange-200', desc: 'Cancel subscription. Access until period end.' },
    { id: 'delete', label: 'Delete', icon: Trash2, color: 'text-red-600 bg-red-50 border-red-200', desc: 'Permanently remove tenant and all data.' },
  ];

  const visibleActions = actions.filter(a => a.show !== false);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Tenant Lifecycle</h2>
            <p className="text-sm text-gray-500">{tenant.name} ({tenant.slug})</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Current Status */}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-gray-500">Current status:</span>
            <StatusBadge status={tenant.subscription_status} />
          </div>

          {/* Action Selection */}
          <div className="grid grid-cols-2 gap-2">
            {visibleActions.map(a => {
              const Icon = a.icon;
              return (
                <button
                  key={a.id}
                  onClick={() => setAction(a.id)}
                  className={`text-left p-3 rounded-lg border-2 transition-all ${
                    action === a.id ? a.color + ' border-current' : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <Icon size={16} className="mb-1" />
                  <p className="text-sm font-medium">{a.label}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">{a.desc}</p>
                </button>
              );
            })}
          </div>

          {/* Action-specific forms */}
          {(action === 'suspend' || action === 'cancel') && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Reason</label>
              <textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                placeholder="Reason for this action..."
              />
            </div>
          )}

          {action === 'cancel' && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={immediate}
                onChange={e => setImmediate(e.target.checked)}
                className="rounded border-gray-300 text-indigo-600"
              />
              <span className="text-sm text-gray-700">Cancel immediately (otherwise at end of billing period)</span>
            </label>
          )}

          {action === 'delete' && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 space-y-3">
              <div className="flex items-start gap-2">
                <AlertTriangle size={18} className="text-red-500 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-sm font-medium text-red-800">This action cannot be undone</p>
                  <p className="text-xs text-red-600 mt-1">All tenant data including orders, menu items, users, and settings will be permanently removed.</p>
                </div>
              </div>
              <div>
                <label className="block text-xs text-red-700 mb-1">
                  Type <strong>{tenant.slug}</strong> to confirm:
                </label>
                <input
                  type="text"
                  value={deleteConfirm}
                  onChange={e => setDeleteConfirm(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-red-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:outline-none bg-white"
                  placeholder={tenant.slug}
                />
              </div>
            </div>
          )}

          {/* Export option */}
          {(action === 'cancel' || action === 'delete') && (
            <button
              onClick={handleExport}
              disabled={exporting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Export tenant data before proceeding
            </button>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 p-6 border-t border-gray-200">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">
            Cancel
          </button>
          <button
            onClick={handleExecute}
            disabled={loading || (action === 'delete' && deleteConfirm !== tenant.slug)}
            className={`px-4 py-2 text-sm text-white rounded-lg flex items-center gap-2 disabled:opacity-50 ${
              action === 'delete' ? 'bg-red-600 hover:bg-red-700' :
              action === 'reactivate' ? 'bg-emerald-600 hover:bg-emerald-700' :
              'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
            {action === 'suspend' && 'Suspend Tenant'}
            {action === 'reactivate' && 'Reactivate Tenant'}
            {action === 'cancel' && 'Cancel Subscription'}
            {action === 'delete' && 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default OffboardingModal;
