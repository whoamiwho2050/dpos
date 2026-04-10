import { useState, useEffect, useCallback } from 'react';
import { Users, Plus, User, Mail, X, Save, Crown, Briefcase } from 'lucide-react';

const ROLE_CONFIG = {
  owner: { label: 'Owner', icon: Crown, color: 'bg-amber-50 text-amber-700' },
  manager: { label: 'Manager', icon: Briefcase, color: 'bg-blue-50 text-blue-700' },
  staff: { label: 'Staff', icon: User, color: 'bg-gray-100 text-gray-700' },
};

export default function TeamTab({ api }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'staff' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/vendor/team');
      setMembers(Array.isArray(data) ? data : data?.members || []);
    } catch {
      // silently ignore
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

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

  const handleRemove = async (member) => {
    if (!window.confirm(`Remove ${member.name || member.email} from the team?`)) return;
    try {
      await api.delete(`/api/vendor/team/${member.id}`);
      load();
    } catch {
      // silently ignore
    }
  };

  const closeForm = () => {
    setShowForm(false);
    setError('');
    setForm({ name: '', email: '', password: '', role: 'staff' });
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Users size={20} className="text-teal-600" />
            Team
          </h2>
          <p className="mt-1 text-sm text-slate-500">Manage staff accounts and roles</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 transition-colors"
        >
          <Plus size={16} />
          Add Member
        </button>
      </div>

      {/* Role Legend */}
      <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
        {Object.entries(ROLE_CONFIG).map(([role, config]) => {
          const Icon = config.icon;
          return (
            <div key={role} className="flex items-center gap-2">
              <Icon size={14} className="text-slate-500" />
              <span className="text-slate-600">
                <span className="font-medium">{config.label}:</span>{' '}
                {role === 'owner'
                  ? 'Full access, billing, team management'
                  : role === 'manager'
                  ? 'Menu, offers, orders, redemptions'
                  : 'Redemptions and order status only'}
              </span>
            </div>
          );
        })}
      </div>

      {/* Member List */}
      {members.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 py-16 text-center">
          <Users size={40} className="mb-3 text-slate-300" />
          <p className="text-slate-500">No team members yet. Add your first team member.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {members.map((member) => {
            const role = member.role || 'staff';
            const config = ROLE_CONFIG[role] || ROLE_CONFIG.staff;
            const RoleIcon = config.icon;
            return (
              <div
                key={member.id}
                className="relative flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100">
                  <User size={20} className="text-slate-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-800 truncate">
                    {member.name || 'Team Member'}
                  </div>
                  <div className="flex items-center gap-1 text-sm text-slate-500 truncate">
                    <Mail size={12} className="shrink-0" />
                    <span className="truncate">{member.email}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${config.color}`}>
                      <RoleIcon size={11} />
                      {config.label}
                    </span>
                  </div>
                  {(member.created_at || member.createdAt) && (
                    <div className="mt-1 text-xs text-slate-400">
                      Added{' '}
                      {new Date(member.created_at || member.createdAt).toLocaleDateString('en-AU')}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => handleRemove(member)}
                  className="absolute right-3 top-3 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 transition-colors"
                  title="Remove member"
                >
                  <X size={15} />
                </button>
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
              <h3 className="text-lg font-semibold text-slate-800">Add Team Member</h3>
              <button
                onClick={closeForm}
                className="rounded p-1 text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.name}
                  onChange={update('name')}
                  placeholder="Full name"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
                <input
                  type="email"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.email}
                  onChange={update('email')}
                  placeholder="email@example.com"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
                <input
                  type="password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.password}
                  onChange={update('password')}
                  placeholder="Min 6 characters"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Role</label>
                <select
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.role}
                  onChange={update('role')}
                >
                  <option value="staff">Staff</option>
                  <option value="manager">Manager</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
                >
                  <Save size={15} />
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
