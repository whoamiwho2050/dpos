import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  Modal,
  ScrollView,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface StaffMember {
  id: number;
  username: string;
  email?: string;
  role: string;
  is_active: number | boolean;
  last_login?: string;
  position?: string;
  employee_id?: string;
  pin_enabled?: boolean;
  hire_date?: string;
  hourly_rate?: number;
}

interface Permission {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e',
  card: '#16213e',
  cardLight: '#1e2a47',
  accent: '#6c63ff',
  accentLight: '#8b83ff',
  text: '#ffffff',
  textSecondary: '#8888aa',
  success: '#00c853',
  warning: '#ffa726',
  error: '#ef5350',
  border: '#2d2d44',
};

const ROLES = ['admin', 'manager', 'cashier', 'kitchen'];

const ROLE_COLORS: Record<string, string> = {
  admin: '#ef5350',
  manager: '#ffa726',
  cashier: '#6c63ff',
  kitchen: '#00c853',
};

const DEFAULT_PERMISSIONS = [
  { id: 'menu_view', name: 'View Menu', description: 'View menu items' },
  { id: 'menu_edit', name: 'Edit Menu', description: 'Create and edit menu items' },
  { id: 'orders_view', name: 'View Orders', description: 'View all orders' },
  { id: 'orders_manage', name: 'Manage Orders', description: 'Update order status' },
  { id: 'orders_void', name: 'Void Orders', description: 'Void orders and items' },
  { id: 'stock_view', name: 'View Stock', description: 'View stock levels' },
  { id: 'stock_manage', name: 'Manage Stock', description: 'Adjust stock quantities' },
  { id: 'customers_view', name: 'View Customers', description: 'View customer records' },
  { id: 'customers_manage', name: 'Manage Customers', description: 'Create and edit customers' },
  { id: 'staff_view', name: 'View Staff', description: 'View staff members' },
  { id: 'staff_manage', name: 'Manage Staff', description: 'Create and edit staff' },
  { id: 'reports_view', name: 'View Reports', description: 'Access reports' },
  { id: 'settings_manage', name: 'Manage Settings', description: 'Change system settings' },
  { id: 'discounts_apply', name: 'Apply Discounts', description: 'Apply discounts to orders' },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function StaffManagementScreen() {
  const api = useApi();
  const router = useRouter();

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string | null>(null);

  // Form state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'cashier',
    pin: '',
    position: '',
    is_active: true,
  });

  // Permission overrides modal
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [permissionsStaff, setPermissionsStaff] = useState<StaffMember | null>(null);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [permissionsSaving, setPermissionsSaving] = useState(false);

  // PIN modal
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinStaff, setPinStaff] = useState<StaffMember | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchStaff = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/users');
      setStaff(Array.isArray(res.data) ? res.data : res.data?.users || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load staff');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchStaff();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchStaff();
    setRefreshing(false);
  }, [fetchStaff]);

  // --------------------------------------------------
  // Filtered staff
  // --------------------------------------------------
  const filteredStaff = useMemo(() => {
    let result = staff;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (s) =>
          s.username.toLowerCase().includes(q) ||
          s.email?.toLowerCase().includes(q) ||
          s.position?.toLowerCase().includes(q)
      );
    }
    if (roleFilter) {
      result = result.filter((s) => s.role === roleFilter);
    }
    return result;
  }, [staff, searchQuery, roleFilter]);

  // --------------------------------------------------
  // Form actions
  // --------------------------------------------------
  const openAddForm = () => {
    setEditingStaff(null);
    setFormData({
      username: '',
      email: '',
      password: '',
      role: 'cashier',
      pin: '',
      position: '',
      is_active: true,
    });
    setShowFormModal(true);
  };

  const openEditForm = (member: StaffMember) => {
    setEditingStaff(member);
    setFormData({
      username: member.username,
      email: member.email || '',
      password: '',
      role: member.role,
      pin: '',
      position: member.position || '',
      is_active: !!member.is_active,
    });
    setShowFormModal(true);
  };

  const handleSave = async () => {
    if (!formData.username.trim()) {
      Alert.alert('Validation', 'Username is required');
      return;
    }
    if (!editingStaff && !formData.password.trim()) {
      Alert.alert('Validation', 'Password is required for new staff');
      return;
    }

    setSaving(true);
    try {
      if (editingStaff) {
        await api.put(`/users/${editingStaff.id}`, {
          username: formData.username,
          email: formData.email || null,
          role: formData.role,
          is_active: formData.is_active,
          position: formData.position || null,
        });
      } else {
        const res = await api.post('/users', {
          username: formData.username,
          email: formData.email || null,
          password: formData.password,
          role: formData.role,
          is_active: true,
        });
        // Set PIN if provided
        if (formData.pin && /^\d{4}$/.test(formData.pin) && res.data?.id) {
          try {
            await api.put(`/auth/users/${res.data.id}/pin`, { pin: formData.pin });
          } catch {
            // PIN set failed but user was created
          }
        }
      }
      setShowFormModal(false);
      fetchStaff();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Toggle active
  // --------------------------------------------------
  const toggleActive = async (member: StaffMember) => {
    try {
      await api.put(`/users/${member.id}`, {
        username: member.username,
        email: member.email,
        role: member.role,
        is_active: !member.is_active,
      });
      fetchStaff();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update status');
    }
  };

  // --------------------------------------------------
  // Delete
  // --------------------------------------------------
  const handleDelete = (member: StaffMember) => {
    Alert.alert(
      'Delete Staff',
      `Are you sure you want to delete ${member.username}? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/users/${member.id}`);
              fetchStaff();
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // PIN management
  // --------------------------------------------------
  const openPinModal = (member: StaffMember) => {
    setPinStaff(member);
    setPinValue('');
    setShowPinModal(true);
  };

  const handleSetPin = async () => {
    if (!/^\d{4}$/.test(pinValue)) {
      Alert.alert('Invalid PIN', 'PIN must be exactly 4 digits');
      return;
    }
    if (!pinStaff) return;
    setPinSaving(true);
    try {
      await api.put(`/auth/users/${pinStaff.id}/pin`, { pin: pinValue });
      setShowPinModal(false);
      fetchStaff();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to set PIN');
    } finally {
      setPinSaving(false);
    }
  };

  const handleResetPin = (member: StaffMember) => {
    Alert.alert(
      'Reset PIN',
      `Reset PIN for ${member.username}? They won't be able to log in until a new PIN is set.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/auth/users/${member.id}/pin`);
              fetchStaff();
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to reset PIN');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Permissions
  // --------------------------------------------------
  const openPermissions = async (member: StaffMember) => {
    setPermissionsStaff(member);
    try {
      const res = await api.get(`/users/${member.id}/permissions`);
      const userPerms = res.data || {};
      setPermissions(
        DEFAULT_PERMISSIONS.map((p) => ({
          ...p,
          enabled: userPerms[p.id] !== undefined ? userPerms[p.id] : true,
        }))
      );
    } catch {
      setPermissions(
        DEFAULT_PERMISSIONS.map((p) => ({ ...p, enabled: true }))
      );
    }
    setShowPermissionsModal(true);
  };

  const togglePermission = (id: string) => {
    setPermissions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const savePermissions = async () => {
    if (!permissionsStaff) return;
    setPermissionsSaving(true);
    try {
      const permsMap: Record<string, boolean> = {};
      permissions.forEach((p) => (permsMap[p.id] = p.enabled));
      await api.put(`/users/${permissionsStaff.id}/permissions`, permsMap);
      setShowPermissionsModal(false);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save permissions');
    } finally {
      setPermissionsSaving(false);
    }
  };

  // --------------------------------------------------
  // Render helpers
  // --------------------------------------------------
  const getRoleBadge = (role: string) => {
    const color = ROLE_COLORS[role] || COLORS.textSecondary;
    return (
      <View style={[styles.badge, { backgroundColor: color + '22' }]}>
        <Text style={[styles.badgeText, { color }]}>
          {role.charAt(0).toUpperCase() + role.slice(1)}
        </Text>
      </View>
    );
  };

  const renderStaffItem = ({ item }: { item: StaffMember }) => {
    const isActive = !!item.is_active;
    return (
      <Pressable
        style={styles.staffCard}
        onPress={() => router.push(`/(staff)/staff/${item.id}`)}
      >
        <View style={styles.staffHeader}>
          <View style={[styles.avatar, { backgroundColor: ROLE_COLORS[item.role] || COLORS.accent }]}>
            <Text style={styles.avatarText}>
              {item.username.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.staffInfo}>
            <Text style={styles.staffName}>{item.username}</Text>
            {item.position ? (
              <Text style={styles.staffPosition}>{item.position}</Text>
            ) : item.email ? (
              <Text style={styles.staffPosition}>{item.email}</Text>
            ) : null}
          </View>
          {getRoleBadge(item.role)}
        </View>

        <View style={styles.staffMeta}>
          <View style={styles.metaItem}>
            <View style={[styles.statusDot, { backgroundColor: isActive ? COLORS.success : COLORS.error }]} />
            <Text style={styles.metaText}>{isActive ? 'Active' : 'Inactive'}</Text>
          </View>
          <Text style={styles.metaText}>
            {item.last_login
              ? `Last login: ${new Date(item.last_login).toLocaleDateString()}`
              : 'Never logged in'}
          </Text>
          {item.pin_enabled && (
            <View style={[styles.pinBadge, { backgroundColor: COLORS.success + '22' }]}>
              <Ionicons name="keypad" size={10} color={COLORS.success} />
              <Text style={[styles.pinBadgeText, { color: COLORS.success }]}>PIN</Text>
            </View>
          )}
        </View>

        <View style={styles.staffActions}>
          <Pressable style={styles.actionBtn} onPress={() => openEditForm(item)}>
            <Ionicons name="pencil" size={16} color={COLORS.accent} />
            <Text style={[styles.actionText, { color: COLORS.accent }]}>Edit</Text>
          </Pressable>
          <Pressable
            style={styles.actionBtn}
            onPress={() => (item.pin_enabled ? handleResetPin(item) : openPinModal(item))}
          >
            <Ionicons name="keypad" size={16} color={COLORS.warning} />
            <Text style={[styles.actionText, { color: COLORS.warning }]}>
              {item.pin_enabled ? 'Reset PIN' : 'Set PIN'}
            </Text>
          </Pressable>
          <Pressable style={styles.actionBtn} onPress={() => openPermissions(item)}>
            <Ionicons name="shield-checkmark" size={16} color={COLORS.textSecondary} />
            <Text style={[styles.actionText, { color: COLORS.textSecondary }]}>Perms</Text>
          </Pressable>
          <Pressable style={styles.actionBtn} onPress={() => toggleActive(item)}>
            <Ionicons
              name={isActive ? 'close-circle' : 'checkmark-circle'}
              size={16}
              color={isActive ? COLORS.error : COLORS.success}
            />
          </Pressable>
          <Pressable style={styles.actionBtn} onPress={() => handleDelete(item)}>
            <Ionicons name="trash" size={16} color={COLORS.error} />
          </Pressable>
        </View>
      </Pressable>
    );
  };

  // --------------------------------------------------
  // Loading / Error / Empty states
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading staff...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={COLORS.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchStaff}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Staff Management</Text>
        <View style={styles.headerButtons}>
          <Pressable
            style={styles.headerBtn}
            onPress={() => router.push('/(staff)/staff/roles')}
          >
            <Ionicons name="shield" size={20} color={COLORS.accent} />
          </Pressable>
          <Pressable
            style={styles.headerBtn}
            onPress={() => router.push('/(staff)/staff/scheduling')}
          >
            <Ionicons name="calendar" size={20} color={COLORS.accent} />
          </Pressable>
          <Pressable style={[styles.addBtn]} onPress={openAddForm}>
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={styles.addBtnText}>Add Staff</Text>
          </Pressable>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search staff..."
            placeholderTextColor={COLORS.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={COLORS.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Role filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        <Pressable
          style={[styles.filterChip, !roleFilter && styles.filterChipActive]}
          onPress={() => setRoleFilter(null)}
        >
          <Text style={[styles.filterChipText, !roleFilter && styles.filterChipTextActive]}>
            All ({staff.length})
          </Text>
        </Pressable>
        {ROLES.map((r) => {
          const count = staff.filter((s) => s.role === r).length;
          return (
            <Pressable
              key={r}
              style={[styles.filterChip, roleFilter === r && styles.filterChipActive]}
              onPress={() => setRoleFilter(roleFilter === r ? null : r)}
            >
              <Text style={[styles.filterChipText, roleFilter === r && styles.filterChipTextActive]}>
                {r.charAt(0).toUpperCase() + r.slice(1)} ({count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Staff List */}
      <FlatList
        data={filteredStaff}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderStaffItem}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="people" size={48} color={COLORS.textSecondary} />
            <Text style={styles.emptyText}>
              {searchQuery || roleFilter
                ? 'No staff matching your filters'
                : 'No staff members yet. Add your first team member.'}
            </Text>
          </View>
        }
      />

      {/* Add/Edit Staff Modal */}
      <Modal visible={showFormModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingStaff ? 'Edit Staff' : 'Add Staff Member'}
              </Text>
              <Pressable onPress={() => setShowFormModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Username *</Text>
              <TextInput
                style={styles.input}
                value={formData.username}
                onChangeText={(v) => setFormData({ ...formData, username: v })}
                placeholderTextColor={COLORS.textSecondary}
                placeholder="Enter username"
                editable={!editingStaff}
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>Full Name / Position</Text>
              <TextInput
                style={styles.input}
                value={formData.position}
                onChangeText={(v) => setFormData({ ...formData, position: v })}
                placeholderTextColor={COLORS.textSecondary}
                placeholder="e.g. Head Chef"
              />

              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={formData.email}
                onChangeText={(v) => setFormData({ ...formData, email: v })}
                placeholderTextColor={COLORS.textSecondary}
                placeholder="email@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              {!editingStaff && (
                <>
                  <Text style={styles.fieldLabel}>Password *</Text>
                  <TextInput
                    style={styles.input}
                    value={formData.password}
                    onChangeText={(v) => setFormData({ ...formData, password: v })}
                    placeholderTextColor={COLORS.textSecondary}
                    placeholder="Enter password"
                    secureTextEntry
                  />

                  <Text style={styles.fieldLabel}>PIN (4 digits, optional)</Text>
                  <TextInput
                    style={styles.input}
                    value={formData.pin}
                    onChangeText={(v) => setFormData({ ...formData, pin: v.replace(/\D/g, '').slice(0, 4) })}
                    placeholderTextColor={COLORS.textSecondary}
                    placeholder="0000"
                    keyboardType="numeric"
                    maxLength={4}
                  />
                </>
              )}

              <Text style={styles.fieldLabel}>Role *</Text>
              <View style={styles.rolePickerRow}>
                {ROLES.map((r) => (
                  <Pressable
                    key={r}
                    style={[
                      styles.roleOption,
                      formData.role === r && {
                        backgroundColor: (ROLE_COLORS[r] || COLORS.accent) + '33',
                        borderColor: ROLE_COLORS[r] || COLORS.accent,
                      },
                    ]}
                    onPress={() => setFormData({ ...formData, role: r })}
                  >
                    <Text
                      style={[
                        styles.roleOptionText,
                        formData.role === r && { color: ROLE_COLORS[r] || COLORS.accent },
                      ]}
                    >
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {editingStaff && (
                <View style={styles.switchRow}>
                  <Text style={styles.fieldLabel}>Active</Text>
                  <Switch
                    value={formData.is_active}
                    onValueChange={(v) => setFormData({ ...formData, is_active: v })}
                    trackColor={{ false: COLORS.border, true: COLORS.success + '66' }}
                    thumbColor={formData.is_active ? COLORS.success : COLORS.textSecondary}
                  />
                </View>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowFormModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {editingStaff ? 'Update' : 'Create'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* PIN Modal */}
      <Modal visible={showPinModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: 340 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Set PIN - {pinStaff?.username}
              </Text>
              <Pressable onPress={() => setShowPinModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.fieldSubtext}>
                Enter a 4-digit PIN for terminal login.
              </Text>

              <View style={styles.pinDotsRow}>
                {[0, 1, 2, 3].map((i) => (
                  <View
                    key={i}
                    style={[
                      styles.pinDot,
                      i < pinValue.length && styles.pinDotFilled,
                    ]}
                  />
                ))}
              </View>

              <TextInput
                style={[styles.input, { textAlign: 'center', fontSize: 24, letterSpacing: 12 }]}
                value={pinValue}
                onChangeText={(v) => setPinValue(v.replace(/\D/g, '').slice(0, 4))}
                keyboardType="numeric"
                maxLength={4}
                secureTextEntry
                autoFocus
                placeholder="----"
                placeholderTextColor={COLORS.textSecondary}
              />
            </View>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowPinModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn, pinValue.length !== 4 && { opacity: 0.5 }]}
                onPress={handleSetPin}
                disabled={pinSaving || pinValue.length !== 4}
              >
                {pinSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Set PIN</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Permissions Modal */}
      <Modal visible={showPermissionsModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Permissions - {permissionsStaff?.username}
              </Text>
              <Pressable onPress={() => setShowPermissionsModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              {permissions.map((perm) => (
                <View key={perm.id} style={styles.permissionRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.permissionName}>{perm.name}</Text>
                    <Text style={styles.permissionDesc}>{perm.description}</Text>
                  </View>
                  <Switch
                    value={perm.enabled}
                    onValueChange={() => togglePermission(perm.id)}
                    trackColor={{ false: COLORS.border, true: COLORS.success + '66' }}
                    thumbColor={perm.enabled ? COLORS.success : COLORS.textSecondary}
                  />
                </View>
              ))}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowPermissionsModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={savePermissions}
                disabled={permissionsSaving}
              >
                {permissionsSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Save Permissions</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  centered: { flex: 1, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: COLORS.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: COLORS.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: COLORS.accent, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '600' },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: COLORS.text },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: { padding: 8, backgroundColor: COLORS.card, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.accent, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  searchRow: { paddingHorizontal: 16, paddingBottom: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.card, borderRadius: 10, paddingHorizontal: 12, height: 42, borderWidth: 1, borderColor: COLORS.border },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, marginLeft: 8 },

  filterRow: { paddingHorizontal: 16, paddingBottom: 8, maxHeight: 44 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, marginRight: 8 },
  filterChipActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  filterChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  filterChipTextActive: { color: COLORS.accent },

  listContent: { paddingHorizontal: 16, paddingBottom: 100 },

  staffCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  staffHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  staffInfo: { flex: 1, marginLeft: 12 },
  staffName: { color: COLORS.text, fontSize: 16, fontWeight: '600' },
  staffPosition: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: { fontSize: 12, fontWeight: '600' },

  staffMeta: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  metaText: { color: COLORS.textSecondary, fontSize: 12 },
  pinBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  pinBadgeText: { fontSize: 10, fontWeight: '600' },

  staffActions: { flexDirection: 'row', alignItems: 'center', gap: 4, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.background },
  actionText: { fontSize: 12, fontWeight: '500' },

  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { color: COLORS.textSecondary, fontSize: 14, marginTop: 12, textAlign: 'center' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: COLORS.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.border },
  footerBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtn: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  cancelBtnText: { color: COLORS.textSecondary, fontWeight: '600' },
  saveBtn: { backgroundColor: COLORS.accent },
  saveBtnText: { color: '#fff', fontWeight: '600' },

  fieldLabel: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  fieldSubtext: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 12 },
  input: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.text, fontSize: 15 },
  rolePickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  roleOption: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background },
  roleOptionText: { color: COLORS.textSecondary, fontWeight: '500', fontSize: 14 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingVertical: 4 },

  pinDotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 16 },
  pinDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: COLORS.border, backgroundColor: 'transparent' },
  pinDotFilled: { backgroundColor: COLORS.text, borderColor: COLORS.text },

  permissionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  permissionName: { color: COLORS.text, fontSize: 14, fontWeight: '500' },
  permissionDesc: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
});
