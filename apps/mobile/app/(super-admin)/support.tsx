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
interface Ticket {
  id: number;
  tenant_id: number;
  tenant_name: string;
  tenant_slug: string;
  subject: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  created_at: string;
  updated_at: string;
}

interface TicketReply {
  id: number;
  ticket_id: number;
  author_name: string;
  author_type: 'admin' | 'tenant';
  message: string;
  created_at: string;
}

type StatusFilter = 'all' | 'open' | 'in_progress' | 'resolved';
type PriorityFilter = 'all' | 'low' | 'medium' | 'high' | 'critical';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function SupportTicketsScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');

  // Detail
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [replies, setReplies] = useState<TicketReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [replying, setReplying] = useState(false);

  const fetchTickets = useCallback(async () => {
    try {
      const params: Record<string, string> = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (priorityFilter !== 'all') params.priority = priorityFilter;
      const res = await api.get('/saas/support/tickets', { params });
      setTickets(res.data || []);
    } catch {
      Alert.alert('Error', 'Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter, priorityFilter]);

  useEffect(() => { fetchTickets(); }, [statusFilter, priorityFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchTickets();
    setRefreshing(false);
  }, [fetchTickets]);

  const openTicket = useCallback(async (ticket: Ticket) => {
    setSelectedTicket(ticket);
    setReplyText('');
    setDetailLoading(true);
    try {
      const res = await api.get(`/saas/support/tickets/${ticket.id}/replies`);
      setReplies(res.data || []);
    } catch {
      setReplies([]);
    } finally {
      setDetailLoading(false);
    }
  }, [api]);

  const sendReply = useCallback(async () => {
    if (!selectedTicket || !replyText.trim()) return;
    setReplying(true);
    try {
      const res = await api.post(`/saas/support/tickets/${selectedTicket.id}/replies`, {
        message: replyText.trim(),
      });
      setReplies(prev => [...prev, res.data]);
      setReplyText('');
    } catch {
      Alert.alert('Error', 'Failed to send reply');
    } finally {
      setReplying(false);
    }
  }, [api, selectedTicket, replyText]);

  const changeStatus = useCallback(async (ticketId: number, status: string) => {
    try {
      await api.put(`/saas/support/tickets/${ticketId}`, { status });
      setSelectedTicket(prev => prev ? { ...prev, status: status as Ticket['status'] } : null);
      setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, status: status as Ticket['status'] } : t));
    } catch {
      Alert.alert('Error', 'Failed to update status');
    }
  }, [api]);

  const changePriority = useCallback(async (ticketId: number, priority: string) => {
    try {
      await api.put(`/saas/support/tickets/${ticketId}`, { priority });
      setSelectedTicket(prev => prev ? { ...prev, priority: priority as Ticket['priority'] } : null);
      setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, priority: priority as Ticket['priority'] } : t));
    } catch {
      Alert.alert('Error', 'Failed to update priority');
    }
  }, [api]);

  const renderTicket = useCallback(({ item }: { item: Ticket }) => {
    const statusColor = SA_STATUS_COLORS[item.status] || SA_STATUS_COLORS.open;
    const priorityColor = SA_PRIORITY_COLORS[item.priority] || SA_PRIORITY_COLORS.medium;

    return (
      <Pressable
        style={({ pressed }) => [styles.ticketCard, pressed && { backgroundColor: SA_COLORS.cardHover }]}
        onPress={() => openTicket(item)}
      >
        <View style={styles.ticketHeader}>
          <Text style={styles.ticketSubject} numberOfLines={1}>{item.subject}</Text>
          <View style={[styles.badge, { backgroundColor: priorityColor.bg }]}>
            <Text style={[styles.badgeText, { color: priorityColor.text }]}>{item.priority}</Text>
          </View>
        </View>
        <Text style={styles.ticketTenant}>{item.tenant_name}</Text>
        <View style={styles.ticketMeta}>
          <View style={[styles.badge, { backgroundColor: statusColor.bg }]}>
            <Text style={[styles.badgeText, { color: statusColor.text }]}>{item.status.replace('_', ' ')}</Text>
          </View>
          <Text style={styles.ticketDate}>{formatDate(item.created_at)}</Text>
        </View>
      </Pressable>
    );
  }, [openTicket]);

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
      </View>
      <View style={styles.titleArea}>
        <Text style={styles.screenTitle}>Support Tickets</Text>
        <Text style={styles.screenSub}>{tickets.length} tickets</Text>
      </View>

      {/* Filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersScroll} contentContainerStyle={styles.filtersContent}>
        {(['all', 'open', 'in_progress', 'resolved'] as StatusFilter[]).map(s => (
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
        <View style={styles.filterDivider} />
        {(['all', 'low', 'medium', 'high', 'critical'] as PriorityFilter[]).map(p => (
          <Pressable
            key={p}
            style={[styles.filterChip, priorityFilter === p && styles.filterChipActive]}
            onPress={() => setPriorityFilter(p)}
          >
            <Text style={[styles.filterChipText, priorityFilter === p && styles.filterChipTextActive]}>
              {p === 'all' ? 'All Priority' : p}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <FlatList
        data={tickets}
        keyExtractor={item => String(item.id)}
        renderItem={renderTicket}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>S</Text>
            <Text style={styles.emptyText}>No tickets found</Text>
          </View>
        }
      />

      {/* Ticket Detail Modal */}
      <Modal visible={!!selectedTicket} animationType="slide" presentationStyle="pageSheet">
        {selectedTicket && (
          <SafeAreaView style={styles.modalContainer}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{selectedTicket.subject}</Text>
                  <Pressable onPress={() => router.push('/(super-admin)/tenants' as any)}>
                    <Text style={styles.tenantLink}>{selectedTicket.tenant_name} ({selectedTicket.tenant_slug})</Text>
                  </Pressable>
                </View>
                <Pressable style={styles.closeBtn} onPress={() => setSelectedTicket(null)}>
                  <Text style={styles.closeBtnText}>X</Text>
                </Pressable>
              </View>

              {/* Status & Priority controls */}
              <View style={styles.controlsRow}>
                <View style={styles.controlGroup}>
                  <Text style={styles.controlLabel}>Status</Text>
                  <View style={styles.controlOptions}>
                    {(['open', 'in_progress', 'resolved', 'closed'] as const).map(s => (
                      <Pressable
                        key={s}
                        style={[styles.controlChip, selectedTicket.status === s && styles.controlChipActive]}
                        onPress={() => changeStatus(selectedTicket.id, s)}
                      >
                        <Text style={[styles.controlChipText, selectedTicket.status === s && styles.controlChipTextActive]}>
                          {s.replace('_', ' ')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View style={styles.controlGroup}>
                  <Text style={styles.controlLabel}>Priority</Text>
                  <View style={styles.controlOptions}>
                    {(['low', 'medium', 'high', 'critical'] as const).map(p => {
                      const c = SA_PRIORITY_COLORS[p];
                      return (
                        <Pressable
                          key={p}
                          style={[styles.controlChip, selectedTicket.priority === p && { backgroundColor: c.bg, borderColor: c.text }]}
                          onPress={() => changePriority(selectedTicket.id, p)}
                        >
                          <Text style={[styles.controlChipText, selectedTicket.priority === p && { color: c.text }]}>
                            {p}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* Description */}
              <View style={styles.descriptionBox}>
                <Text style={styles.descriptionLabel}>Description</Text>
                <Text style={styles.descriptionText}>{selectedTicket.description}</Text>
              </View>

              {/* Replies thread */}
              <ScrollView style={styles.repliesScroll} contentContainerStyle={styles.repliesContent}>
                {detailLoading ? (
                  <ActivityIndicator color={SA_COLORS.accent} style={{ marginVertical: 20 }} />
                ) : replies.length === 0 ? (
                  <Text style={styles.emptyText}>No replies yet</Text>
                ) : (
                  replies.map(r => (
                    <View key={r.id} style={[styles.replyBubble, r.author_type === 'admin' ? styles.replyAdmin : styles.replyTenant]}>
                      <View style={styles.replyHeader}>
                        <Text style={styles.replyAuthor}>{r.author_name}</Text>
                        <Text style={styles.replyDate}>{formatDateTime(r.created_at)}</Text>
                      </View>
                      <Text style={styles.replyMessage}>{r.message}</Text>
                    </View>
                  ))
                )}
              </ScrollView>

              {/* Reply input */}
              <View style={styles.replyInputRow}>
                <TextInput
                  style={styles.replyInput}
                  value={replyText}
                  onChangeText={setReplyText}
                  placeholder="Type a reply..."
                  placeholderTextColor={SA_COLORS.textSecondary}
                  multiline
                />
                <Pressable
                  style={[styles.sendBtn, (!replyText.trim() || replying) && { opacity: 0.5 }]}
                  onPress={sendReply}
                  disabled={!replyText.trim() || replying}
                >
                  {replying ? <ActivityIndicator color="#fff" size="small" /> : (
                    <Text style={styles.sendBtnText}>Send</Text>
                  )}
                </Pressable>
              </View>
            </KeyboardAvoidingView>
          </SafeAreaView>
        )}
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

  screenHeader: { paddingHorizontal: 16, paddingTop: 12 },
  backText: { color: SA_COLORS.accent, fontSize: 14, fontWeight: '600' },
  titleArea: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },

  filtersScroll: { maxHeight: 40, marginBottom: 8 },
  filtersContent: { paddingHorizontal: 16, gap: 6, alignItems: 'center' },
  filterChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  filterChipActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  filterChipText: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  filterChipTextActive: { color: SA_COLORS.accent },
  filterDivider: { width: 1, height: 20, backgroundColor: SA_COLORS.border },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  ticketCard: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  ticketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  ticketSubject: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700', flex: 1 },
  ticketTenant: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 4 },
  ticketMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  ticketDate: { color: SA_COLORS.textSecondary, fontSize: 11 },

  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },

  emptyContainer: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { color: SA_COLORS.textSecondary, fontSize: 40, fontWeight: 'bold', marginBottom: 8 },
  emptyText: { color: SA_COLORS.textSecondary, fontSize: 14, textAlign: 'center', paddingVertical: 12 },

  // Modal
  modalContainer: { flex: 1, backgroundColor: SA_COLORS.background },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8,
  },
  modalTitle: { color: SA_COLORS.text, fontSize: 18, fontWeight: 'bold' },
  tenantLink: { color: SA_COLORS.accent, fontSize: 12, fontWeight: '600', marginTop: 4 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: SA_COLORS.card,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: SA_COLORS.border,
  },
  closeBtnText: { color: SA_COLORS.textSecondary, fontSize: 14, fontWeight: 'bold' },

  controlsRow: { paddingHorizontal: 16, gap: 10, marginBottom: 8 },
  controlGroup: { marginBottom: 8 },
  controlLabel: { color: SA_COLORS.textSecondary, fontSize: 11, fontWeight: '600', marginBottom: 4 },
  controlOptions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  controlChip: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6,
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  controlChipActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  controlChipText: { color: SA_COLORS.textSecondary, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  controlChipTextActive: { color: SA_COLORS.accent },

  descriptionBox: {
    backgroundColor: SA_COLORS.card, marginHorizontal: 16, borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: SA_COLORS.border, marginBottom: 8,
  },
  descriptionLabel: { color: SA_COLORS.textSecondary, fontSize: 11, fontWeight: '600', marginBottom: 4 },
  descriptionText: { color: SA_COLORS.text, fontSize: 13, lineHeight: 20 },

  repliesScroll: { flex: 1 },
  repliesContent: { paddingHorizontal: 16, paddingBottom: 8 },

  replyBubble: {
    borderRadius: 10, padding: 12, marginBottom: 8, maxWidth: '85%',
  },
  replyAdmin: {
    backgroundColor: SA_COLORS.accentMuted, alignSelf: 'flex-end',
    borderWidth: 1, borderColor: SA_COLORS.accent + '33',
  },
  replyTenant: {
    backgroundColor: SA_COLORS.card, alignSelf: 'flex-start',
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  replyHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  replyAuthor: { color: SA_COLORS.accent, fontSize: 11, fontWeight: '700' },
  replyDate: { color: SA_COLORS.textSecondary, fontSize: 10 },
  replyMessage: { color: SA_COLORS.text, fontSize: 13, lineHeight: 18 },

  replyInputRow: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 16, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: SA_COLORS.border,
    backgroundColor: SA_COLORS.card,
  },
  replyInput: {
    flex: 1, backgroundColor: SA_COLORS.background, borderRadius: 10, paddingHorizontal: 12,
    paddingVertical: 8, color: SA_COLORS.text, fontSize: 14, maxHeight: 100,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  sendBtn: {
    backgroundColor: SA_COLORS.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8,
  },
  sendBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
