import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  ScrollView,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Role {
  id: number;
  name: string;
  description?: string;
  is_system?: boolean;
  user_count?: number;
  permissions?: Record<string, boolean>;
}

interface PermissionDef {
  id: string;
  name: string;
  category: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PERMISSION_CATEGORIES: { category: string; permissions: PermissionDef[] }[] = [
  {
    category: 'Menu',
    permissions: [
      { id: 'menu_view', name: 'View Menu', category: 'Menu' },
      { id: 'menu_edit', name: 'Edit Menu', category: 'Menu' },
      { id: 'menu_delete', name: 'Delete Menu Items', category: 'Menu' },
    ],
  },
  {
    category: 'Orders',
    permissions: [
      { id: 'orders_view', name: 'View Orders', category: 'Orders' },
      { id: 'orders_create', name: 'Create Orders', category: 'Orders' },
      { id: 'orders_manage', name: 'Manage Orders', category: 'Orders' },
      { id: 'orders_void', name: 'Void Orders', category: 'Orders' },
      { id: 'orders_refund', name: 'Process Refunds', category: 'Orders' },
    ],
  },
  {
    category: 'Stock',
    permissions: [
      { id: 'stock_view', name: 'View Stock', category: 'Stock' },
      { id: 'stock_manage', name: 'Manage Stock', category: 'Stock' },
      { id: 'stock_adjust', name: 'Adjust Stock', category: 'Stock' },
    ],
  },
  {
    category: 'Customers',
    permissions: [
      { id: 'customers_view', name: 'View Customers', category: 'Customers' },
      { id: 'customers_manage', name: 'Manage Customers', category: 'Customers' },
      { id: 'loyalty_manage', name: 'Manage Loyalty', category: 'Customers' },
    ],
  },
  {
    category: 'Staff',
    permissions: [
      { id: 'staff_view', name: 'View Staff', category: 'Staff' },
      { id: 'staff_manage', name: 'Manage Staff', category: 'Staff' },
      { id: 'staff_schedule', name: 'Manage Schedule', category: 'Staff' },
    ],
  },
  {
    category: 'Reports',
    permissions: [
      { id: 'reports_view', name: 'View Reports', category: 'Reports' },
      { id: 'reports_export', name: 'Export Reports', category: 'Reports' },
    ],
  },
  {
    category: 'Settings',
    permissions: [
      { id: 'settings_view', name: 'View Settings', category: 'Settings' },
      { id: 'settings_manage', name: 'Manage Settings', category: 'Settings' },
    ],
  },
  {
    category: 'Terminals',
    permissions: [
      { id: 'terminals_manage', name: 'Manage Terminals', category: 'Terminals' },
      { id: 'shifts_manage', name: 'Manage Shifts', category: 'Terminals' },
    ],
  },
];

const ALL_PERMISSIONS = PERMISSION_CATEGORIES.flatMap((c) => c.permissions);

const SYSTEM_ROLES = ['admin', 'manager', 'cashier', 'kitchen'];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function RolesPermissionsScreen() {
  const theme = useTheme();
  const styles = createStyles(theme);
  const api = useApi();
  const router = useRouter();

  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRoleId, setExpandedRoleId] = useState<number | null>(null);

