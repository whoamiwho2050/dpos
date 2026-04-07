import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, FlatList, StyleSheet, SafeAreaView, Pressable, TextInput,
  RefreshControl, ActivityIndicator, Alert, Modal, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { SA_COLORS, formatDate, formatDateTime } from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Admin {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: 'super_admin' | 'readonly_admin';
  last_login_at: string | null;
  two_factor_enabled: boolean;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function AdminManagementScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [admins, setAdmins] = useState<Admin[]>([]);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({ username: '', email: '', full_name: '', role: 'super_admin' });
  const [saving, setSaving] = useState(false);

  const fetchAdmins = useCallback(async () => {
    try {
      const res = await api.get('/saas/admins');
      setAdmins(res.data || []);
    } catch {
      Alert.alert('Error', 'Failed to load admins');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchAdmins(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAdmins();
    setRefreshing(false);
  }, [fetchAdmins]);

  const openCreate = () => {
    setEditId(null);
    setForm({ username: '', email: '', full_name: '', role: 'super_admin' });
    setShowForm(true);
  };

  const openEdit = (admin: Admin) => {
    setEditId(admin.id);
    setForm({
      username: admin.username,
      email: admin.email,
      full_name: admin.full_name,
      role: admin.role,
    });
    setShowForm(true);
  };

  const saveAdmin = useCallback(async () => {
    if (!form.username || !form.email || !form.full_name) {
      Alert.alert('Validation', 'All fields are required');
      return;
    }
    setSaving(true);
    try {
      if (editId) {
        await api.put(`/saas/admins/${editId}`, form);
      } else {
        await api.post('/saas/admins', form);
      }
      setShowForm(false);
      fetchAdmins();
      Alert.alert('Success', editId ? 'Admin updated' : 'Admin created');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save');
    } finally {
      setSaving(false);
    }
  }, [api, form, editId, fetchAdmins]);

  const deleteAdmin = useCallback(async (admin: Admin) => {
    Alert.alert('Delete Admin', `Remove "${admin.full_name}" from platform admins?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/saas/admins/${admin.id}`);
            setAdmins(prev => prev.filter(a => a.id !== admin.id));
          } catch {
            Alert.alert('Error', 'Failed to delete admin');
          }
        },
      },
    ]);
  }, [api]);

  const toggle2FA = useCallback(async (admin: Admin) => {
    const action = admin.two_factor_enabled ? 'disable' : 'enable';
    try {
      await api.post(`/saas/admins/${admin.id}/2fa`, { enabled: !admin.two_factor_enabled });
      setAdmins(prev => prev.map(a =>
        a.id === admin.id ? { ...a, two_factor_enabled: !a.two_factor_enabled } : a
      ));
      Alert.alert('Success', `2FA ${action}d for ${admin.full_name}`);
    } catch {
      Alert.alert('Error', `Failed to ${action} 2FA`);
    }
  }, [api]);

  const resetPassword = useCallback(async (admin: Admin) => {
    Alert.alert('Reset Password', `Send a password reset to ${admin.email}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        onPress: async () => {
          try {
            await api.post(`/saas/admins/${admin.id}/reset-password`);
            Alert.alert('Sent', 'Password reset email sent');
          } catch {
            Alert.alert('Error', 'Failed to send reset email');
          }
        },
      },
    ]);
  }, [api]);

  const renderAdmin = useCallback(({ item }: { item: Admin }) => (
    <View style={styles.adminCard}>
      <View style={styles.adminHeader}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{item.full_name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.adminName}>{item.full_name}</Text>
          <Text style={styles.adminEmail}>{item.email}</Text>
        </View>
        <View style={[styles.roleBadge, {
          backgroundColor: item.role === 'super_admin' ? SA_COLORS.accentMuted : SA_COLORS.warningMuted,
        }]}>
          <Text style={[styles.roleBadgeText, {
            color: item.role === 'super_admin' ? SA_COLORS.accent : SA_COLORS.warning,
          }]}>{item.role.replace('_', ' ')}</Text>
        </View>
      </View>

      <View style={styles.adminMeta}>
        <Text style={styles.metaText}>@{item.username}</Text>
        <Text style={styles.metaText}>
          Last login: {item.last_login_at ? formatDateTime(item.last_login_at) : 'Never'}
        </Text>
        <View style={[styles.tfaBadge, {
          backgroundColor: item.two_factor_enabled ? SA_COLORS.successMuted : SA_COLORS.errorMuted,
        }]}>
          <Text style={[styles.tfaText, {
            color: item.two_factor_enabled ? SA_COLORS.success : SA_COLORS.error,
          }]}>
            2FA {item.two_factor_enabled ? 'ON' : 'OFF'}
          </Text>
        </View>
      </View>

      <View style={styles.adminActions}>
        <Pressable style={styles.actionBtn} onPress={() => openEdit(item)}>
          <Text style={styles.actionBtnText}>Edit</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: item.two_factor_enabled ? SA_COLORS.errorMuted : SA_COLORS.successMuted }]}
          onPress={() => toggle2FA(item)}
        >
          <Text style={[styles.actionBtnText, {
            color: item.two_factor_enabled ? SA_COLORS.error : SA_COLORS.success,
          }]}>
            {item.two_factor_enabled ? 'Disable 2FA' : 'Enable 2FA'}
          </Text>
        </Pressable>
        <Pressable style={[styles.actionBtn, { backgroundColor: SA_COLORS.warningMuted }]} onPress={() => resetPassword(item)}>
          <Text style={[styles.actionBtnText, { color: SA_COLORS.warning }]}>Reset PW</Text>
        </Pressable>
        <Pressable style={[styles.actionBtn, { backgroundColor: SA_COLORS.errorMuted }]} onPress={() => deleteAdmin(item)}>
          <Text style={[styles.actionBtnText, { color: SA_COLORS.error }]}>Delete</Text>
        </Pressable>
      </View>
    </View>
  ), [toggle2FA, resetPassword, deleteAdmin]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={SA_COLORS.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.screenHeader}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>{'<'} Back</Text>
        </Pressable>
        <Pressable style={styles.addBtn} onPress={openCreate}>
          <Text style={styles.addBtnText}>+ Add Admin</Text>
        </Pressable>
      </View>
      <View style={styles.titleArea}>
        <Text style={styles.screenTitle}>Admin Management</Text>
        <Text style={styles.screenSub}>{admins.length} administrators</Text>
      </View>

      <FlatList
        data={admins}
        keyExtractor={item => String(item.id)}
        renderItem={renderAdmin}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>U</Text>
            <Text style={styles.emptyText}>No admins configured</Text>
          </View>
        }
      />

      {/* Form Modal */}
      <Modal visible={showForm} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{editId ? 'Edit' : 'Add'} Admin</Text>
                <Pressable style={styles.closeBtn} onPress={() => setShowForm(false)}>
                  <Text style={styles.closeBtnText}>X</Text>
                </Pressable>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Username *</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.username}
                  onChangeText={v => setForm(p => ({ ...p, username: v }))}
                  placeholder="admin_username"
                  placeholderTextColor={SA_COLORS.textSecondary}
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Email *</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.email}
                  onChangeText={v => setForm(p => ({ ...p, email: v }))}
                  placeholder="admin@platform.com"
                  placeholderTextColor={SA_COLORS.textSecondary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Full Name *</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.full_name}
                  onChangeText={v => setForm(p => ({ ...p, full_name: v }))}
                  placeholder="John Admin"
                  placeholderTextColor={SA_COLORS.textSecondary}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Role</Text>
                <View style={styles.rolePicker}>
                  {[
                    { key: 'super_admin', label: 'Super Admin' },
                    { key: 'readonly_admin', label: 'Read Only' },
                  ].map(r => (
                    <Pressable
                      key={r.key}
                      style={[styles.roleOption, form.role === r.key && styles.roleOptionActive]}
                      onPress={() => setForm(prev => ({ ...prev, role: r.key }))}
                    >
                      <Text style={[styles.roleOptionText, form.role === r.key && styles.roleOptionTextActive]}>
                        {r.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <Pressable
                style={[styles.submitBtn, saving && { opacity: 0.6 }]}
                onPress={saveAdmin}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#fff" /> : (
                  <Text style={styles.submitBtnText}>{editId ? 'Update' : 'Create'} Admin</Text>
                )}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  screenHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 12,
  },
  backText: { color: SA_COLORS.accent, fontSize: 14, fontWeight: '600' },
  addBtn: { backgroundColor: SA_COLORS.accent, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  addBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },

  titleArea: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  adminCard: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  adminHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  avatarCircle: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: SA_COLORS.accentMuted,
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: { color: SA_COLORS.accent, fontSize: 16, fontWeight: 'bold' },
  adminName: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700' },
  adminEmail: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 1 },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  roleBadgeText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },

  adminMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 },
  metaText: { color: SA_COLORS.textSecondary, fontSize: 11 },
  tfaBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  tfaText: { fontSize: 10, fontWeight: '700' },

  adminActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: {
    backgroundColor: SA_COLORS.accentMuted, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6,
  },
  actionBtnText: { color: SA_COLORS.accent, fontSize: 11, fontWeight: '700' },

  emptyContainer: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { color: SA_COLORS.textSecondary, fontSize: 40, fontWeight: 'bold', marginBottom: 8 },
  emptyText: { color: SA_COLORS.textSecondary, fontSize: 14 },

  // Modal
  modalContainer: { flex: 1, backgroundColor: SA_COLORS.background },
  modalContent: { padding: 16, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { color: SA_COLORS.text, fontSize: 22, fontWeight: 'bold' },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: SA_COLORS.card,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: SA_COLORS.border,
  },
  closeBtnText: { color: SA_COLORS.textSecondary, fontSize: 14, fontWeight: 'bold' },

  formGroup: { marginBottom: 14 },
  formLabel: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  formInput: {
    backgroundColor: SA_COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    color: SA_COLORS.text, fontSize: 14, borderWidth: 1, borderColor: SA_COLORS.border,
  },

  rolePicker: { flexDirection: 'row', gap: 8 },
  roleOption: {
    flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center',
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  roleOptionActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  roleOptionText: { color: SA_COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  roleOptionTextActive: { color: SA_COLORS.accent },

  submitBtn: {
    backgroundColor: SA_COLORS.accent, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8,
  },
  submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
