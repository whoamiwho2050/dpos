import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// Lazy-load expo-image-picker (may not be installed in all setups)
let ImagePicker: any = null;
try { ImagePicker = require('expo-image-picker'); } catch { /* optional dep */ }
import { useAuth } from '@/contexts/AuthContext';

import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Ticket {
  id: number;
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'critical';
  category?: string;
  created_at: string;
  updated_at?: string;
  user_name?: string;
  messages?: TicketMessage[];
}

interface TicketMessage {
  id: number;
  ticket_id: number;
  user_name?: string;
  message: string;
  is_staff: boolean;
  created_at: string;
  attachment_url?: string;
}

interface Announcement {
  id: number;
  title: string;
  body: string;
  created_at: string;
  is_read: boolean;
}

type StatusFilter = 'all' | 'open' | 'in_progress' | 'resolved';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

function getStatusColors(theme: ThemeColors): Record<string, { bg: string; fg: string }> {
  return {
    open: { bg: theme.accent + '22', fg: theme.accent },
    in_progress: { bg: theme.warning + '22', fg: theme.warning },
    resolved: { bg: theme.success + '22', fg: theme.success },
    closed: { bg: theme.border, fg: theme.textSecondary },
  };
}

function getPriorityColors(theme: ThemeColors): Record<string, { bg: string; fg: string }> {
  return {
    low: { bg: theme.textSecondary + '22', fg: theme.textSecondary },
    medium: { bg: theme.accent + '22', fg: theme.accent },
    high: { bg: theme.warning + '22', fg: theme.warning },
    critical: { bg: theme.error + '22', fg: theme.error },
  };
}