  // Add role modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchRoles = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/roles');
      const data = Array.isArray(res.data) ? res.data : [];
      // Enrich with user counts
      let usersRes: any = null;
      try {
        usersRes = await api.get('/users');
      } catch {}
      const users = Array.isArray(usersRes?.data) ? usersRes.data : [];
      const enriched = data.map((role: Role) => ({
        ...role,
        is_system: SYSTEM_ROLES.includes(role.name),
        user_count: users.filter((u: any) => u.role === role.name).length,
      }));
      setRoles(enriched);
    } catch (err: any) {
      setError(err.message || 'Failed to load roles');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchRoles();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchRoles();
    setRefreshing(false);
  }, [fetchRoles]);

  // --------------------------------------------------
  // Toggle permission for existing role
  // --------------------------------------------------
  const toggleRolePermission = async (role: Role, permId: string) => {
    const current = role.permissions?.[permId] ?? true;
    try {
      const updated = { ...role.permissions, [permId]: !current };
      await api.put(`/roles/${role.id}/permissions`, updated);
      setRoles((prev) =>
        prev.map((r) =>
          r.id === role.id ? { ...r, permissions: updated } : r
        )
      );
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update permission');
    }
  };

  // --------------------------------------------------
  // Add custom role
  // --------------------------------------------------
  const openAddRole = () => {
    setNewRoleName('');
    setNewRoleDesc('');
    const defaults: Record<string, boolean> = {};
    ALL_PERMISSIONS.forEach((p) => (defaults[p.id] = false));
    setNewRolePerms(defaults);
    setShowAddModal(true);
  };

  const handleAddRole = async () => {
    if (!newRoleName.trim()) {
      Alert.alert('Validation', 'Role name is required');
      return;
    }
    setSaving(true);
    try {
      await api.post('/roles', {
        name: newRoleName.toLowerCase().trim(),
        description: newRoleDesc || null,
        permissions: newRolePerms,
      });
      setShowAddModal(false);
      fetchRoles();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create role');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Delete custom role
  // --------------------------------------------------
  const handleDeleteRole = (role: Role) => {
    if (role.is_system) {
      Alert.alert('System Role', 'System roles cannot be deleted.');
      return;
    }
    Alert.alert('Delete Role', `Delete "${role.name}"? Users with this role will need to be reassigned.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/roles/${role.id}`);
            fetchRoles();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete role');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.loadingText}>Loading roles...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={theme.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchRoles}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Roles & Permissions</Text>
        <Pressable style={styles.addBtn} onPress={openAddRole}>
          <Ionicons name="add" size={20} color={theme.text} />
          <Text style={styles.addBtnText}>Add Role</Text>
        </Pressable>
      </View>

      <FlatList
        data={roles}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="shield" size={48} color={theme.textSecondary} />
            <Text style={styles.emptyText}>No roles found</Text>
          </View>
        }
        renderItem={({ item: role }) => {
          const isExpanded = expandedRoleId === role.id;
          return (
            <View style={styles.roleCard}>
              <Pressable
                style={styles.roleHeader}
                onPress={() => setExpandedRoleId(isExpanded ? null : role.id)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.roleNameRow}>
                    <Text style={styles.roleName}>
                      {role.name.charAt(0).toUpperCase() + role.name.slice(1)}
                    </Text>
                    {role.is_system && (
                      <View style={styles.systemBadge}>
                        <Ionicons name="lock-closed" size={10} color={theme.warning} />
                        <Text style={styles.systemBadgeText}>System</Text>
                      </View>
                    )}
                  </View>
                  {role.description && (
                    <Text style={styles.roleDesc}>{role.description}</Text>
                  )}
                  <Text style={styles.roleUserCount}>
                    {role.user_count || 0} user{(role.user_count || 0) !== 1 ? 's' : ''}
                  </Text>
                </View>
                <View style={styles.roleActions}>
                  {!role.is_system && (
                    <Pressable
                      style={styles.deleteRoleBtn}
                      onPress={() => handleDeleteRole(role)}
                    >
                      <Ionicons name="trash" size={16} color={theme.error} />
                    </Pressable>
                  )}
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={theme.textSecondary}
                  />
                </View>
              </Pressable>

              {isExpanded && (
                <View style={styles.permissionsSection}>
                  {PERMISSION_CATEGORIES.map((cat) => (
                    <View key={cat.category} style={styles.permCategory}>
                      <Text style={styles.permCategoryTitle}>{cat.category}</Text>
                      {cat.permissions.map((perm) => {
                        const enabled = role.permissions?.[perm.id] ?? true;
                        return (
                          <View key={perm.id} style={styles.permRow}>
                            <Text style={styles.permName}>{perm.name}</Text>
                            <Switch
                              value={enabled}
                              onValueChange={() => toggleRolePermission(role, perm.id)}
                              trackColor={{ false: theme.border, true: theme.success + '66' }}
                              thumbColor={enabled ? theme.success : theme.textSecondary}
                            />
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        }}
      />

      {/* Add Role Modal */}
      <Modal visible={showAddModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Custom Role</Text>
              <Pressable onPress={() => setShowAddModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Role Name *</Text>
              <TextInput
                style={styles.input}
                value={newRoleName}
                onChangeText={setNewRoleName}
                placeholder="e.g. server, barista"
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput
                style={styles.input}
                value={newRoleDesc}
                onChangeText={setNewRoleDesc}
                placeholder="Optional description"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Permissions</Text>
              {PERMISSION_CATEGORIES.map((cat) => (
                <View key={cat.category} style={styles.permCategory}>
                  <Text style={styles.permCategoryTitle}>{cat.category}</Text>
                  {cat.permissions.map((perm) => (
                    <View key={perm.id} style={styles.permRow}>
                      <Text style={styles.permName}>{perm.name}</Text>
                      <Switch
                        value={newRolePerms[perm.id] ?? false}
                        onValueChange={(v) =>
                          setNewRolePerms((prev) => ({ ...prev, [perm.id]: v }))
                        }
                        trackColor={{ false: theme.border, true: theme.success + '66' }}
                        thumbColor={newRolePerms[perm.id] ? theme.success : theme.textSecondary}
                      />
                    </View>
                  ))}
                </View>
              ))}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowAddModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleAddRole}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <Text style={styles.saveBtnText}>Create Role</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  centered: { flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: theme.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: theme.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: theme.accent, borderRadius: 8 },
  retryText: { color: theme.text, fontWeight: '600' },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: '700', color: theme.text },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.accent, borderRadius: 8 },
  addBtnText: { color: theme.text, fontWeight: '600', fontSize: 14 },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  roleCard: { backgroundColor: theme.surface, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden' },
  roleHeader: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  roleNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roleName: { color: theme.text, fontSize: 16, fontWeight: '600' },
  roleDesc: { color: theme.textSecondary, fontSize: 13, marginTop: 2 },
  roleUserCount: { color: theme.textSecondary, fontSize: 12, marginTop: 4 },
  systemBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: theme.warning + '22', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  systemBadgeText: { color: theme.warning, fontSize: 10, fontWeight: '600' },
  roleActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteRoleBtn: { padding: 4 },

  permissionsSection: { borderTopWidth: 1, borderTopColor: theme.border, paddingHorizontal: 14, paddingBottom: 14 },
  permCategory: { marginTop: 12 },
  permCategoryTitle: { color: theme.accent, fontSize: 13, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  permRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.border },
  permName: { color: theme.text, fontSize: 14 },

  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { color: theme.textSecondary, fontSize: 14, marginTop: 12 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border },
  modalTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: theme.border },
  footerBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtn: { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border },
  cancelBtnText: { color: theme.textSecondary, fontWeight: '600' },
  saveBtn: { backgroundColor: theme.accent },
  saveBtnText: { color: theme.text, fontWeight: '600' },
  fieldLabel: { color: theme.textSecondary, fontSize: 13, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: theme.text, fontSize: 15 },
});
