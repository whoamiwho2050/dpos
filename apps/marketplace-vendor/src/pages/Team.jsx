import { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Plus,
  Shield,
  User,
  Mail,
  X,
  Save,
  Crown,
  Briefcase,
} from 'lucide-react';
import api from '../api';

const ROLE_CONFIG = {
  owner: { label: 'Owner', icon: Crown, color: 'bg-amber-50 text-amber-700' },
  manager: { label: 'Manager', icon: Briefcase, color: 'bg-blue-50 text-blue-700' },
  staff: { label: 'Staff', icon: User, color: 'bg-gray-100 text-gray-700' },
};

export default function Team() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'staff' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/team');
      setMembers(Array.isArray(data) ? data : data?.members || data?.team || []);
    } catch {
      // silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    setSaving(true);
    try {
      await api.post('/api/vendor/team', form);
      setForm({ name: '', email: '', password: '', role: 'staff' });
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.message || 'Failed to add team member');
    } finally {
      setSaving(false);
    }
  };

  const update = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Team</h1>
          <p className="mt-1 text-sm text-gray-500">Manage staff accounts and roles</p>
        </div>
        <button onClick={() => setShowForm(true)} className="btn-primary">
          <Plus size={16} /> Add Member
        </button>
      </div>

      {/* Role Legend */}
      <div className="flex flex-wrap gap-4 text-sm">
        {Object.entries(ROLE_CONFIG).map(([role, config]) => (
          <div key={role} className="flex items-center gap-2">
            <config.icon size={14} className="text-gray-500" />
            <span className="text-gray-600"><span className="font-medium">{config.label}:</span> {
              role === 'owner' ? 'Full access, billing, team management'
              : role === 'manager' ? 'Menu, offers, orders, redemptions'
              : 'Redemptions and order status only'
            }</span>
          </div>
        ))}
      </div>

      {/* Team list */}
      {members.length === 0 ? (
        <div className="card py-12 text-center">
          <Users size={40} className="mx-auto mb-3 text-gray-300" />
          <p className="text-gray-500">No team members yet. Add your first team member.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {members.map((member) => {
            const role = member.role || 'staff';
            const config = ROLE_CONFIG[role] || ROLE_CONFIG.staff;
            const RoleIcon = config.icon;
            return (
              <div key={member.id} className="card flex items-start gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
                  <User size={22} className="text-gray-500" />
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-gray-900">{member.name || 'Team Member'}</div>
                  <div className="flex items-center gap-1 text-sm text-gray-500">
                    <Mail size={12} />
                    {member.email}
                  </div>
                  <div className="mt-2">
                    <span className={`badge ${config.color}`}>
                      <RoleIcon size={12} className="mr-1" />
                      {config.label}
                    </span>
                  </div>
                  {member.created_at && (
                    <div className="mt-1 text-xs text-gray-400">
                      Added {new Date(member.created_at || member.createdAt).toLocaleDateString('en-AU')}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Member Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Add Team Member</h3>
              <button onClick={() => { setShowForm(false); setError(''); }} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            {error && (
              <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
            )}
            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="label">Name</label>
                <input className="input" value={form.name} onChange={update('name')} required />
              </div>
              <div>
                <label className="label">Email</label>
                <input type="email" className="input" value={form.email} onChange={update('email')} required />
              </div>
              <div>
                <label className="label">Password</label>
                <input type="password" className="input" value={form.password} onChange={update('password')} placeholder="Min 6 characters" required />
              </div>
              <div>
                <label className="label">Role</label>
                <select className="input" value={form.role} onChange={update('role')}>
                  <option value="staff">Staff</option>
                  <option value="manager">Manager</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => { setShowForm(false); setError(''); }} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  <Save size={16} />
                  {saving ? 'Adding...' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
