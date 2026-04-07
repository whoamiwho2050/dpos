import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield, Users, Save, Plus, Trash2,
  Edit, ChevronDown, ChevronRight, AlertTriangle
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import api from '../api';

const MODULE_LABELS = {
  operations: { label: 'Operations', color: 'bg-blue-100 text-blue-800' },
  management: { label: 'Management', color: 'bg-green-100 text-green-800' },
  reports: { label: 'Reports', color: 'bg-purple-100 text-purple-800' },
  admin: { label: 'Admin', color: 'bg-red-100 text-red-800' },
  pos: { label: 'POS Actions', color: 'bg-amber-100 text-amber-800' }
};

function RolesPermissions({ initialUserId = null }) {
  const [activeTab, setActiveTab] = useState('roles');
  const [loading, setLoading] = useState(true);

  // Roles & Permissions
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [rolePermKeys, setRolePermKeys] = useState([]);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState({ name: '', description: '' });

  // User Permissions
  const [users, setUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [userPermData, setUserPermData] = useState(null);
  const [userOverrides, setUserOverrides] = useState([]);

  // Expanded module sections
  const [expandedModules, setExpandedModules] = useState({});

  const loadRolesAndPermissions = useCallback(async () => {
    try {
      const [rolesRes, permsRes] = await Promise.all([
        api.get('/roles'),
        api.get('/permissions')
      ]);
      setRoles(rolesRes.data || []);
      setPermissions(permsRes.data || []);
    } catch (err) {
      console.error('Error loading roles/permissions:', err);
      toast.error(err.response?.data?.error || 'Could not load roles or permissions');
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const res = await api.get('/users');
      setUsers(res.data || []);
    } catch (err) {
      console.error('Error loading users:', err);
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await Promise.all([loadRolesAndPermissions(), loadUsers()]);
      setLoading(false);
    };
    load();
  }, [loadRolesAndPermissions, loadUsers]);

  // Pre-select user when initialUserId prop is provided (e.g. from StaffProfile)
  useEffect(() => {
    if (initialUserId) {
      setActiveTab('user-perms');
      setSelectedUserId(initialUserId);
    }
  }, [initialUserId]);

  // Load role permissions when a role is selected
  useEffect(() => {
    if (selectedRoleId) {
      api.get(`/roles/${selectedRoleId}/permissions`)
        .then(res => setRolePermKeys((res.data || []).map(p => p.key)))
        .catch((err) => {
          setRolePermKeys([]);
          toast.error(err.response?.data?.error || 'Could not load role permissions');
        });
    }
  }, [selectedRoleId]);

  // Load user permissions when a user is selected
  useEffect(() => {
    if (selectedUserId) {
      api.get(`/users/${selectedUserId}/permissions`)
        .then(res => {
          setUserPermData(res.data);
          setUserOverrides(res.data.overrides || []);
        })
        .catch((err) => {
          setUserPermData(null);
          setUserOverrides([]);
          toast.error(err.response?.data?.error || 'Could not load user permissions');
        });
    }
  }, [selectedUserId]);

  // ====== ROLE MANAGEMENT ======
  const toggleRolePermission = (permKey) => {
    setRolePermKeys(prev =>
      prev.includes(permKey) ? prev.filter(k => k !== permKey) : [...prev, permKey]
    );
  };

  const saveRolePermissions = async () => {
    if (!selectedRoleId) return;
    try {
      await api.put(`/roles/${selectedRoleId}/permissions`, {
        permission_keys: rolePermKeys
      });
      toast.success('Role permissions updated');
    } catch (err) {
      toast.error('Error updating permissions');
    }
  };

  const openRoleModal = (role = null) => {
    if (role) {
      setEditingRole(role);
      setRoleForm({ name: role.name, description: role.description || '' });
    } else {
      setEditingRole(null);
      setRoleForm({ name: '', description: '' });
    }
    setShowRoleModal(true);
  };

  const saveRole = async () => {
    try {
      if (editingRole) {
        await api.put(`/roles/${editingRole.id}`, roleForm);
        toast.success('Role updated');
      } else {
        await api.post('/roles', roleForm);
        toast.success('Role created');
      }
      setShowRoleModal(false);
      loadRolesAndPermissions();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error saving role');
    }
  };

  const deleteRole = async (id) => {
    if (!window.confirm('Delete this role? Users assigned to it will need to be reassigned.')) return;
    try {
      await api.delete(`/roles/${id}`);
      toast.success('Role deleted');
      if (selectedRoleId === id) setSelectedRoleId(null);
      loadRolesAndPermissions();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error deleting role');
    }
  };

  // ====== USER PERMISSIONS ======
  const getUserOverrideStatus = (permKey) => {
    const override = userOverrides.find(o => o.key === permKey);
    return override ? override.grant_type : null;
  };

  const toggleUserPermOverride = (permKey) => {
    const current = getUserOverrideStatus(permKey);
    let newOverrides;
    if (current === null) {
      newOverrides = [...userOverrides, { key: permKey, grant_type: 'grant' }];
    } else if (current === 'grant') {
      newOverrides = userOverrides.map(o => o.key === permKey ? { ...o, grant_type: 'deny' } : o);
    } else {
      newOverrides = userOverrides.filter(o => o.key !== permKey);
    }
    setUserOverrides(newOverrides);
  };

  const saveUserPermissions = async () => {
    if (!selectedUserId) return;
    try {
      await api.put(`/users/${selectedUserId}/permissions`, {
        overrides: userOverrides
      });
      toast.success('User permissions updated');
      const res = await api.get(`/users/${selectedUserId}/permissions`);
      setUserPermData(res.data);
    } catch (err) {
      toast.error('Error updating user permissions');
    }
  };

  const groupedPermissions = permissions.reduce((acc, p) => {
    if (!acc[p.module]) acc[p.module] = [];
    acc[p.module].push(p);
    return acc;
  }, {});

  const toggleModule = (mod) => {
    setExpandedModules(prev => ({ ...prev, [mod]: !prev[mod] }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  const tabs = [
    { id: 'roles', label: 'Roles & Permissions', icon: Shield },
    { id: 'user-perms', label: 'User Overrides', icon: Users },
  ];

  return (
    <div className="space-y-6">
      {/* Tab nav */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-1" aria-label="Tabs">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`
                  flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors
                  ${activeTab === tab.id
                    ? 'border-primary-500 text-primary-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }
                `}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* ====== ROLES & PERMISSIONS TAB ====== */}
      {activeTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Role List */}
          <Card>
            <Card.Header>
              <Card.Title>Roles</Card.Title>
              <Button size="sm" onClick={() => openRoleModal()}>
                <Plus className="w-4 h-4 mr-1" />
                New Role
              </Button>
            </Card.Header>
            <Card.Content>
              <div className="space-y-2">
                {roles.map(role => (
                  <div
                    key={role.id}
                    className={`flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors ${
                      selectedRoleId === role.id
                        ? 'bg-primary-50 border-2 border-primary-500'
                        : 'bg-gray-50 border-2 border-transparent hover:bg-gray-100'
                    }`}
                    onClick={() => setSelectedRoleId(role.id)}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm capitalize">{role.name}</span>
                        {role.is_system ? (
                          <Badge variant="default" size="sm">System</Badge>
                        ) : (
                          <Badge variant="info" size="sm">Custom</Badge>
                        )}
                      </div>
                      {role.description && (
                        <p className="text-xs text-gray-500 mt-0.5">{role.description}</p>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); openRoleModal(role); }}
                        className="p-1 rounded hover:bg-gray-200"
                      >
                        <Edit className="w-3.5 h-3.5 text-gray-500" />
                      </button>
                      {!role.is_system && (
                        <button
                          onClick={(e) => { e.stopPropagation(); deleteRole(role.id); }}
                          className="p-1 rounded hover:bg-red-100"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-500" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card.Content>
          </Card>

          {/* Permission Grid */}
          <Card className="lg:col-span-2">
            <Card.Header>
              <Card.Title>
                {selectedRoleId
                  ? `Permissions for "${roles.find(r => r.id === selectedRoleId)?.name || ''}"`
                  : 'Select a role to edit permissions'
                }
              </Card.Title>
              {selectedRoleId && (
                <Button size="sm" onClick={saveRolePermissions}>
                  <Save className="w-4 h-4 mr-1" />
                  Save
                </Button>
              )}
            </Card.Header>
            <Card.Content>
              {!selectedRoleId ? (
                <div className="text-center py-8 text-gray-500">
                  <Shield className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p>Select a role from the list to manage its permissions.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {Object.entries(groupedPermissions).map(([mod, perms]) => {
                    const modInfo = MODULE_LABELS[mod] || { label: mod, color: 'bg-gray-100 text-gray-800' };
                    const allSelected = perms.every(p => rolePermKeys.includes(p.key));
                    const someSelected = perms.some(p => rolePermKeys.includes(p.key));
                    const isExpanded = expandedModules[mod] !== false;

                    return (
                      <div key={mod} className="border border-gray-200 rounded-lg overflow-hidden">
                        <div
                          className="flex items-center justify-between px-4 py-2.5 bg-gray-50 cursor-pointer hover:bg-gray-100"
                          onClick={() => toggleModule(mod)}
                        >
                          <div className="flex items-center gap-3">
                            {isExpanded ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded ${modInfo.color}`}>
                              {modInfo.label}
                            </span>
                            <span className="text-xs text-gray-500">
                              {perms.filter(p => rolePermKeys.includes(p.key)).length}/{perms.length}
                            </span>
                          </div>
                          <label className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                            <span className="text-xs text-gray-500">All</span>
                            <input
                              type="checkbox"
                              className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                              checked={allSelected}
                              ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                              onChange={() => {
                                if (allSelected) {
                                  setRolePermKeys(prev => prev.filter(k => !perms.find(p => p.key === k)));
                                } else {
                                  setRolePermKeys(prev => [...new Set([...prev, ...perms.map(p => p.key)])]);
                                }
                              }}
                            />
                          </label>
                        </div>
                        {isExpanded && (
                          <div className="divide-y divide-gray-100">
                            {perms.map(perm => (
                              <label key={perm.key} className="flex items-center justify-between px-4 py-2 hover:bg-gray-50 cursor-pointer">
                                <div>
                                  <span className="text-sm font-medium text-gray-700">{perm.name}</span>
                                  <p className="text-xs text-gray-500">{perm.description}</p>
                                </div>
                                <input
                                  type="checkbox"
                                  className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                                  checked={rolePermKeys.includes(perm.key)}
                                  onChange={() => toggleRolePermission(perm.key)}
                                />
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card.Content>
          </Card>
        </div>
      )}

      {/* ====== USER PERMISSIONS TAB ====== */}
      {activeTab === 'user-perms' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* User List */}
          <Card>
            <Card.Header>
              <Card.Title>Users</Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="space-y-2">
                {users.map(u => (
                  <div
                    key={u.id}
                    className={`flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors ${
                      selectedUserId === u.id
                        ? 'bg-primary-50 border-2 border-primary-500'
                        : 'bg-gray-50 border-2 border-transparent hover:bg-gray-100'
                    }`}
                    onClick={() => setSelectedUserId(u.id)}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-r from-primary-600 to-primary-700 flex items-center justify-center text-white text-sm font-semibold">
                        {u.username?.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <span className="text-sm font-medium">{u.username}</span>
                        <p className="text-xs text-gray-500 capitalize">{u.role}</p>
                      </div>
                    </div>
                    <Badge variant={u.is_active ? 'success' : 'danger'} size="sm">
                      {u.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                ))}
              </div>
            </Card.Content>
          </Card>

          {/* User Permission Overrides */}
          <Card className="lg:col-span-2">
            <Card.Header>
              <Card.Title>
                {selectedUserId && userPermData
                  ? `Permissions for "${userPermData.username}" (${userPermData.role})`
                  : 'Select a user to manage overrides'
                }
              </Card.Title>
              {selectedUserId && userPermData && (
                <Button size="sm" onClick={saveUserPermissions}>
                  <Save className="w-4 h-4 mr-1" />
                  Save
                </Button>
              )}
            </Card.Header>
            <Card.Content>
              {!selectedUserId || !userPermData ? (
                <div className="text-center py-8 text-gray-500">
                  <Users className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p>Select a user to view and customize their permissions.</p>
                  <p className="text-xs mt-1">User overrides take priority over role defaults.</p>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center gap-4 mb-4 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-green-500 inline-block"></span> Granted</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block"></span> Denied</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-gray-300 inline-block"></span> Inherited from Role</span>
                  </div>

                  {Object.entries(groupedPermissions).map(([mod, perms]) => {
                    const modInfo = MODULE_LABELS[mod] || { label: mod, color: 'bg-gray-100 text-gray-800' };
                    return (
                      <div key={mod} className="mb-3">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded ${modInfo.color}`}>
                            {modInfo.label}
                          </span>
                        </div>
                        <div className="space-y-0.5">
                          {perms.map(perm => {
                            const overrideStatus = getUserOverrideStatus(perm.key);
                            const effectivePerms = (userPermData.effective_permissions || []).map(p => p.key);
                            const isEffective = effectivePerms.includes(perm.key);

                            return (
                              <div key={perm.key} className="flex items-center justify-between px-3 py-2 rounded hover:bg-gray-50">
                                <div className="flex items-center gap-2">
                                  <span className={`w-2.5 h-2.5 rounded-full ${
                                    overrideStatus === 'grant' ? 'bg-green-500' :
                                    overrideStatus === 'deny' ? 'bg-red-500' :
                                    isEffective ? 'bg-green-300' : 'bg-gray-300'
                                  }`}></span>
                                  <div>
                                    <span className="text-sm font-medium text-gray-700">{perm.name}</span>
                                    <span className="text-xs text-gray-400 ml-2">
                                      {overrideStatus === 'grant' ? '(User Grant)' :
                                       overrideStatus === 'deny' ? '(User Deny)' :
                                       isEffective ? '(From Role)' : '(Not Granted)'}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  onClick={() => toggleUserPermOverride(perm.key)}
                                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                                    overrideStatus === 'grant'
                                      ? 'bg-green-100 border-green-300 text-green-700 hover:bg-green-200'
                                      : overrideStatus === 'deny'
                                      ? 'bg-red-100 border-red-300 text-red-700 hover:bg-red-200'
                                      : 'bg-gray-100 border-gray-300 text-gray-600 hover:bg-gray-200'
                                  }`}
                                >
                                  {overrideStatus === 'grant' ? 'Granted' :
                                   overrideStatus === 'deny' ? 'Denied' :
                                   'Inherit'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card.Content>
          </Card>
        </div>
      )}

      {/* Role Modal */}
      <Modal isOpen={showRoleModal} onClose={() => setShowRoleModal(false)} title={editingRole ? 'Edit Role' : 'Create Custom Role'}>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Role Name *</label>
            <input
              type="text"
              className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:bg-gray-100"
              value={roleForm.name}
              onChange={e => setRoleForm(prev => ({ ...prev, name: e.target.value }))}
              disabled={editingRole?.is_system}
              placeholder="e.g. floor-manager"
            />
            {editingRole?.is_system && (
              <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> System roles cannot be renamed
              </p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              rows={2}
              value={roleForm.description}
              onChange={e => setRoleForm(prev => ({ ...prev, description: e.target.value }))}
              placeholder="What this role is for..."
            />
          </div>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowRoleModal(false)}>Cancel</Button>
            <Button onClick={saveRole}>
              {editingRole ? 'Update' : 'Create'}
            </Button>
          </Modal.Footer>
        </div>
      </Modal>
    </div>
  );
}

export default RolesPermissions;
