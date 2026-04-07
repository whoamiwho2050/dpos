import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Edit, Trash2, User, Shield, UserCheck, UserX, KeyRound, Hash } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import api from '../api';

function UserManagement() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  // Post-create PIN prompt
  const [newlyCreatedUser, setNewlyCreatedUser] = useState(null);

  // PIN management state
  const [pinModal, setPinModal] = useState(null);  // { user } | null
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinLoading, setPinLoading] = useState(false);

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'cashier',
    is_active: true,
    position: '',
    employee_id: '',
    hire_date: '',
    hourly_rate: ''
  });
  const { user: currentUser } = useAuth();

  useEffect(() => {
    loadUsers();
    loadRoles();
  }, []);

  const loadRoles = async () => {
    try {
      const res = await api.get('/roles');
      setRoles(res.data || []);
    } catch (err) {
      console.error('Error loading roles:', err);
    }
  };

  const loadUsers = async () => {
    try {
      const res = await api.get('/users');
      setUsers(res.data);
      setLoading(false);
    } catch (error) {
      console.error('Error loading users:', error);
      setLoading(false);
    }
  };

  const handleOpenModal = (user = null) => {
    if (user) {
      setFormData({
        username: user.username,
        email: user.email || '',
        password: '',
        role: user.role,
        is_active: user.is_active !== 0,
        position: user.position || '',
        employee_id: user.employee_id || '',
        hire_date: user.hire_date ? user.hire_date.split('T')[0] : '',
        hourly_rate: user.hourly_rate ?? ''
      });
      setEditingUser(user);
    } else {
      setFormData({
        username: '',
        email: '',
        password: '',
        role: 'cashier',
        is_active: true,
        position: '',
        employee_id: '',
        hire_date: '',
        hourly_rate: ''
      });
      setEditingUser(null);
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingUser) {
        await api.put(`/users/${editingUser.id}`, {
          username: formData.username,
          email: formData.email,
          role: formData.role,
          is_active: formData.is_active,
          position: formData.position || null,
          employee_id: formData.employee_id || null,
          hire_date: formData.hire_date || null,
          hourly_rate: formData.hourly_rate !== '' ? parseFloat(formData.hourly_rate) : null
        });
        toast.success('User updated successfully');
        loadUsers();
        setShowModal(false);
      } else {
        const res = await api.post('/users', {
          username: formData.username,
          email: formData.email,
          password: formData.password,
          role: formData.role,
          is_active: true
        });
        // Persist profile fields via PUT (POST only sets core fields)
        const hasProfileData = formData.position || formData.employee_id || formData.hire_date || formData.hourly_rate !== '';
        if (hasProfileData && res.data?.id) {
          await api.put(`/users/${res.data.id}`, {
            username: formData.username,
            email: formData.email,
            role: formData.role,
            is_active: true,
            position: formData.position || null,
            employee_id: formData.employee_id || null,
            hire_date: formData.hire_date || null,
            hourly_rate: formData.hourly_rate !== '' ? parseFloat(formData.hourly_rate) : null
          });
        }
        toast.success('User created successfully');
        loadUsers();
        setShowModal(false);
        // Offer PIN setup for the new user
        setNewlyCreatedUser({ id: res.data.id, username: formData.username });
      }
    } catch (error) {
      toast.error('Error saving user: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this user?')) {
      try {
        await api.delete(`/users/${id}`);
        toast.success('User deleted successfully');
        loadUsers();
      } catch (error) {
        toast.error('Error deleting user: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  // ── PIN handlers ────────────────────────────────────────────────────────
  const openPinModal = (user) => {
    setPinModal({ user });
    setPinValue('');
    setPinError('');
  };

  const handleSetPin = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinValue)) {
      setPinError('PIN must be exactly 4 digits (0–9)');
      return;
    }
    setPinLoading(true);
    setPinError('');
    try {
      await api.put(`/auth/users/${pinModal.user.id}/pin`, { pin: pinValue });
      toast.success(`PIN set for ${pinModal.user.username}`);
      setPinModal(null);
      loadUsers();
    } catch (err) {
      const d = err.response?.data;
      if (d?.upgrade_required) {
        setPinError(`${d.message} (${d.current_count}/${d.max_users} users)`);
      } else {
        setPinError(d?.error || 'Failed to set PIN');
      }
    } finally {
      setPinLoading(false);
    }
  };

  const handleResetPin = async (user) => {
    if (!window.confirm(`Reset PIN for ${user.username}? They will not be able to log in until a new PIN is set.`)) return;
    try {
      await api.delete(`/auth/users/${user.id}/pin`);
      toast.success(`PIN reset for ${user.username}`);
      loadUsers();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to reset PIN');
    }
  };

  const getRoleBadge = (role) => {
    const variants = {
      admin: 'danger',
      manager: 'warning',
      cashier: 'info',
      kitchen: 'success'
    };
    return <Badge variant={variants[role] || 'default'} size="sm">{role}</Badge>;
  };

  const getRoleIcon = (role) => {
    switch (role) {
      case 'admin':
        return Shield;
      case 'manager':
        return UserCheck;
      default:
        return User;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Staff</Card.Title>
          <Button onClick={() => handleOpenModal()}>
            <Plus className="w-4 h-4 mr-2" />
            Add Staff
          </Button>
        </Card.Header>
        <Card.Content>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {users.map(user => {
              const RoleIcon = getRoleIcon(user.role);
              const isCurrentUser = user.id === currentUser?.id;

              return (
                <div
                  key={user.id}
                  className={`bg-white border-2 rounded-xl p-4 hover:shadow-lg transition-all duration-200 ${
                    isCurrentUser ? 'border-primary-500 ring-2 ring-primary-200' : 'border-gray-200'
                  }`}
                >
                  <div className="flex items-start gap-3 mb-4">
                    <div className="w-12 h-12 rounded-full bg-gradient-to-r from-primary-600 to-primary-700 flex items-center justify-center text-white">
                      <RoleIcon className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-lg text-gray-900">{user.username}</h3>
                        {isCurrentUser && (
                          <Badge variant="primary" size="sm">You</Badge>
                        )}
                      </div>
                      {user.position && (
                        <p className="text-sm text-gray-500 mt-0.5">{user.position}</p>
                      )}
                      {user.email && !user.position && (
                        <p className="text-sm text-gray-600 mt-1">{user.email}</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 mb-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">Role:</span>
                      {getRoleBadge(user.role)}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">Status:</span>
                      <Badge variant={user.is_active ? 'success' : 'danger'} size="sm">
                        {user.is_active ? (
                          <span className="flex items-center gap-1">
                            <UserCheck className="w-3 h-3" />
                            Active
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <UserX className="w-3 h-3" />
                            Inactive
                          </span>
                        )}
                      </Badge>
                    </div>
                    <div className="text-xs text-gray-500">
                      Last Login: {user.last_login ? new Date(user.last_login).toLocaleString() : 'Never'}
                    </div>
                  </div>

                  {/* PIN status badge */}
                  {user.pin_enabled ? (
                    <div className="flex items-center gap-1 text-xs text-green-600 bg-green-50 border border-green-200 rounded-lg px-2 py-1 mb-2 w-fit">
                      <Hash className="w-3 h-3" />
                      PIN active
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-xs text-gray-400 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 mb-2 w-fit">
                      <Hash className="w-3 h-3" />
                      No PIN
                    </div>
                  )}

                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleOpenModal(user)}
                      className="flex-1"
                    >
                      <Edit className="w-4 h-4 mr-1" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant={user.pin_enabled ? 'warning' : 'ghost'}
                      onClick={() => user.pin_enabled ? handleResetPin(user) : openPinModal(user)}
                      title={user.pin_enabled ? 'Reset PIN' : 'Set PIN'}
                    >
                      <Hash className="w-4 h-4 mr-1" />
                      {user.pin_enabled ? 'Reset PIN' : 'Set PIN'}
                    </Button>
                    <Link to={`/staff/${user.id}`}>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="View Profile"
                      >
                        <KeyRound className="w-4 h-4" />
                      </Button>
                    </Link>
                    {!isCurrentUser && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => handleDelete(user.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {users.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <User className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No staff found. Add your first staff member to get started.</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingUser ? 'Edit Staff Member' : 'Add Staff Member'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Username *</label>
            <input
              type="text"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:bg-gray-100 disabled:cursor-not-allowed"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              required
              disabled={!!editingUser}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
            <input
              type="email"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />
          </div>

          {!editingUser && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Password *</label>
              <input
                type="password"
                className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                required={!editingUser}
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Role *</label>
            <select
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              required
            >
              {roles.length > 0 ? (
                roles.map(r => (
                  <option key={r.id} value={r.name}>{r.name.charAt(0).toUpperCase() + r.name.slice(1)}{r.description ? ` - ${r.description}` : ''}</option>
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

          {editingUser && (
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="is_active"
                className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                checked={formData.is_active}
                onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
              />
              <label htmlFor="is_active" className="text-sm font-medium text-gray-700">
                Active
              </label>
            </div>
          )}

          {/* Employee Details (collapsible) */}
          <details className="border border-gray-200 rounded-lg overflow-hidden">
            <summary className="px-4 py-3 bg-gray-50 cursor-pointer text-sm font-medium text-gray-700 hover:bg-gray-100 select-none">
              Employee Details (optional)
            </summary>
            <div className="px-4 py-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Position / Job Title</label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="e.g. Head Chef"
                    value={formData.position}
                    onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Employee ID</label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="e.g. EMP-001"
                    value={formData.employee_id}
                    onChange={(e) => setFormData({ ...formData, employee_id: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Hire Date</label>
                  <input
                    type="date"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    value={formData.hire_date}
                    onChange={(e) => setFormData({ ...formData, hire_date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Hourly Rate ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="0.00"
                    value={formData.hourly_rate}
                    onChange={(e) => setFormData({ ...formData, hourly_rate: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </details>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {editingUser ? 'Update' : 'Create'}
            </Button>
          </Modal.Footer>
        </form>
      </Modal>

      {/* Post-create PIN prompt */}
      {newlyCreatedUser && (
        <Modal
          isOpen={!!newlyCreatedUser}
          onClose={() => setNewlyCreatedUser(null)}
          title="Set PIN?"
        >
          <div className="space-y-4">
            <p className="text-gray-600">
              <strong>{newlyCreatedUser.username}</strong> was created successfully.
              Would you like to set a PIN so they can log in at a terminal?
            </p>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setNewlyCreatedUser(null)}>
                Skip
              </Button>
              <Button onClick={() => {
                openPinModal(newlyCreatedUser);
                setNewlyCreatedUser(null);
              }}>
                Set PIN
              </Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* ── PIN Set Modal ──────────────────────────────────────────────── */}
      {pinModal && (
        <Modal
          isOpen={!!pinModal}
          onClose={() => setPinModal(null)}
          title={`Set PIN — ${pinModal.user.username}`}
        >
          <form onSubmit={handleSetPin}>
            <div className="space-y-4">
              <p className="text-sm text-gray-500">
                Set a 4-digit PIN for <strong>{pinModal.user.username}</strong>.
                They will use this PIN to clock in on the terminal.
              </p>

              {/* Visual PIN dots */}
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
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  4-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  value={pinValue}
                  onChange={e => { setPinValue(e.target.value.replace(/\D/g,'')); setPinError(''); }}
                  placeholder="••••"
                  className="w-full text-center text-2xl tracking-widest border border-gray-300 rounded-xl px-4 py-3
                    focus:outline-none focus:ring-2 focus:ring-gray-900"
                  autoFocus
                  required
                />
              </div>

              {pinError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
                  {pinError}
                </div>
              )}

              <p className="text-xs text-gray-400">
                PINs must be unique across all staff on this account.
              </p>
            </div>

            <Modal.Footer>
              <Button type="button" variant="secondary" onClick={() => setPinModal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pinLoading || pinValue.length !== 4}>
                {pinLoading ? 'Saving…' : 'Set PIN'}
              </Button>
            </Modal.Footer>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default UserManagement;
