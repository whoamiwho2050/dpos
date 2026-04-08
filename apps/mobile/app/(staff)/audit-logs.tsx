import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Share,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AuditLog {
  id: number;
  user_id?: number;
  user_name?: string;
  action: string;
  resource?: string;
  resource_id?: number;
  details?: string;
  metadata?: string;
  ip_address?: string;
  created_at: string;
}

type ActionFilter = '' | 'login' | 'order' | 'payment' | 'stock' | 'settings' | 'staff' | 'invoice';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ACTION_TYPES: { value: ActionFilter; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'login', label: 'Login' },
  { value: 'order', label: 'Order' },
  { value: 'payment', label: 'Payment' },
  { value: 'stock', label: 'Stock' },
  { value: 'settings', label: 'Settings' },
  { value: 'staff', label: 'Staff' },
  { value: 'invoice', label: 'Invoice' },
];

// Note: these colors are resolved dynamically inside the component via getActionColor()
const ACTION_COLORS_STATIC: Record<string, { bg: string; fg: string }> = {
  void_item: { bg: '#ff980022', fg: '#ff9800' },
  shift_opened: { bg: '#e040fb22', fg: '#e040fb' },
  shift_closed: { bg: '#e040fb22', fg: '#e040fb' },
  login: { bg: '#26c6da22', fg: '#26c6da' },
  logout: { bg: '#26c6da22', fg: '#26c6da' },
  settings_updated: { bg: '#78909c22', fg: '#78909c' },
};

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function AuditLogsScreen() {
  const theme = useTheme();
  const styles = createStyles(theme);
  const api = useApi();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('');
  const [startDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [endDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Detail
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  // --------------------------------------------------
  // Fetch
  // --------------------------------------------------
  const fetchLogs = useCallback(async () => {
    try {
      setError(null);
      const params: any = { startDate, endDate };
      if (actionFilter) params.action = actionFilter;
      const res = await api.get('/audit-logs', { params });
      setLogs(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [api, actionFilter, startDate, endDate]);

  useEffect(() => { fetchLogs(); }, [actionFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchLogs();
    setRefreshing(false);
  }, [fetchLogs]);

  // --------------------------------------------------
  // Filter
  // --------------------------------------------------
  const filtered = useMemo(() => {
    if (!search.trim()) return logs;
    const q = search.toLowerCase();
    return logs.filter((log) =>
      log.action.toLowerCase().includes(q) ||
      log.user_name?.toLowerCase().includes(q) ||
      log.details?.toLowerCase().includes(q) ||
      log.resource?.toLowerCase().includes(q)
    );
  }, [logs, search]);

  // --------------------------------------------------
  // Export
  // --------------------------------------------------
  const exportLogs = async () => {
    const headers = 'Date,User,Action,Resource,Details';
    const rows = filtered.map((log) =>
      `"${new Date(log.created_at).toLocaleString()}","${log.user_name || 'System'}","${log.action}","${log.resource || ''}","${(log.details || '').replace(/"/g, '""')}"`
    );
    const csv = [headers, ...rows].join('\n');
    await Share.share({
      message: csv,
      title: `audit-logs-${new Date().toISOString().split('T')[0]}.csv`,
    });
  };

  // --------------------------------------------------
  // Detail view
  // --------------------------------------------------
  const openDetail = (log: AuditLog) => {
    setSelectedLog(log);
    setShowDetail(true);
  };

  const parseMetadata = (metadata?: string): Record<string, any> | null => {
    if (!metadata) return null;
    try { return JSON.parse(metadata); } catch { return null; }
  };

  // --------------------------------------------------
  // Sub-components
  // --------------------------------------------------
  function DetailRow({ label, value }: { label: string; value: string }) {
    return (
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    );
  }

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const renderLog = ({ item }: { item: AuditLog }) => {
    const ACTION_COLORS: Record<string, { bg: string; fg: string }> = {
      ...ACTION_COLORS_STATIC,
      order_created: { bg: theme.accent + '22', fg: theme.accent },
      order_updated: { bg: theme.accent + '22', fg: theme.accent },
      order_cancelled: { bg: theme.error + '22', fg: theme.error },
      refund_processed: { bg: theme.warning + '22', fg: theme.warning },
      discount_applied: { bg: theme.success + '22', fg: theme.success },
      stock_updated: { bg: theme.success + '22', fg: theme.success },
      payment_received: { bg: theme.success + '22', fg: theme.success },
    };
    const ac = ACTION_COLORS[item.action] || { bg: theme.border, fg: theme.textSecondary };
    return (
      <Pressable style={styles.logCard} onPress={() => openDetail(item)}>
        <View style={styles.logHeader}>
          <View style={[styles.actionBadge, { backgroundColor: ac.bg }]}>
            <Text style={[styles.actionText, { color: ac.fg }]}>
              {item.action.replace(/_/g, ' ')}
            </Text>
          </View>
          <Text style={styles.logTime}>
            {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
        <View style={styles.logBody}>
          <Text style={styles.logUser}>{item.user_name || 'System'}</Text>
          {item.details && (
            <Text style={styles.logDetails} numberOfLines={2}>{item.details}</Text>
          )}
        </View>
        <Text style={styles.logDate}>
          {new Date(item.created_at).toLocaleDateString()}
          {item.resource ? ` | ${item.resource}${item.resource_id ? ` #${item.resource_id}` : ''}` : ''}
        </Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Search */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search logs..."
          placeholderTextColor={theme.textSecondary}
        />
        <Pressable style={styles.exportBtn} onPress={exportLogs}>
          <Text style={styles.exportBtnText}>Export</Text>
        </Pressable>
      </View>

      {/* Action Type Filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
        {ACTION_TYPES.map((at) => (
          <Pressable
            key={at.value}
            style={[styles.filterChip, actionFilter === at.value && styles.filterChipActive]}
            onPress={() => setActionFilter(at.value)}
          >
            <Text style={[styles.filterChipText, actionFilter === at.value && styles.filterChipTextActive]}>
              {at.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchLogs}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderLog}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>Au</Text>
              <Text style={styles.emptyTitle}>No Audit Logs</Text>
              <Text style={styles.emptySubtitle}>No logs match the selected filters</Text>
            </View>
          }
        />
      )}

      {/* ============ DETAIL MODAL ============ */}
      <Modal visible={showDetail} animationType="slide" transparent>
        <View style={styles.detailOverlay}>
          <View style={styles.detailModal}>
            <View style={styles.detailHeader}>
              <Text style={styles.detailTitle}>Log Detail</Text>
              <Pressable onPress={() => setShowDetail(false)}>
                <Text style={styles.detailClose}>Close</Text>
              </Pressable>
            </View>
            {selectedLog && (
              <ScrollView contentContainerStyle={styles.detailContent}>
                <DetailRow label="Timestamp" value={new Date(selectedLog.created_at).toLocaleString()} />
                <DetailRow label="User" value={selectedLog.user_name || 'System'} />
                <DetailRow label="Action" value={selectedLog.action.replace(/_/g, ' ')} />
                {selectedLog.resource && (
                  <DetailRow label="Resource" value={`${selectedLog.resource}${selectedLog.resource_id ? ` #${selectedLog.resource_id}` : ''}`} />
                )}
                {selectedLog.details && (
                  <DetailRow label="Details" value={selectedLog.details} />
                )}
                {selectedLog.ip_address && (
                  <DetailRow label="IP Address" value={selectedLog.ip_address} />
                )}

                {/* Metadata (JSON) */}
                {selectedLog.metadata && (
                  <View style={styles.metadataSection}>
                    <Text style={styles.metadataTitle}>Metadata</Text>
                    <View style={styles.metadataBox}>
                      {(() => {
                        const meta = parseMetadata(selectedLog.metadata);
                        if (!meta) return <Text style={styles.metadataText}>{selectedLog.metadata}</Text>;
                        return Object.entries(meta).map(([key, val]) => (
                          <View key={key} style={styles.metadataRow}>
                            <Text style={styles.metadataKey}>{key}:</Text>
                            <Text style={styles.metadataValue}>
                              {typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val)}
                            </Text>
                          </View>
                        ));
                      })()}
                    </View>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  searchBar: {
    flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, gap: 8,
  },
  searchInput: {
    flex: 1, backgroundColor: theme.surface, color: theme.text, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 14,
    borderWidth: 1, borderColor: theme.border,
  },
  exportBtn: {
    backgroundColor: theme.border, paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 10, justifyContent: 'center',
  },
  exportBtnText: { color: theme.textSecondary, fontWeight: '600', fontSize: 13 },
  filterBar: { maxHeight: 44, paddingHorizontal: 12, marginBottom: 4 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16,
    backgroundColor: theme.surface, marginRight: 8, borderWidth: 1, borderColor: theme.border,
  },
  filterChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  filterChipText: { color: theme.textSecondary, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: theme.text },
  listContent: { padding: 12, paddingBottom: 40 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { color: theme.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: theme.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: theme.text, fontWeight: '600' },
  logCard: {
    backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: theme.border,
  },
  logHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8,
  },
  actionBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  actionText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  logTime: { color: theme.textSecondary, fontSize: 12 },
  logBody: { marginBottom: 6 },
  logUser: { color: theme.text, fontSize: 14, fontWeight: '600' },
  logDetails: { color: theme.textSecondary, fontSize: 13, marginTop: 4 },
  logDate: { color: theme.textSecondary, fontSize: 11 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: theme.accent,
    backgroundColor: theme.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: theme.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: theme.textSecondary, fontSize: 14, marginTop: 4 },
  // Detail modal
  detailOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end',
  },
  detailModal: {
    backgroundColor: theme.background, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    maxHeight: '80%', minHeight: 300,
  },
  detailHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  detailTitle: { color: theme.text, fontSize: 16, fontWeight: '700' },
  detailClose: { color: theme.error, fontSize: 14, fontWeight: '600' },
  detailContent: { padding: 16, paddingBottom: 40 },
  detailRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  detailLabel: { color: theme.textSecondary, fontSize: 13, width: 100 },
  detailValue: { color: theme.text, fontSize: 14, fontWeight: '500', flex: 1, textAlign: 'right' },
  metadataSection: { marginTop: 16 },
  metadataTitle: {
    color: theme.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginBottom: 8,
  },
  metadataBox: {
    backgroundColor: theme.surface, borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: theme.border,
  },
  metadataText: { color: theme.textSecondary, fontSize: 12, fontFamily: 'monospace' },
  metadataRow: {
    flexDirection: 'row', paddingVertical: 4,
  },
  metadataKey: { color: theme.accent, fontSize: 12, fontWeight: '600', marginRight: 8 },
  metadataValue: { color: theme.text, fontSize: 12, flex: 1 },
});
