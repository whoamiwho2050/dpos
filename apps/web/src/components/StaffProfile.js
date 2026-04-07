import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  User, Hash, Save, ChevronRight, Calendar,
  TrendingUp, DollarSign, ShoppingCart, Clock
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import api from '../api';
import { staffAPI, schedulingAPI } from '../api';
import RolesPermissions from './RolesPermissions';

const TABS = [
  { id: 'profile',      label: 'Profile' },
  { id: 'security',     label: 'Security' },
  { id: 'permissions',  label: 'Permissions' },
  { id: 'schedule',     label: 'Schedule' },
  { id: 'performance',  label: 'Performance' },
];

function StaffProfile() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'profile';
  const { user: currentUser } = useAuth();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [roles, setRoles] = useState([]);

  // Profile form
  const [profileForm, setProfileForm] = useState({});

  // PIN state
  const [pinModal, setPinModal] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinLoading, setPinLoading] = useState(false);

  // Schedule tab
  const [schedules, setSchedules] = useState([]);
  const [schedulesLoading, setSchedulesLoading] = useState(false);

  // Performance tab
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsFilters, setStatsFilters] = useState({
    startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
  });

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [userRes, rolesRes] = await Promise.all([
          api.get(`/users/${id}`),
          api.get('/roles')
        ]);
        const u = userRes.data;
        setUser(u);
        setRoles(rolesRes.data || []);
        setProfileForm({
          email: u.email || '',
          role: u.role || 'cashier',
          is_active: u.is_active !== 0,
          position: u.position || '',
          employee_id: u.employee_id || '',
          hire_date: u.hire_date ? u.hire_date.split('T')[0] : '',
          hourly_rate: u.hourly_rate ?? ''
        });
      } catch (err) {
        toast.error('Failed to load staff profile');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  // Lazy-load schedule when tab is activated
  useEffect(() => {
    if (activeTab === 'schedule' && schedules.length === 0 && !schedulesLoading) {
      setSchedulesLoading(true);
      const today = new Date().toISOString().split('T')[0];
      const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      schedulingAPI.getAll({ user_id: id, startDate: today, endDate: future })
        .then(res => setSchedules(res.data || []))
        .catch(() => toast.error('Failed to load schedule'))
        .finally(() => setSchedulesLoading(false));
    }
  }, [activeTab, id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lazy-load performance when tab is activated
  useEffect(() => {
    if (activeTab === 'performance') {
      setStatsLoading(true);
      staffAPI.getStats(id, statsFilters)
        .then(res => setStats(res.data))
        .catch(() => toast.error('Failed to load performance data'))
        .finally(() => setStatsLoading(false));
    }
  }, [activeTab, id, statsFilters]);

  const setTab = (tab) => setSearchParams({ tab });

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/users/${id}`, {
        username: user.username,
        email: profileForm.email,
        role: profileForm.role,
        is_active: profileForm.is_active,
        position: profileForm.position || null,
        employee_id: profileForm.employee_id || null,
        hire_date: profileForm.hire_date || null,
        hourly_rate: profileForm.hourly_rate !== '' ? parseFloat(profileForm.hourly_rate) : null
      });
      toast.success('Profile saved');
      setUser(prev => ({ ...prev, ...profileForm }));
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  // PIN handlers
  const handleSetPin = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinValue)) {
      setPinError('PIN must be exactly 4 digits (0–9)');
      return;
    }
    setPinLoading(true);
    setPinError('');
    try {
      await api.put(`/auth/users/${id}/pin`, { pin: pinValue });
      toast.success('PIN set successfully');
      setPinModal(false);
      setUser(prev => ({ ...prev, pin_enabled: 1 }));
    } catch (err) {
      const d = err.response?.data;
      setPinError(d?.error || 'Failed to set PIN');
    } finally {
      setPinLoading(false);
    }
  };

  const handleResetPin = async () => {
    if (!window.confirm('Reset this PIN? The staff member will not be able to log in until a new PIN is set.')) return;
    try {
      await api.delete(`/auth/users/${id}/pin`);
      toast.success('PIN reset');
      setUser(prev => ({ ...prev, pin_enabled: 0 }));
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to reset PIN');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="text-center py-16 text-gray-500">
        <User className="w-16 h-16 mx-auto mb-4 text-gray-300" />
        <p className="text-lg font-medium">Staff member not found</p>
        <Link to="/staff" className="text-primary-600 hover:underline text-sm mt-2 inline-block">← Back to Staff</Link>
      </div>
    );
  }

  const isCurrentUser = parseInt(id) === currentUser?.id;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Link to="/staff" className="hover:text-primary-600">Staff</Link>
        <ChevronRight className="w-4 h-4" />
        <span className="font-medium text-gray-900">{user.username}</span>
        {isCurrentUser && <Badge variant="primary" size="sm">You</Badge>}
      </div>

      {/* Profile header */}
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-gradient-to-r from-primary-600 to-primary-700 flex items-center justify-center text-white text-2xl font-bold">
          {user.username?.charAt(0).toUpperCase()}
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{user.username}</h1>
          <div className="flex items-center gap-2 mt-1">
            {user.position && <span className="text-sm text-gray-500">{user.position}</span>}
            <Badge variant={user.is_active ? 'success' : 'danger'} size="sm">
              {user.is_active ? 'Active' : 'Inactive'}
            </Badge>
            <Badge variant={user.role === 'admin' ? 'danger' : user.role === 'manager' ? 'warning' : 'default'} size="sm" className="capitalize">
              {user.role}
            </Badge>
            {user.pin_enabled ? (
              <span className="flex items-center gap-1 text-xs text-green-600 bg-green-50 border border-green-200 rounded-lg px-2 py-0.5">
                <Hash className="w-3 h-3" /> PIN active
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-gray-400 bg-gray-50 border border-gray-200 rounded-lg px-2 py-0.5">
                <Hash className="w-3 h-3" /> No PIN
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tab nav */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-1" aria-label="Profile tabs">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setTab(tab.id)}
              className={`
                px-4 py-2.5 text-sm font-medium border-b-2 transition-colors
                ${activeTab === tab.id
                  ? 'border-primary-500 text-primary-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }
              `}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* ── PROFILE TAB ── */}
      {activeTab === 'profile' && (
        <Card>
          <Card.Header>
            <Card.Title>Profile</Card.Title>
          </Card.Header>
          <Card.Content>
            <form onSubmit={saveProfile} className="space-y-4 max-w-lg">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Username</label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed"
                  value={user.username}
                  disabled
                />
                <p className="text-xs text-gray-400 mt-1">Username cannot be changed after creation</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  value={profileForm.email}
                  onChange={e => setProfileForm(p => ({ ...p, email: e.target.value }))}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                <select
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  value={profileForm.role}
                  onChange={e => setProfileForm(p => ({ ...p, role: e.target.value }))}
                >
                  {roles.length > 0 ? (
                    roles.map(r => (
                      <option key={r.id} value={r.name}>{r.name.charAt(0).toUpperCase() + r.name.slice(1)}</option>
                    ))
                  ) : (
                    <>
                      <option value="cashier">Cashier</option>
                      <option value="kitchen">Kitchen Staff</option>
                      <option value="manager">Manager</option>
                      <option value="admin">Admin</option>
                    </>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Position / Job Title</label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="e.g. Head Chef"
                    value={profileForm.position}
                    onChange={e => setProfileForm(p => ({ ...p, position: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Employee ID</label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="e.g. EMP-001"
                    value={profileForm.employee_id}
                    onChange={e => setProfileForm(p => ({ ...p, employee_id: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hire Date</label>
                  <input
                    type="date"
                    className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                    value={profileForm.hire_date}
                    onChange={e => setProfileForm(p => ({ ...p, hire_date: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hourly Rate ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="0.00"
                    value={profileForm.hourly_rate}
                    onChange={e => setProfileForm(p => ({ ...p, hourly_rate: e.target.value }))}
                  />
                </div>
              </div>

              {!isCurrentUser && (
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="prof_is_active"
                    className="w-4 h-4 text-primary-600 rounded"
                    checked={profileForm.is_active}
                    onChange={e => setProfileForm(p => ({ ...p, is_active: e.target.checked }))}
                  />
                  <label htmlFor="prof_is_active" className="text-sm font-medium text-gray-700">Active</label>
                </div>
              )}

              <div className="pt-2">
                <Button type="submit" disabled={saving}>
                  <Save className="w-4 h-4 mr-2" />
                  {saving ? 'Saving…' : 'Save Profile'}
                </Button>
              </div>
            </form>
          </Card.Content>
        </Card>
      )}

      {/* ── SECURITY TAB ── */}
      {activeTab === 'security' && (
        <div className="space-y-4">
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Hash className="w-5 h-5" />
                Terminal PIN
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-700">
                    {user.pin_enabled
                      ? 'A 4-digit PIN is set. The staff member can log in at any terminal.'
                      : 'No PIN set. This staff member cannot log in at a terminal.'}
                  </p>
                  {user.pin_enabled && user.pin_set_at && (
                    <p className="text-xs text-gray-400 mt-1">
                      Last updated: {new Date(user.pin_set_at).toLocaleString()}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={user.pin_enabled ? 'secondary' : 'default'}
                    onClick={() => { setPinValue(''); setPinError(''); setPinModal(true); }}
                  >
                    {user.pin_enabled ? 'Change PIN' : 'Set PIN'}
                  </Button>
                  {user.pin_enabled && (
                    <Button size="sm" variant="danger" onClick={handleResetPin}>
                      Remove PIN
                    </Button>
                  )}
                </div>
              </div>
            </Card.Content>
          </Card>

          <Card>
            <Card.Header>
              <Card.Title>Password</Card.Title>
            </Card.Header>
            <Card.Content>
              <p className="text-sm text-gray-600">
                {isCurrentUser
                  ? 'To change your password, go to your account settings.'
                  : 'Staff members can change their own password via account settings. Admins can delete and recreate the account if a reset is needed.'}
              </p>
            </Card.Content>
          </Card>
        </div>
      )}

      {/* ── PERMISSIONS TAB ── */}
      {activeTab === 'permissions' && (
        <RolesPermissions initialUserId={parseInt(id)} />
      )}

      {/* ── SCHEDULE TAB ── */}
      {activeTab === 'schedule' && (
        <Card>
          <Card.Header>
            <Card.Title className="flex items-center gap-2">
              <Calendar className="w-5 h-5" />
              Upcoming Shifts
            </Card.Title>
            <Link to="/scheduling">
              <Button size="sm" variant="ghost">
                Full Schedule →
              </Button>
            </Link>
          </Card.Header>
          <Card.Content>
            {schedulesLoading ? (
              <div className="py-8 flex justify-center"><Spinner /></div>
            ) : schedules.length === 0 ? (
              <div className="text-center py-10 text-gray-500">
                <Calendar className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p>No upcoming shifts scheduled</p>
                <Link to="/scheduling" className="text-primary-600 hover:underline text-sm mt-1 inline-block">
                  Go to Scheduling →
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {schedules.map(s => (
                  <div key={s.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="flex items-center gap-3">
                      <Clock className="w-4 h-4 text-gray-400" />
                      <div>
                        <p className="font-medium text-sm text-gray-900">
                          {new Date(s.shift_date).toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' })}
                        </p>
                        <p className="text-xs text-gray-500">{s.start_time} – {s.end_time}</p>
                      </div>
                    </div>
                    {s.role && (
                      <Badge variant="default" size="sm" className="capitalize">{s.role}</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card.Content>
        </Card>
      )}

      {/* ── PERFORMANCE TAB ── */}
      {activeTab === 'performance' && (
        <div className="space-y-4">
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5" />
                Performance
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="flex gap-4 mb-6">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">From</label>
                  <input
                    type="date"
                    className="px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                    value={statsFilters.startDate}
                    onChange={e => setStatsFilters(f => ({ ...f, startDate: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
                  <input
                    type="date"
                    className="px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                    value={statsFilters.endDate}
                    onChange={e => setStatsFilters(f => ({ ...f, endDate: e.target.value }))}
                  />
                </div>
              </div>

              {statsLoading ? (
                <div className="py-8 flex justify-center"><Spinner /></div>
              ) : !stats ? (
                <div className="text-center py-10 text-gray-500">
                  <TrendingUp className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p>No performance data available</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-blue-50 rounded-xl p-4 border border-blue-100">
                    <div className="flex items-center gap-2 mb-1">
                      <ShoppingCart className="w-4 h-4 text-blue-500" />
                      <span className="text-xs font-medium text-blue-700">Total Orders</span>
                    </div>
                    <p className="text-2xl font-bold text-blue-900">{stats.total_orders || 0}</p>
                  </div>
                  <div className="bg-green-50 rounded-xl p-4 border border-green-100">
                    <div className="flex items-center gap-2 mb-1">
                      <DollarSign className="w-4 h-4 text-green-500" />
                      <span className="text-xs font-medium text-green-700">Total Sales</span>
                    </div>
                    <p className="text-2xl font-bold text-green-900">
                      ${parseFloat(stats.total_sales || 0).toFixed(2)}
                    </p>
                  </div>
                  <div className="bg-purple-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-1">
                      <TrendingUp className="w-4 h-4 text-purple-500" />
                      <span className="text-xs font-medium text-purple-700">Avg Order</span>
                    </div>
                    <p className="text-2xl font-bold text-purple-900">
                      ${parseFloat(stats.avg_order_value || 0).toFixed(2)}
                    </p>
                  </div>
                  <div className="bg-amber-50 rounded-xl p-4 border border-amber-100">
                    <div className="flex items-center gap-2 mb-1">
                      <User className="w-4 h-4 text-amber-500" />
                      <span className="text-xs font-medium text-amber-700">Dine-in Orders</span>
                    </div>
                    <p className="text-2xl font-bold text-amber-900">{stats.dine_in_orders || 0}</p>
                  </div>
                </div>
              )}
            </Card.Content>
          </Card>
        </div>
      )}

      {/* PIN Modal */}
      <Modal
        isOpen={pinModal}
        onClose={() => setPinModal(false)}
        title={`${user.pin_enabled ? 'Change' : 'Set'} PIN — ${user.username}`}
      >
        <form onSubmit={handleSetPin}>
          <div className="space-y-4">
            <p className="text-sm text-gray-500">
              Set a 4-digit PIN for <strong>{user.username}</strong>.
              They will use this PIN to log in at a terminal.
            </p>

            <div className="flex justify-center gap-3 py-4">
              {[0,1,2,3].map(i => (
                <div
                  key={i}
                  className={`w-4 h-4 rounded-full border-2 transition-all
                    ${i < pinValue.length
                      ? 'bg-gray-900 border-gray-900 scale-110'
                      : 'bg-transparent border-gray-300'}`}
                />
              ))}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">4-Digit PIN</label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={pinValue}
                onChange={e => { setPinValue(e.target.value.replace(/\D/g, '')); setPinError(''); }}
                placeholder="••••"
                className="w-full text-center text-2xl tracking-widest border border-gray-300 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-gray-900"
                autoFocus
                required
              />
            </div>

            {pinError && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
                {pinError}
              </div>
            )}
            <p className="text-xs text-gray-400">PINs must be unique across all staff on this account.</p>
          </div>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setPinModal(false)}>Cancel</Button>
            <Button type="submit" disabled={pinLoading || pinValue.length !== 4}>
              {pinLoading ? 'Saving…' : 'Set PIN'}
            </Button>
          </Modal.Footer>
        </form>
      </Modal>
    </div>
  );
}

export default StaffProfile;
