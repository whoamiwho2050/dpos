import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, FlatList, StyleSheet, SafeAreaView, Pressable, TextInput,
  RefreshControl, ActivityIndicator, Alert, Modal, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import {
  SA_COLORS, SA_STATUS_COLORS, SA_PRIORITY_COLORS, formatDate, formatDateTime,
} from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Announcement {
  id: number;
  title: string;
  message: string;
  target_plan: string | null; // null = all
  status: 'active' | 'expired' | 'draft';
  priority: 'low' | 'medium' | 'high';
  start_date: string;
  end_date: string | null;
  created_at: string;
  read_count?: number;
  total_target?: number;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function AnnouncementsScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // Form modal
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: '', message: '', target_plan: '', priority: 'medium' as string,
    start_date: new Date().toISOString().slice(0, 10), end_date: '',
  });
  const [saving, setSaving] = useState(false);

  const fetchAnnouncements = useCallback(async () => {
    try {
      const res = await api.get('/saas/announcements');
      setAnnouncements(res.data || []);
    } catch {
      Alert.alert('Error', 'Failed to load announcements');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchAnnouncements(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAnnouncements();
    setRefreshing(false);
  }, [fetchAnnouncements]);

  const openCreate = () => {
    setEditId(null);
    setForm({
      title: '', message: '', target_plan: '', priority: 'medium',
      start_date: new Date().toISOString().slice(0, 10), end_date: '',
    });
    setShowForm(true);
  };

  const openEdit = (ann: Announcement) => {
    setEditId(ann.id);
    setForm({
      title: ann.title,
      message: ann.message,
      target_plan: ann.target_plan || '',
      priority: ann.priority,
      start_date: ann.start_date?.slice(0, 10) || '',
      end_date: ann.end_date?.slice(0, 10) || '',
    });
    setShowForm(true);
  };

  const saveAnnouncement = useCallback(async () => {
    if (!form.title || !form.message) {
      Alert.alert('Validation', 'Title and message are required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title,
        message: form.message,
        target_plan: form.target_plan || null,
        priority: form.priority,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
      };
      if (editId) {
        await api.put(`/saas/announcements/${editId}`, payload);
      } else {
        await api.post('/saas/announcements', payload);
      }
      setShowForm(false);
      fetchAnnouncements();
      Alert.alert('Success', editId ? 'Announcement updated' : 'Announcement created');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save');
    } finally {
      setSaving(false);
    }
  }, [api, form, editId, fetchAnnouncements]);

  const deleteAnnouncement = useCallback(async (id: number) => {
    Alert.alert('Delete', 'Delete this announcement?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/saas/announcements/${id}`);
            setAnnouncements(prev => prev.filter(a => a.id !== id));
          } catch {
            Alert.alert('Error', 'Failed to delete');
          }
        },
      },
    ]);
  }, [api]);

  const renderItem = useCallback(({ item }: { item: Announcement }) => {
    const statusColor = SA_STATUS_COLORS[item.status] || SA_STATUS_COLORS.active;
    const priorityColor = SA_PRIORITY_COLORS[item.priority] || SA_PRIORITY_COLORS.medium;
    const readPct = item.total_target && item.total_target > 0
      ? Math.round(((item.read_count || 0) / item.total_target) * 100)
      : null;

    return (
      <View style={styles.annCard}>
        <View style={styles.annHeader}>
          <Text style={styles.annTitle} numberOfLines={1}>{item.title}</Text>
          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: statusColor.bg }]}>
              <Text style={[styles.badgeText, { color: statusColor.text }]}>{item.status}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: priorityColor.bg }]}>
              <Text style={[styles.badgeText, { color: priorityColor.text }]}>{item.priority}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.annMessage} numberOfLines={2}>{item.message}</Text>

        <View style={styles.annMeta}>
          <Text style={styles.annMetaText}>
            Target: {item.target_plan || 'All tenants'}
          </Text>
          <Text style={styles.annMetaText}>{formatDate(item.created_at)}</Text>
        </View>

        {readPct !== null && (
          <View style={styles.readBar}>
            <View style={styles.readBarBg}>
              <View style={[styles.readBarFill, { width: `${readPct}%` }]} />
            </View>
            <Text style={styles.readPct}>{readPct}% read</Text>
          </View>
        )}

        <View style={styles.annActions}>
          <Pressable style={styles.annActionBtn} onPress={() => openEdit(item)}>
            <Text style={styles.annActionBtnText}>Edit</Text>
          </Pressable>
          <Pressable style={[styles.annActionBtn, { backgroundColor: SA_COLORS.errorMuted }]} onPress={() => deleteAnnouncement(item.id)}>
            <Text style={[styles.annActionBtnText, { color: SA_COLORS.error }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    );
  }, [deleteAnnouncement]);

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
      {/* Header */}
      <View style={styles.screenHeader}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>{'<'} Back</Text>
        </Pressable>
        <Pressable style={styles.createBtn} onPress={openCreate}>
          <Text style={styles.createBtnText}>+ New</Text>
        </Pressable>
      </View>
      <View style={styles.titleRow}>
        <Text style={styles.screenTitle}>Announcements</Text>
        <Text style={styles.screenSub}>{announcements.length} total</Text>
      </View>

      <FlatList
        data={announcements}
        keyExtractor={item => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>A</Text>
            <Text style={styles.emptyText}>No announcements yet</Text>
          </View>
        }
      />

      {/* Form Modal */}
      <Modal visible={showForm} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{editId ? 'Edit' : 'New'} Announcement</Text>
                <Pressable style={styles.closeBtn} onPress={() => setShowForm(false)}>
                  <Text style={styles.closeBtnText}>X</Text>
                </Pressable>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Title *</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.title}
                  onChangeText={v => setForm(p => ({ ...p, title: v }))}
                  placeholder="Announcement title"
                  placeholderTextColor={SA_COLORS.textSecondary}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Message *</Text>
                <TextInput
                  style={[styles.formInput, { minHeight: 100, textAlignVertical: 'top' }]}
                  value={form.message}
                  onChangeText={v => setForm(p => ({ ...p, message: v }))}
                  placeholder="Write your announcement..."
                  placeholderTextColor={SA_COLORS.textSecondary}
                  multiline
                  numberOfLines={5}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Target Plan (empty = all)</Text>
                <View style={styles.planPicker}>
                  {['', 'basic', 'pro', 'enterprise'].map(p => (
                    <Pressable
                      key={p}
                      style={[styles.planOption, form.target_plan === p && styles.planOptionActive]}
                      onPress={() => setForm(prev => ({ ...prev, target_plan: p }))}
                    >
                      <Text style={[styles.planOptionText, form.target_plan === p && styles.planOptionTextActive]}>
                        {p || 'All'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Priority</Text>
                <View style={styles.planPicker}>
                  {['low', 'medium', 'high'].map(p => (
                    <Pressable
                      key={p}
                      style={[styles.planOption, form.priority === p && styles.planOptionActive]}
                      onPress={() => setForm(prev => ({ ...prev, priority: p }))}
                    >
                      <Text style={[styles.planOptionText, form.priority === p && styles.planOptionTextActive]}>
                        {p}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.formRow}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>Start Date</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.start_date}
                    onChangeText={v => setForm(p => ({ ...p, start_date: v }))}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={SA_COLORS.textSecondary}
                  />
                </View>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>End Date</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.end_date}
                    onChangeText={v => setForm(p => ({ ...p, end_date: v }))}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={SA_COLORS.textSecondary}
                  />
                </View>
              </View>

              <Pressable
                style={[styles.submitBtn, saving && { opacity: 0.6 }]}
                onPress={saveAnnouncement}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#fff" /> : (
                  <Text style={styles.submitBtnText}>{editId ? 'Update' : 'Create'} Announcement</Text>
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
  createBtn: { backgroundColor: SA_COLORS.accent, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  createBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },

  titleRow: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  annCard: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  annHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  annTitle: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700', flex: 1, marginRight: 8 },
  badgeRow: { flexDirection: 'row', gap: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },

  annMessage: { color: SA_COLORS.textSecondary, fontSize: 13, lineHeight: 18, marginBottom: 8 },
  annMeta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  annMetaText: { color: SA_COLORS.textSecondary, fontSize: 11 },

  readBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  readBarBg: { flex: 1, height: 4, backgroundColor: SA_COLORS.border, borderRadius: 2, overflow: 'hidden' },
  readBarFill: { height: 4, backgroundColor: SA_COLORS.accent, borderRadius: 2 },
  readPct: { color: SA_COLORS.textSecondary, fontSize: 10, fontWeight: '600' },

  annActions: { flexDirection: 'row', gap: 8 },
  annActionBtn: {
    backgroundColor: SA_COLORS.accentMuted, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 6,
  },
  annActionBtnText: { color: SA_COLORS.accent, fontSize: 12, fontWeight: '700' },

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
  formRow: { flexDirection: 'row', gap: 10 },

  planPicker: { flexDirection: 'row', gap: 8 },
  planOption: {
    flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center',
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  planOptionActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  planOptionText: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  planOptionTextActive: { color: SA_COLORS.accent },

  submitBtn: {
    backgroundColor: SA_COLORS.accent, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8,
  },
  submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
