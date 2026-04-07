import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, FlatList, StyleSheet, SafeAreaView, Pressable, TextInput,
  RefreshControl, ActivityIndicator, Alert, Modal, ScrollView, Share, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { SA_COLORS, formatDateTime } from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AuditEntry {
  id: number;
  admin_id: number;
  admin_name: string;
  action: string;
  resource_type: string;
  resource_id: string | number | null;
  ip_address: string | null;
  request_details: string | null; // JSON string
  created_at: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function AuditLogScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Filters
  const [adminFilter, setAdminFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Detail
  const [selectedEntry, setSelectedEntry] = useState<AuditEntry | null>(null);

  const fetchEntries = useCallback(async (pageNum = 1, append = false) => {
    try {
      const params: Record<string, string | number> = { limit: 30, page: pageNum };
      if (adminFilter) params.admin_name = adminFilter;
      if (actionFilter) params.action = actionFilter;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;

      const res = await api.get('/saas/audit-logs', { params });
      const data = res.data || [];

      if (append) {
        setEntries(prev => [...prev, ...data]);
      } else {
        setEntries(data);
      }
      setHasMore(data.length >= 30);
      setPage(pageNum);
    } catch {
      if (!append) Alert.alert('Error', 'Failed to load audit logs');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [api, adminFilter, actionFilter, dateFrom, dateTo]);

  useEffect(() => { fetchEntries(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchEntries(1, false);
    setRefreshing(false);
  }, [fetchEntries]);

  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    fetchEntries(page + 1, true);
  }, [hasMore, loadingMore, page, fetchEntries]);

  const applyFilters = () => {
    setShowFilters(false);
    setLoading(true);
    fetchEntries(1, false);
  };

  const clearFilters = () => {
    setAdminFilter('');
    setActionFilter('');
    setDateFrom('');
    setDateTo('');
    setShowFilters(false);
    setLoading(true);
    fetchEntries(1, false);
  };

  const exportEntry = useCallback(async (entry: AuditEntry) => {
    try {
      let details = '';
      if (entry.request_details) {
        try {
          details = JSON.stringify(JSON.parse(entry.request_details), null, 2);
        } catch {
          details = entry.request_details;
        }
      }

      const content = [
        `Audit Log Entry #${entry.id}`,
        `Date: ${formatDateTime(entry.created_at)}`,
        `Admin: ${entry.admin_name}`,
        `Action: ${entry.action}`,
        `Resource: ${entry.resource_type}${entry.resource_id ? ` (${entry.resource_id})` : ''}`,
        `IP: ${entry.ip_address || '—'}`,
        details ? `\nRequest Details:\n${details}` : '',
      ].filter(Boolean).join('\n');

      await Share.share({ message: content, title: `Audit Log #${entry.id}` });
    } catch {
      // User cancelled share
    }
  }, []);

  const getActionColor = (action: string): string => {
    if (action.includes('delete') || action.includes('remove')) return SA_COLORS.error;
    if (action.includes('create') || action.includes('add')) return SA_COLORS.success;
    if (action.includes('update') || action.includes('change')) return SA_COLORS.warning;
    if (action.includes('suspend') || action.includes('disable')) return SA_COLORS.error;
    return SA_COLORS.accent;
  };

  const renderEntry = useCallback(({ item }: { item: AuditEntry }) => {
    const actionColor = getActionColor(item.action);
    return (
      <Pressable
        style={({ pressed }) => [styles.entryCard, pressed && { backgroundColor: SA_COLORS.cardHover }]}
        onPress={() => setSelectedEntry(item)}
      >
        <View style={styles.entryHeader}>
          <View style={[styles.actionDot, { backgroundColor: actionColor }]} />
          <Text style={styles.entryAction}>{item.action}</Text>
          <Text style={styles.entryDate}>{formatDateTime(item.created_at)}</Text>
        </View>
        <View style={styles.entryMeta}>
          <Text style={styles.entryAdmin}>{item.admin_name}</Text>
          {item.resource_type && (
            <Text style={styles.entryResource}>
              {item.resource_type}{item.resource_id ? ` #${item.resource_id}` : ''}
            </Text>
          )}
          {item.ip_address && (
            <Text style={styles.entryIp}>{item.ip_address}</Text>
          )}
        </View>
      </Pressable>
    );
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={SA_COLORS.accent} />
          <Text style={styles.loadingText}>Loading audit log...</Text>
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
        <Pressable style={styles.filterToggle} onPress={() => setShowFilters(true)}>
          <Text style={styles.filterToggleText}>Filters</Text>
        </Pressable>
      </View>
      <View style={styles.titleArea}>
        <Text style={styles.screenTitle}>Audit Log</Text>
        <Text style={styles.screenSub}>Platform admin activity</Text>
      </View>

      {/* Active filter indicators */}
      {(adminFilter || actionFilter || dateFrom || dateTo) && (
        <View style={styles.activeFilters}>
          {adminFilter ? <FilterTag label={`Admin: ${adminFilter}`} /> : null}
          {actionFilter ? <FilterTag label={`Action: ${actionFilter}`} /> : null}
          {dateFrom ? <FilterTag label={`From: ${dateFrom}`} /> : null}
          {dateTo ? <FilterTag label={`To: ${dateTo}`} /> : null}
          <Pressable onPress={clearFilters}>
            <Text style={styles.clearFiltersText}>Clear all</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={entries}
        keyExtractor={item => String(item.id)}
        renderItem={renderEntry}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={SA_COLORS.accent} style={{ marginVertical: 16 }} /> : null
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>L</Text>
            <Text style={styles.emptyText}>No audit log entries</Text>
          </View>
        }
      />

      {/* Filter Modal */}
      <Modal visible={showFilters} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filters</Text>
              <Pressable style={styles.closeBtn} onPress={() => setShowFilters(false)}>
                <Text style={styles.closeBtnText}>X</Text>
              </Pressable>
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Admin Name</Text>
              <TextInput
                style={styles.formInput}
                value={adminFilter}
                onChangeText={setAdminFilter}
                placeholder="Filter by admin..."
                placeholderTextColor={SA_COLORS.textSecondary}
              />
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Action Type</Text>
              <TextInput
                style={styles.formInput}
                value={actionFilter}
                onChangeText={setActionFilter}
                placeholder="e.g., create, update, delete..."
                placeholderTextColor={SA_COLORS.textSecondary}
              />
            </View>

            <View style={styles.dateRow}>
              <View style={[styles.formGroup, { flex: 1 }]}>
                <Text style={styles.formLabel}>From Date</Text>
                <TextInput
                  style={styles.formInput}
                  value={dateFrom}
                  onChangeText={setDateFrom}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={SA_COLORS.textSecondary}
                />
              </View>
              <View style={[styles.formGroup, { flex: 1 }]}>
                <Text style={styles.formLabel}>To Date</Text>
                <TextInput
                  style={styles.formInput}
                  value={dateTo}
                  onChangeText={setDateTo}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={SA_COLORS.textSecondary}
                />
              </View>
            </View>

            <View style={styles.filterActions}>
              <Pressable style={styles.applyBtn} onPress={applyFilters}>
                <Text style={styles.applyBtnText}>Apply Filters</Text>
              </Pressable>
              <Pressable style={styles.clearBtn} onPress={clearFilters}>
                <Text style={styles.clearBtnText}>Clear All</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Detail Modal */}
      <Modal visible={!!selectedEntry} animationType="slide" presentationStyle="pageSheet">
        {selectedEntry && (
          <SafeAreaView style={styles.modalContainer}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Audit Entry #{selectedEntry.id}</Text>
                <Pressable style={styles.closeBtn} onPress={() => setSelectedEntry(null)}>
                  <Text style={styles.closeBtnText}>X</Text>
                </Pressable>
              </View>

              <View style={styles.detailCard}>
                <DetailField label="Timestamp" value={formatDateTime(selectedEntry.created_at)} />
                <DetailField label="Admin" value={selectedEntry.admin_name} />
                <DetailField label="Action" value={selectedEntry.action} valueColor={getActionColor(selectedEntry.action)} />
                <DetailField label="Resource Type" value={selectedEntry.resource_type || '—'} />
                <DetailField label="Resource ID" value={selectedEntry.resource_id != null ? String(selectedEntry.resource_id) : '—'} />
                <DetailField label="IP Address" value={selectedEntry.ip_address || '—'} />
              </View>

              {selectedEntry.request_details && (
                <View style={styles.detailCard}>
                  <Text style={styles.detailCardTitle}>Request Details</Text>
                  <ScrollView horizontal>
                    <Text style={styles.jsonText}>
                      {(() => {
                        try {
                          return JSON.stringify(JSON.parse(selectedEntry.request_details), null, 2);
                        } catch {
                          return selectedEntry.request_details;
                        }
                      })()}
                    </Text>
                  </ScrollView>
                </View>
              )}

              <Pressable style={styles.exportBtn} onPress={() => exportEntry(selectedEntry)}>
                <Text style={styles.exportBtnText}>Export via Share</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function FilterTag({ label }: { label: string }) {
  return (
    <View style={styles.filterTag}>
      <Text style={styles.filterTagText}>{label}</Text>
    </View>
  );
}

function DetailField({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={styles.detailField}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: SA_COLORS.textSecondary, fontSize: 14 },

  screenHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 12,
  },
  backText: { color: SA_COLORS.accent, fontSize: 14, fontWeight: '600' },
  filterToggle: {
    backgroundColor: SA_COLORS.card, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  filterToggleText: { color: SA_COLORS.textSecondary, fontSize: 13, fontWeight: '600' },

  titleArea: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },

  activeFilters: {
    flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap',
    paddingHorizontal: 16, paddingBottom: 8,
  },
  filterTag: {
    backgroundColor: SA_COLORS.accentMuted, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
  },
  filterTagText: { color: SA_COLORS.accent, fontSize: 10, fontWeight: '600' },
  clearFiltersText: { color: SA_COLORS.error, fontSize: 11, fontWeight: '600' },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  entryCard: {
    backgroundColor: SA_COLORS.card, borderRadius: 10, padding: 12, marginBottom: 6,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  entryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionDot: { width: 8, height: 8, borderRadius: 4 },
  entryAction: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600', flex: 1 },
  entryDate: { color: SA_COLORS.textSecondary, fontSize: 10 },
  entryMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' },
  entryAdmin: { color: SA_COLORS.accent, fontSize: 11, fontWeight: '600' },
  entryResource: { color: SA_COLORS.textSecondary, fontSize: 11 },
  entryIp: { color: SA_COLORS.textSecondary, fontSize: 10 },

  emptyContainer: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { color: SA_COLORS.textSecondary, fontSize: 40, fontWeight: 'bold', marginBottom: 8 },
  emptyText: { color: SA_COLORS.textSecondary, fontSize: 14 },

  // Modals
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
  dateRow: { flexDirection: 'row', gap: 10 },

  filterActions: { gap: 10, marginTop: 8 },
  applyBtn: { backgroundColor: SA_COLORS.accent, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  applyBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  clearBtn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  clearBtnText: { color: SA_COLORS.textSecondary, fontSize: 14, fontWeight: '600' },

  // Detail
  detailCard: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  detailCardTitle: { color: SA_COLORS.text, fontSize: 14, fontWeight: '700', marginBottom: 10 },
  detailField: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  detailLabel: { color: SA_COLORS.textSecondary, fontSize: 13 },
  detailValue: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600' },

  jsonText: {
    color: SA_COLORS.text, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 18,
  },

  exportBtn: {
    backgroundColor: SA_COLORS.accentMuted, paddingVertical: 14, borderRadius: 10, alignItems: 'center',
    borderWidth: 1, borderColor: SA_COLORS.accent + '33',
  },
  exportBtnText: { color: SA_COLORS.accent, fontSize: 14, fontWeight: '700' },
});