const PRIORITIES = ['low', 'medium', 'high', 'critical'];
const CATEGORIES = ['Bug Report', 'Feature Request', 'Billing', 'Account', 'Hardware', 'Other'];

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function SupportScreen() {
  const theme = useTheme();
  const styles = createStyles(theme);
  const api = useApi();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'tickets' | 'announcements'>('tickets');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Create ticket
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    subject: '', description: '', priority: 'medium', category: 'Bug Report',
  });
  const [screenshotUri, setScreenshotUri] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Ticket detail
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  // --------------------------------------------------
  // Fetch
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const params: any = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      const [ticketsRes, announcementsRes] = await Promise.all([
        api.get('/support/tickets', { params }).catch(() => ({ data: [] })),
        api.get('/support/announcements').catch(() => ({ data: [] })),
      ]);
      setTickets(ticketsRes.data || []);
      setAnnouncements(announcementsRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load support data');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter]);

  useEffect(() => { fetchData(); }, [statusFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Create Ticket
  // --------------------------------------------------
  const pickScreenshot = async () => {
    if (!ImagePicker) {
      Alert.alert('Not Available', 'Image picker is not installed.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions?.Images,
      quality: 0.6,
    });
    if (!result.canceled && result.assets?.[0]) {
      setScreenshotUri(result.assets[0].uri);
    }
  };

  const handleCreate = async () => {
    if (!createForm.subject.trim()) {
      Alert.alert('Error', 'Subject is required');
      return;
    }
    if (!createForm.description.trim()) {
      Alert.alert('Error', 'Description is required');
      return;
    }
    setCreating(true);
    try {
      const formData = new FormData();
      formData.append('subject', createForm.subject);
      formData.append('description', createForm.description);
      formData.append('priority', createForm.priority);
      formData.append('category', createForm.category);
      if (screenshotUri) {
        formData.append('screenshot', {
          uri: screenshotUri,
          type: 'image/jpeg',
          name: 'screenshot.jpg',
        } as any);
      }
      await api.post('/support/tickets', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setShowCreate(false);
      setCreateForm({ subject: '', description: '', priority: 'medium', category: 'Bug Report' });
      setScreenshotUri(null);
      fetchData();
      Alert.alert('Success', 'Ticket created');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create ticket');
    } finally {
      setCreating(false);
    }
  };

  // --------------------------------------------------
  // Ticket Detail
  // --------------------------------------------------
  const openDetail = async (ticketId: number) => {
    setDetailLoading(true);
    setShowDetail(true);
    try {
      const res = await api.get(`/support/tickets/${ticketId}`);
      setSelectedTicket(res.data);
    } catch {
      Alert.alert('Error', 'Failed to load ticket');
      setShowDetail(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleReply = async () => {
    if (!selectedTicket || !replyText.trim()) return;
    setReplying(true);
    try {
      await api.post(`/support/tickets/${selectedTicket.id}/messages`, {
        message: replyText.trim(),
      });
      setReplyText('');
      // Reload detail
      const res = await api.get(`/support/tickets/${selectedTicket.id}`);
      setSelectedTicket(res.data);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to send reply');
    } finally {
      setReplying(false);
    }
  };

  // --------------------------------------------------
  // Filtered
  // --------------------------------------------------
  const filteredTickets = useMemo(() => tickets, [tickets]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const renderTicket = ({ item }: { item: Ticket }) => {
    const sc = getStatusColors(theme)[item.status] || getStatusColors(theme).open;
    const pc = getPriorityColors(theme)[item.priority] || getPriorityColors(theme).medium;
    return (
      <Pressable style={styles.ticketCard} onPress={() => openDetail(item.id)}>
        <View style={styles.ticketHeader}>
          <Text style={styles.ticketSubject} numberOfLines={1}>{item.subject}</Text>
          <View style={[styles.badge, { backgroundColor: sc.bg }]}>
            <Text style={[styles.badgeText, { color: sc.fg }]}>{item.status.replace('_', ' ')}</Text>
          </View>
        </View>
        <Text style={styles.ticketDesc} numberOfLines={2}>{item.description}</Text>
        <View style={styles.ticketFooter}>
          <View style={[styles.badge, { backgroundColor: pc.bg }]}>
            <Text style={[styles.badgeText, { color: pc.fg }]}>{item.priority}</Text>
          </View>
          {item.category && <Text style={styles.ticketCategory}>{item.category}</Text>}
          <Text style={styles.ticketDate}>{new Date(item.created_at).toLocaleDateString()}</Text>
        </View>
      </Pressable>
    );
  };

  const renderAnnouncement = ({ item }: { item: Announcement }) => (
    <View style={[styles.announcementCard, !item.is_read && styles.announcementUnread]}>
      <Text style={styles.announcementTitle}>{item.title}</Text>
      <Text style={styles.announcementBody}>{item.body}</Text>
      <Text style={styles.announcementDate}>
        {new Date(item.created_at).toLocaleDateString()}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Tab Bar */}
      <View style={styles.tabBar}>
        {(['tickets', 'announcements'] as const).map((tab) => (
          <Pressable
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
              {tab === 'tickets' ? 'My Tickets' : 'Announcements'}
            </Text>
          </Pressable>
        ))}
      </View>

      {activeTab === 'tickets' && (
        <>
          {/* Status Filter */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
            {(['all', 'open', 'in_progress', 'resolved'] as StatusFilter[]).map((s) => (
              <Pressable
                key={s}
                style={[styles.filterChip, statusFilter === s && styles.filterChipActive]}
                onPress={() => setStatusFilter(s)}
              >
                <Text style={[styles.filterChipText, statusFilter === s && styles.filterChipTextActive]}>
                  {s === 'all' ? 'All' : s.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
            <Pressable
              style={[styles.filterChip, { backgroundColor: theme.accent }]}
              onPress={() => setShowCreate(true)}
            >
              <Text style={[styles.filterChipText, { color: theme.text }]}>+ New Ticket</Text>
            </Pressable>
          </ScrollView>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={theme.accent} />
            </View>
          ) : error ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable style={styles.retryBtn} onPress={fetchData}>
                <Text style={styles.retryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <FlatList
              data={filteredTickets}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderTicket}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
              }
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Text style={styles.emptyIcon}>Ti</Text>
                  <Text style={styles.emptyTitle}>No Tickets</Text>
                  <Text style={styles.emptySubtitle}>Create a ticket for support</Text>
                </View>
              }
            />
          )}
        </>
      )}

      {activeTab === 'announcements' && (
        <FlatList
          data={announcements}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderAnnouncement}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>An</Text>
              <Text style={styles.emptyTitle}>No Announcements</Text>
              <Text style={styles.emptySubtitle}>Platform updates will appear here</Text>
            </View>
          }
        />
      )}

      {/* ============ CREATE TICKET MODAL ============ */}
      <Modal visible={showCreate} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowCreate(false)}>
                <Text style={styles.modalClose}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>New Ticket</Text>
              <Pressable onPress={handleCreate} disabled={creating}>
                <Text style={[styles.modalClose, { color: theme.accent }]}>
                  {creating ? 'Creating...' : 'Submit'}
                </Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.formLabel}>Subject *</Text>
              <TextInput
                style={styles.formInput}
                value={createForm.subject}
                onChangeText={(v) => setCreateForm((p) => ({ ...p, subject: v }))}
                placeholder="Brief description of the issue"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.formLabel}>Description *</Text>
              <TextInput
                style={[styles.formInput, { height: 100, textAlignVertical: 'top' }]}
                value={createForm.description}
                onChangeText={(v) => setCreateForm((p) => ({ ...p, description: v }))}
                placeholder="Provide detailed information..."
                placeholderTextColor={theme.textSecondary}
                multiline
              />

              <Text style={styles.formLabel}>Priority</Text>
              <View style={styles.chipRow}>
                {PRIORITIES.map((p) => {
                  const pc = getPriorityColors(theme)[p];
                  return (
                    <Pressable
                      key={p}
                      style={[styles.chip, createForm.priority === p && { backgroundColor: pc.bg, borderColor: pc.fg }]}
                      onPress={() => setCreateForm((prev) => ({ ...prev, priority: p }))}
                    >
                      <Text style={[styles.chipText, createForm.priority === p && { color: pc.fg }]}>
                        {p.charAt(0).toUpperCase() + p.slice(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.formLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                {CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat}
                    style={[styles.chip, createForm.category === cat && styles.chipActive, { marginRight: 8 }]}
                    onPress={() => setCreateForm((prev) => ({ ...prev, category: cat }))}
                  >
                    <Text style={[styles.chipText, createForm.category === cat && styles.chipTextActive]}>
                      {cat}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.formLabel}>Screenshot</Text>
              <Pressable style={styles.screenshotBtn} onPress={pickScreenshot}>
                <Text style={styles.screenshotBtnText}>
                  {screenshotUri ? 'Screenshot attached' : 'Attach Screenshot'}
                </Text>
              </Pressable>
              {screenshotUri && (
                <Pressable onPress={() => setScreenshotUri(null)}>
                  <Text style={styles.removeScreenshot}>Remove</Text>
                </Pressable>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* ============ TICKET DETAIL MODAL ============ */}
      <Modal visible={showDetail} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setShowDetail(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </Pressable>
            <Text style={styles.modalTitle}>Ticket Detail</Text>
            <View style={{ width: 50 }} />
          </View>

          {detailLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={theme.accent} />
            </View>
          ) : selectedTicket ? (
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={{ flex: 1 }}
            >
              <ScrollView contentContainerStyle={styles.detailContent}>
                <Text style={styles.detailSubject}>{selectedTicket.subject}</Text>
                <View style={styles.detailMeta}>
                  <View style={[styles.badge, { backgroundColor: (getStatusColors(theme)[selectedTicket.status] || getStatusColors(theme).open).bg }]}>
                    <Text style={[styles.badgeText, { color: (getStatusColors(theme)[selectedTicket.status] || getStatusColors(theme).open).fg }]}>
                      {selectedTicket.status.replace('_', ' ')}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: (getPriorityColors(theme)[selectedTicket.priority] || getPriorityColors(theme).medium).bg }]}>
                    <Text style={[styles.badgeText, { color: (getPriorityColors(theme)[selectedTicket.priority] || getPriorityColors(theme).medium).fg }]}>
                      {selectedTicket.priority}
                    </Text>
                  </View>
                  {selectedTicket.category && <Text style={styles.detailCategory}>{selectedTicket.category}</Text>}
                </View>
                <Text style={styles.detailDesc}>{selectedTicket.description}</Text>
                <Text style={styles.detailDate}>
                  Created: {new Date(selectedTicket.created_at).toLocaleString()}
                </Text>

                {/* Messages Thread */}
                {selectedTicket.messages && selectedTicket.messages.length > 0 && (
                  <View style={styles.messagesSection}>
                    <Text style={styles.messagesTitle}>Messages</Text>
                    {selectedTicket.messages.map((msg) => (
                      <View
                        key={msg.id}
                        style={[styles.messageCard, msg.is_staff && styles.staffMessage]}
                      >
                        <View style={styles.messageHeader}>
                          <Text style={styles.messageSender}>
                            {msg.user_name || (msg.is_staff ? 'Support' : 'You')}
                          </Text>
                          <Text style={styles.messageTime}>
                            {new Date(msg.created_at).toLocaleString()}
                          </Text>
                        </View>
                        <Text style={styles.messageText}>{msg.message}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Reply */}
                {selectedTicket.status !== 'closed' && (
                  <View style={styles.replySection}>
                    <TextInput
                      style={styles.replyInput}
                      value={replyText}
                      onChangeText={setReplyText}
                      placeholder="Type a reply..."
                      placeholderTextColor={theme.textSecondary}
                      multiline
                    />
                    <Pressable
                      style={[styles.replyBtn, (!replyText.trim() || replying) && styles.btnDisabled]}
                      onPress={handleReply}
                      disabled={!replyText.trim() || replying}
                    >
                      <Text style={styles.replyBtnText}>
                        {replying ? 'Sending...' : 'Send'}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </ScrollView>
            </KeyboardAvoidingView>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  tabBar: {
    flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2, borderBottomColor: theme.accent },
  tabText: { color: theme.textSecondary, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: theme.accent },
  filterBar: { maxHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16,
    backgroundColor: theme.surface, marginRight: 8, borderWidth: 1, borderColor: theme.border,
  },
  filterChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  filterChipText: { color: theme.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  filterChipTextActive: { color: theme.text },
  listContent: { padding: 12, paddingBottom: 40 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { color: theme.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: theme.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: theme.text, fontWeight: '600' },
  ticketCard: {
    backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: theme.border,
  },
  ticketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  ticketSubject: { color: theme.text, fontSize: 15, fontWeight: '700', flex: 1, marginRight: 8 },
  ticketDesc: { color: theme.textSecondary, fontSize: 13, marginBottom: 8 },
  ticketFooter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ticketCategory: { color: theme.textSecondary, fontSize: 11 },
  ticketDate: { color: theme.textSecondary, fontSize: 11, marginLeft: 'auto' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  announcementCard: {
    backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: theme.border,
  },
  announcementUnread: { borderLeftWidth: 3, borderLeftColor: theme.accent },
  announcementTitle: { color: theme.text, fontSize: 15, fontWeight: '700', marginBottom: 6 },
  announcementBody: { color: theme.textSecondary, fontSize: 13, marginBottom: 8 },
  announcementDate: { color: theme.textSecondary, fontSize: 11 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: theme.accent,
    backgroundColor: theme.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: theme.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: theme.textSecondary, fontSize: 14, marginTop: 4 },
  // Modals
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  modalClose: { color: theme.error, fontSize: 15, fontWeight: '600' },
  modalTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  formContent: { padding: 16, paddingBottom: 40 },
  formLabel: {
    color: theme.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginTop: 12, marginBottom: 6,
  },
  formInput: {
    backgroundColor: theme.surface, color: theme.text, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
    borderWidth: 1, borderColor: theme.border,
  },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
  },
  chipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  chipText: { color: theme.textSecondary, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: theme.text },
  screenshotBtn: {
    backgroundColor: theme.surface, paddingVertical: 12, borderRadius: 10,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border,
  },
  screenshotBtnText: { color: theme.accent, fontWeight: '600', fontSize: 14 },
  removeScreenshot: { color: theme.error, fontSize: 12, marginTop: 6, textAlign: 'center' },
  // Detail
  detailContent: { padding: 16, paddingBottom: 40 },
  detailSubject: { color: theme.text, fontSize: 18, fontWeight: '700', marginBottom: 8 },
  detailMeta: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12 },
  detailCategory: { color: theme.textSecondary, fontSize: 12 },
  detailDesc: { color: theme.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 8 },
  detailDate: { color: theme.textSecondary, fontSize: 12, marginBottom: 16 },
  messagesSection: { marginTop: 8 },
  messagesTitle: {
    color: theme.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginBottom: 8,
  },
  messageCard: {
    backgroundColor: theme.surface, borderRadius: 10, padding: 12, marginBottom: 8,
    borderWidth: 1, borderColor: theme.border,
  },
  staffMessage: { borderLeftWidth: 3, borderLeftColor: theme.accent },
  messageHeader: {
    flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6,
  },
  messageSender: { color: theme.text, fontSize: 13, fontWeight: '600' },
  messageTime: { color: theme.textSecondary, fontSize: 11 },
  messageText: { color: theme.textSecondary, fontSize: 13, lineHeight: 18 },
  replySection: { marginTop: 16 },
  replyInput: {
    backgroundColor: theme.surface, color: theme.text, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, minHeight: 60,
    borderWidth: 1, borderColor: theme.border, marginBottom: 8,
    textAlignVertical: 'top',
  },
  replyBtn: {
    backgroundColor: theme.accent, paddingVertical: 12, borderRadius: 10,
    alignItems: 'center',
  },
  replyBtnText: { color: theme.text, fontWeight: '700', fontSize: 14 },
  btnDisabled: { opacity: 0.5 },
});
