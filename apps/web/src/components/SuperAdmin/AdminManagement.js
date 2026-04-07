import React, { useState, useEffect, useCallback } from 'react';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import {
  UserCog, Plus, Edit3, Trash2, X, Save, Shield,
  Eye, EyeOff, Loader2, CheckCircle, XCircle
} from 'lucide-react';
import { Loading, PageHeader, formatDate } from './ui';

const ROLES = [
  { id: 'super_admin', label: 'Super Admin', desc: 'Full access to all features' },
  { id: 'support_admin', label: 'Support Admin', desc: 'Manage tickets and tenants' },
  { id: 'readonly_admin', label: 'Read-Only Admin', desc: 'View only, no modifications' },
];

function AdminManagement() {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    username: '', email: '', password: '', full_name: '', role: 'super_admin'
  });

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/super-admin/admins');
      setAdmins(res.data || []);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.error || 'Failed to load admins');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const resetForm = () => {
    setForm({ username: '', email: '', password: '', full_name: '', role: 'super_admin' });
    setEditingId(null);
    setShowForm(false);
    setShowPassword(false);
  };

  const handleEdit = (admin) => {
    setForm({
      username: admin.username,
      email: admin.email,
      password: '',
      full_name: admin.full_name || '',
      role: admin.role || 'super_admin',
    });
    setEditingId(admin.id);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.username || !form.email) {
      toast.error('Username and email are required');
      return;
    }
    if (!editingId && !form.password) {
      toast.error('Password is required for new admin');
      return;
    }
    try {
      setSaving(true);
      const payload = { ...form };
      if (!payload.password) delete payload.password;

      if (editingId) {
        await api.put(`/api/super-admin/admins/${editingId}`, payload);
        toast.success('Admin updated');
      } else {
        await api.post('/api/super-admin/admins', payload);
        toast.success('Admin created');
      }
      resetForm();
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save');
    } finally { setSaving(false); }
  };

  const handleDeactivate = async (id) => {
    if (!window.confirm('Deactivate this admin? They will no longer be able to log in.')) return;
    try {
      await api.delete(`/api/super-admin/admins/${id}`);
      toast.success('Admin deactivated');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to deactivate');
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Users" subtitle="Manage super admin accounts">
        <button
          onClick={() => setShowForm(true)}
          className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
        >
          <Plus size={16} /> New Admin
        </button>
      </PageHeader>

      {/* Create / Edit Form */}
      {showForm && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">{editingId ? 'Edit Admin' : 'New Admin'}</h3>
            <button onClick={resetForm} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Username *</label>
              <input type="text" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
              <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
              <input type="text" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Password {editingId ? '(leave blank to keep)' : '*'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 pr-10 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2">Role</label>
              <div className="grid grid-cols-3 gap-2">
                {ROLES.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setForm({ ...form, role: r.id })}
                    className={`text-left p-3 rounded-lg border-2 transition-all ${
                      form.role === r.id
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <p className="text-sm font-medium">{r.label}</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">{r.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {editingId ? 'Update' : 'Create'} Admin
            </button>
            <button onClick={resetForm} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">Cancel</button>
          </div>
        </div>
      )}

      {/* Admin List */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Admin</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Role</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Last Login</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {admins.map(admin => (
              <tr key={admin.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center">
                      <Shield size={14} />
                    </div>
                    <div>
                      <p className="font-medium text-gray-900">{admin.full_name || admin.username}</p>
                      <p className="text-xs text-gray-400">{admin.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 capitalize">
                    {(admin.role || 'super_admin').replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {admin.is_active ? (
                    <span className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle size={12} /> Active</span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-red-500"><XCircle size={12} /> Inactive</span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-500">
                  {admin.last_login_at ? formatDate(admin.last_login_at, 'datetime') : 'Never'}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => handleEdit(admin)} className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded">
                      <Edit3 size={14} />
                    </button>
                    {admin.is_active && (
                      <button onClick={() => handleDeactivate(admin.id)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {admins.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-12 text-center text-gray-400">No admin users</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default AdminManagement;
