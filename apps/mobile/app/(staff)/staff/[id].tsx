import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface StaffDetail {
  id: number;
  username: string;
  email?: string;
  role: string;
  is_active: number | boolean;
  position?: string;
  employee_id?: string;
  hire_date?: string;
  hourly_rate?: number;
  last_login?: string;
  pin_enabled?: boolean;
  created_at?: string;
}

interface PerformanceStats {
  orders_processed: number;
  total_sales: number;
  avg_order_value: number;
}

interface ActivityLogItem {
  id: number;
  action: string;
  details?: string;
  created_at: string;
}

interface ShiftRecord {
  id: number;
  opened_at: string;
  closed_at?: string;
  opening_float: number;
  closing_cash?: number;
  cash_difference?: number;
  status: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

function getRoleColors(theme: ThemeColors): Record<string, string> {
  return {
    admin: theme.error,
    manager: theme.warning,
    cashier: theme.accent,
    kitchen: theme.success,
  };
}

const ROLES = ['admin', 'manager', 'cashier', 'kitchen'];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function StaffDetailScreen() {
  const theme = useTheme();
  const styles = createStyles(theme);
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const router = useRouter();

  const [staff, setStaff] = useState<StaffDetail | null>(null);
  const [stats, setStats] = useState<PerformanceStats | null>(null);
  const [activities, setActivities] = useState<ActivityLogItem[]>([]);
  const [shiftHistory, setShiftHistory] = useState<ShiftRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'activity' | 'shifts'>('overview');

  // Edit modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    username: '',
    email: '',
    role: 'cashier',
    position: '',
    is_active: true,
  });
  const [saving, setSaving] = useState(false);

  // Role change modal
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [selectedRole, setSelectedRole] = useState('');

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const staffRes = await api.get(`/users/${id}`);
      const staffData = staffRes.data;
      setStaff(staffData);

      // Fetch performance stats
      try {
        const statsRes = await api.get(`/users/${id}/stats`);
        setStats(statsRes.data);
      } catch {
        setStats({ orders_processed: 0, total_sales: 0, avg_order_value: 0 });
      }

      // Fetch activity log
      try {
        const actRes = await api.get(`/users/${id}/activity?limit=20`);
        setActivities(Array.isArray(actRes.data) ? actRes.data : []);
      } catch {
        setActivities([]);
      }

      // Fetch shift history
      try {
        const shiftRes = await api.get(`/shifts?user_id=${id}&limit=10`);
        setShiftHistory(Array.isArray(shiftRes.data) ? shiftRes.data : []);
      } catch {
        setShiftHistory([]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load staff details');
    } finally {
      setLoading(false);
    }
  }, [api, id]);

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Edit
  // --------------------------------------------------
  const openEdit = () => {
    if (!staff) return;
    setEditForm({
      username: staff.username,
      email: staff.email || '',
      role: staff.role,
      position: staff.position || '',
      is_active: !!staff.is_active,
    });
    setShowEditModal(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put(`/users/${id}`, {
        username: editForm.username,
        email: editForm.email || null,
        role: editForm.role,
        position: editForm.position || null,
        is_active: editForm.is_active,
      });
      setShowEditModal(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Reset PIN
  // --------------------------------------------------
  const handleResetPin = () => {
    Alert.alert(
      'Reset PIN',
      `Reset PIN for ${staff?.username}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/auth/users/${id}/pin`);
              fetchData();
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to reset PIN');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Change Role
  // --------------------------------------------------
  const openRoleChange = () => {
    if (!staff) return;
    setSelectedRole(staff.role);
    setShowRoleModal(true);
  };

  const handleRoleChange = async () => {
    if (!staff) return;
    try {
      await api.put(`/users/${id}`, {
        username: staff.username,
        email: staff.email,
        role: selectedRole,
        is_active: staff.is_active,
      });
      setShowRoleModal(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to change role');
    }
  };

  // --------------------------------------------------
  // Loading / Error states
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.loadingText}>Loading profile...</Text>
      </View>
    );
  }

  if (error || !staff) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={theme.error} />
        <Text style={styles.errorText}>{error || 'Staff not found'}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchData}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const roleColor = getRoleColors(theme)[staff.role] || theme.accent;

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
      >
        {/* Back button */}
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.text} />
          <Text style={styles.backText}>Staff</Text>
        </Pressable>

        {/* Profile Card */}
        <View style={styles.profileCard}>
          <View style={[styles.avatar, { backgroundColor: roleColor }]}>
            <Text style={styles.avatarText}>
              {staff.username.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.profileName}>{staff.username}</Text>
          {staff.position && (
            <Text style={styles.profilePosition}>{staff.position}</Text>
          )}
          <View style={[styles.roleBadge, { backgroundColor: roleColor + '22' }]}>
            <Text style={[styles.roleBadgeText, { color: roleColor }]}>
              {staff.role.charAt(0).toUpperCase() + staff.role.slice(1)}
            </Text>
          </View>

          <View style={styles.profileMeta}>
            {staff.email && (
              <View style={styles.metaRow}>
                <Ionicons name="mail" size={14} color={theme.textSecondary} />
                <Text style={styles.metaValue}>{staff.email}</Text>
              </View>
            )}
            <View style={styles.metaRow}>
              <Ionicons name="calendar" size={14} color={theme.textSecondary} />
              <Text style={styles.metaValue}>
                Joined {staff.created_at ? new Date(staff.created_at).toLocaleDateString() : 'N/A'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <View style={[styles.statusDot, { backgroundColor: staff.is_active ? theme.success : theme.error }]} />
              <Text style={styles.metaValue}>
                {staff.is_active ? 'Active' : 'Inactive'}
              </Text>
            </View>
            {staff.pin_enabled && (
              <View style={styles.metaRow}>
                <Ionicons name="keypad" size={14} color={theme.success} />
                <Text style={[styles.metaValue, { color: theme.success }]}>PIN Active</Text>
              </View>
            )}
          </View>

          {/* Action buttons */}
          <View style={styles.profileActions}>
            <Pressable style={styles.profileActionBtn} onPress={openEdit}>
              <Ionicons name="pencil" size={16} color={theme.accent} />
              <Text style={[styles.profileActionText, { color: theme.accent }]}>Edit</Text>
            </Pressable>
            <Pressable style={styles.profileActionBtn} onPress={handleResetPin}>
              <Ionicons name="keypad" size={16} color={theme.warning} />
              <Text style={[styles.profileActionText, { color: theme.warning }]}>Reset PIN</Text>
            </Pressable>
            <Pressable style={styles.profileActionBtn} onPress={openRoleChange}>
              <Ionicons name="shield" size={16} color={theme.textSecondary} />
              <Text style={[styles.profileActionText, { color: theme.textSecondary }]}>Role</Text>
            </Pressable>
          </View>
        </View>

        {/* Performance Stats */}
        {stats && (
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{stats.orders_processed}</Text>
              <Text style={styles.statLabel}>Orders</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>${stats.total_sales.toFixed(2)}</Text>
              <Text style={styles.statLabel}>Total Sales</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>${stats.avg_order_value.toFixed(2)}</Text>
              <Text style={styles.statLabel}>Avg Order</Text>
            </View>
          </View>
        )}

        {/* Tabs */}
        <View style={styles.tabRow}>
          {(['overview', 'activity', 'shifts'] as const).map((tab) => (
            <Pressable
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Staff Details</Text>
            <View style={styles.detailCard}>
              {[
                { label: 'Username', value: staff.username },
                { label: 'Email', value: staff.email || 'Not set' },
                { label: 'Role', value: staff.role },
                { label: 'Position', value: staff.position || 'Not set' },
                { label: 'Employee ID', value: staff.employee_id || 'Not set' },
                { label: 'Hire Date', value: staff.hire_date ? new Date(staff.hire_date).toLocaleDateString() : 'Not set' },
                { label: 'Hourly Rate', value: staff.hourly_rate ? `$${staff.hourly_rate.toFixed(2)}` : 'Not set' },
                { label: 'Last Login', value: staff.last_login ? new Date(staff.last_login).toLocaleString() : 'Never' },
              ].map((row, i) => (
                <View key={i} style={[styles.detailRow, i > 0 && styles.detailRowBorder]}>
                  <Text style={styles.detailLabel}>{row.label}</Text>
                  <Text style={styles.detailValue}>{row.value}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {activeTab === 'activity' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            {activities.length === 0 ? (
              <View style={styles.emptyTab}>
                <Ionicons name="document-text" size={36} color={theme.textSecondary} />
                <Text style={styles.emptyTabText}>No recent activity</Text>
              </View>
            ) : (
              activities.map((act) => (
                <View key={act.id} style={styles.activityItem}>
                  <View style={styles.activityDot} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.activityAction}>{act.action}</Text>
                    {act.details && (
                      <Text style={styles.activityDetails}>{act.details}</Text>
                    )}
                    <Text style={styles.activityTime}>
                      {new Date(act.created_at).toLocaleString()}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'shifts' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Shift History</Text>
            {shiftHistory.length === 0 ? (
              <View style={styles.emptyTab}>
                <Ionicons name="time" size={36} color={theme.textSecondary} />
                <Text style={styles.emptyTabText}>No shift records</Text>
              </View>
            ) : (
              shiftHistory.map((shift) => (
                <View key={shift.id} style={styles.shiftItem}>
                  <View style={styles.shiftHeader}>
                    <Text style={styles.shiftDate}>
                      {new Date(shift.opened_at).toLocaleDateString()}
                    </Text>
                    <View
                      style={[
                        styles.shiftStatus,
                        {
                          backgroundColor:
                            shift.status === 'closed' ? theme.textSecondary + '22' : theme.success + '22',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.shiftStatusText,
                          {
                            color: shift.status === 'closed' ? theme.textSecondary : theme.success,
                          },
                        ]}
                      >
                        {shift.status}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.shiftMeta}>
                    <Text style={styles.shiftTime}>
                      {new Date(shift.opened_at).toLocaleTimeString()} -{' '}
                      {shift.closed_at ? new Date(shift.closed_at).toLocaleTimeString() : 'Open'}
                    </Text>
                  </View>
                  <View style={styles.shiftNumbers}>
                    <View>
                      <Text style={styles.shiftNumberLabel}>Opening</Text>
                      <Text style={styles.shiftNumberValue}>
                        ${(shift.opening_float || 0).toFixed(2)}
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.shiftNumberLabel}>Closing</Text>
                      <Text style={styles.shiftNumberValue}>
                        {shift.closing_cash != null
                          ? `$${shift.closing_cash.toFixed(2)}`
                          : '-'}
                      </Text>
                    </View>
                    <View>
                      <Text style={styles.shiftNumberLabel}>Variance</Text>
                      <Text
                        style={[
                          styles.shiftNumberValue,
                          shift.cash_difference != null && {
                            color:
                              Math.abs(shift.cash_difference) < 0.01
                                ? theme.success
                                : theme.error,
                          },
                        ]}
                      >
                        {shift.cash_difference != null
                          ? `$${shift.cash_difference.toFixed(2)}`
                          : '-'}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Edit Modal */}
      <Modal visible={showEditModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Staff</Text>
              <Pressable onPress={() => setShowEditModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Username</Text>
              <TextInput
                style={[styles.input, { opacity: 0.6 }]}
                value={editForm.username}
                editable={false}
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={editForm.email}
                onChangeText={(v) => setEditForm({ ...editForm, email: v })}
                placeholderTextColor={theme.textSecondary}
                placeholder="email@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>Position</Text>
              <TextInput
                style={styles.input}
                value={editForm.position}
                onChangeText={(v) => setEditForm({ ...editForm, position: v })}
                placeholderTextColor={theme.textSecondary}
                placeholder="e.g. Head Chef"
              />

              <Text style={styles.fieldLabel}>Role</Text>
              <View style={styles.rolePickerRow}>
                {ROLES.map((r) => (
                  <Pressable
                    key={r}
                    style={[
                      styles.roleOption,
                      editForm.role === r && {
                        backgroundColor: (getRoleColors(theme)[r] || theme.accent) + '33',
                        borderColor: getRoleColors(theme)[r] || theme.accent,
                      },
                    ]}
                    onPress={() => setEditForm({ ...editForm, role: r })}
                  >
                    <Text
                      style={[
                        styles.roleOptionText,
                        editForm.role === r && { color: getRoleColors(theme)[r] || theme.accent },
                      ]}
                    >
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowEditModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <Text style={styles.saveBtnText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Role Change Modal */}
      <Modal visible={showRoleModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: 400 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Change Role</Text>
              <Pressable onPress={() => setShowRoleModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              {ROLES.map((r) => (
                <Pressable
                  key={r}
                  style={[
                    styles.roleSelectItem,
                    selectedRole === r && {
                      backgroundColor: (getRoleColors(theme)[r] || theme.accent) + '22',
                      borderColor: getRoleColors(theme)[r] || theme.accent,
                    },
                  ]}
                  onPress={() => setSelectedRole(r)}
                >
                  <View style={[styles.roleSelectDot, { borderColor: getRoleColors(theme)[r] || theme.accent }]}>
                    {selectedRole === r && (
                      <View style={[styles.roleSelectDotInner, { backgroundColor: getRoleColors(theme)[r] || theme.accent }]} />
                    )}
                  </View>
                  <Text style={[styles.roleSelectText, selectedRole === r && { color: getRoleColors(theme)[r] }]}>
                    {r.charAt(0).toUpperCase() + r.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowRoleModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.footerBtn, styles.saveBtn]} onPress={handleRoleChange}>
                <Text style={styles.saveBtnText}>Update Role</Text>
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
const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  centered: { flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: theme.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: theme.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: theme.accent, borderRadius: 8 },
  retryText: { color: theme.text, fontWeight: '600' },

  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  backText: { color: theme.text, fontSize: 16 },

  profileCard: { backgroundColor: theme.surface, marginHorizontal: 16, borderRadius: 16, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: theme.border },
  avatar: { width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  avatarText: { color: theme.text, fontSize: 26, fontWeight: '700' },
  profileName: { color: theme.text, fontSize: 22, fontWeight: '700' },
  profilePosition: { color: theme.textSecondary, fontSize: 14, marginTop: 4 },
  roleBadge: { paddingHorizontal: 14, paddingVertical: 4, borderRadius: 12, marginTop: 8 },
  roleBadgeText: { fontSize: 13, fontWeight: '600' },
  profileMeta: { marginTop: 16, gap: 8, width: '100%' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaValue: { color: theme.textSecondary, fontSize: 13 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  profileActions: { flexDirection: 'row', gap: 10, marginTop: 16, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 16, width: '100%', justifyContent: 'center' },
  profileActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.background, borderRadius: 8 },
  profileActionText: { fontSize: 13, fontWeight: '500' },

  statsRow: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 12 },
  statCard: { flex: 1, backgroundColor: theme.surface, borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: theme.border },
  statValue: { color: theme.accent, fontSize: 18, fontWeight: '700' },
  statLabel: { color: theme.textSecondary, fontSize: 11, marginTop: 4 },

  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 16, backgroundColor: theme.surface, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden' },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  tabActive: { backgroundColor: theme.accent + '33' },
  tabText: { color: theme.textSecondary, fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: theme.accent },

  section: { marginHorizontal: 16, marginTop: 16 },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '600', marginBottom: 10 },
  detailCard: { backgroundColor: theme.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.border },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  detailRowBorder: { borderTopWidth: 1, borderTopColor: theme.border },
  detailLabel: { color: theme.textSecondary, fontSize: 13 },
  detailValue: { color: theme.text, fontSize: 13, fontWeight: '500' },

  emptyTab: { alignItems: 'center', paddingVertical: 40 },
  emptyTabText: { color: theme.textSecondary, fontSize: 14, marginTop: 8 },

  activityItem: { flexDirection: 'row', gap: 10, marginBottom: 12, paddingLeft: 4 },
  activityDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent, marginTop: 6 },
  activityAction: { color: theme.text, fontSize: 14, fontWeight: '500' },
  activityDetails: { color: theme.textSecondary, fontSize: 12, marginTop: 2 },
  activityTime: { color: theme.textSecondary, fontSize: 11, marginTop: 4 },

  shiftItem: { backgroundColor: theme.surface, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.border },
  shiftHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  shiftDate: { color: theme.text, fontSize: 14, fontWeight: '600' },
  shiftStatus: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  shiftStatusText: { fontSize: 11, fontWeight: '600' },
  shiftMeta: { marginTop: 4 },
  shiftTime: { color: theme.textSecondary, fontSize: 12 },
  shiftNumbers: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border },
  shiftNumberLabel: { color: theme.textSecondary, fontSize: 11 },
  shiftNumberValue: { color: theme.text, fontSize: 14, fontWeight: '600', marginTop: 2 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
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
  rolePickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  roleOption: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.background },
  roleOptionText: { color: theme.textSecondary, fontWeight: '500', fontSize: 14 },
  roleSelectItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: theme.border, marginBottom: 8 },
  roleSelectDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  roleSelectDotInner: { width: 10, height: 10, borderRadius: 5 },
  roleSelectText: { color: theme.textSecondary, fontSize: 15, fontWeight: '500' },
});
