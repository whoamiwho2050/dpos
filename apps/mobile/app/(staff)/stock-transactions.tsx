import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  SafeAreaView,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  TextInput,
  Share,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface StockTransaction {
  id: number;
  stock_id: number;
  stock_name?: string;
  transaction_type: string;
  quantity_change: number;
  quantity_before?: number;
  quantity_after?: number;
  cost_at_transaction?: number;
  notes?: string;
  reason_code?: string;
  user_name?: string;
  reference_id?: number;
  created_at: string;
}

interface StockItem {
  id: number;
  name: string;
}

type TransactionType = '' | 'received' | 'restock' | 'used' | 'sale' | 'wasted' | 'adjustment' | 'initial';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TRANSACTION_TYPES: { value: TransactionType; label: string }[] = [
  { value: '', label: 'All Types' },
  { value: 'received', label: 'Received' },
  { value: 'restock', label: 'Restock' },
  { value: 'used', label: 'Used' },
  { value: 'sale', label: 'Sold' },
  { value: 'wasted', label: 'Wasted' },
  { value: 'adjustment', label: 'Adjusted' },
  { value: 'initial', label: 'Initial' },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function StockTransactionsScreen() {
  const theme = useTheme();
  const s = createS(theme);

  function getTypeBadgeColor(type: string): string {
    switch (type) {
      case 'restock':
      case 'received':
        return theme.success;
      case 'sale':
      case 'used':
        return theme.error;
      case 'wasted':
        return theme.warning;
      case 'adjustment':
        return theme.accent;
      default:
        return theme.textSecondary;
    }
  }
  const api = useApi();
  const router = useRouter();

  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [filterType, setFilterType] = useState<TransactionType>('');
  const [filterStockId, setFilterStockId] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [showItemPicker, setShowItemPicker] = useState(false);

  // ---- Load data ----
  const fetchTransactions = useCallback(async () => {
    try {
      setError(null);
      const params: any = { limit: 200 };
      if (filterType) params.transactionType = filterType;
      if (filterStockId) params.stockId = filterStockId;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await api.get('/stock/transactions', { params });
      setTransactions(Array.isArray(res.data) ? res.data : []);
    } catch (e: any) {
      setError(e.response?.data?.error || e.message || 'Failed to load transactions');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api, filterType, filterStockId, startDate, endDate]);

  const fetchStockItems = useCallback(async () => {
    try {
      const res = await api.get('/stock');
      setStockItems(Array.isArray(res.data) ? res.data : []);
    } catch {
      // non-blocking
    }
  }, [api]);

  useEffect(() => {
    fetchTransactions();
    fetchStockItems();
  }, [fetchTransactions, fetchStockItems]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchTransactions();
  }, [fetchTransactions]);

  // ---- Export ----
  const handleExport = async () => {
    if (transactions.length === 0) {
      Alert.alert('No Data', 'No transactions to export');
      return;
    }

    const headers = ['Date', 'Item', 'Type', 'Qty Before', 'Qty After', 'Change', 'Cost/Unit', 'User', 'Notes'];
    const rows = transactions.map((t) => [
      new Date(t.created_at).toLocaleString(),
      t.stock_name || 'N/A',
      t.transaction_type,
      String(t.quantity_before ?? 'N/A'),
      String(t.quantity_after ?? 'N/A'),
      t.quantity_change >= 0 ? `+${t.quantity_change}` : String(t.quantity_change),
      t.cost_at_transaction ? `$${parseFloat(String(t.cost_at_transaction)).toFixed(2)}` : 'N/A',
      t.user_name || 'System',
      t.notes || '-',
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');

    try {
      await Share.share({
        message: csv,
        title: `Stock Transactions Export`,
      });
    } catch {
      Alert.alert('Export', 'Export functionality requires native file sharing support.');
    }
  };

  // ---- Clear filters ----
  const clearFilters = () => {
    setFilterType('');
    setFilterStockId('');
    setStartDate('');
    setEndDate('');
    setShowFilterModal(false);
  };

  const hasActiveFilters = !!filterType || !!filterStockId || !!startDate || !!endDate;
  const selectedStock = stockItems.find((s) => String(s.id) === filterStockId);

  // ---- Render ----
  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[s.emptyText, { marginTop: 12 }]}>Loading transactions...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <Text style={{ color: theme.error, fontSize: 16, marginBottom: 12 }}>{error}</Text>
          <Pressable style={s.retryBtn} onPress={fetchTransactions}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const renderTransaction = ({ item: txn }: { item: StockTransaction }) => {
    const typeColor = getTypeBadgeColor(txn.transaction_type);
    const isPositive = txn.quantity_change >= 0;

    return (
      <View style={s.txnCard}>
        <View style={s.txnHeader}>
          <View style={{ flex: 1 }}>
            <Text style={s.txnItemName}>{txn.stock_name || `Item #${txn.stock_id}`}</Text>
            <View style={s.txnMeta}>
              <View style={[s.typeBadge, { backgroundColor: typeColor + '22' }]}>
                <Text style={[s.typeBadgeText, { color: typeColor }]}>
                  {txn.transaction_type}
                </Text>
              </View>
              <Text style={s.txnDate}>
                {new Date(txn.created_at).toLocaleDateString()}{' '}
                {new Date(txn.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          </View>
          <Text style={[s.txnChange, { color: isPositive ? theme.success : theme.error }]}>
            {isPositive ? '+' : ''}
            {txn.quantity_change}
          </Text>
        </View>

        {/* Details row */}
        <View style={s.txnDetails}>
          {txn.quantity_before != null && (
            <Text style={s.txnDetailText}>
              {txn.quantity_before} → {txn.quantity_after}
            </Text>
          )}
          {txn.user_name && (
            <Text style={s.txnDetailText}>by {txn.user_name}</Text>
          )}
          {txn.cost_at_transaction && (
            <Text style={s.txnDetailText}>
              @ ${parseFloat(String(txn.cost_at_transaction)).toFixed(2)}/unit
            </Text>
          )}
        </View>

        {(txn.notes || txn.reason_code) && (
          <View style={s.txnNotes}>
            {txn.reason_code && (
              <Text style={s.txnReasonText}>
                Reason: {txn.reason_code.replace(/_/g, ' ')}
              </Text>
            )}
            {txn.notes && <Text style={s.txnNotesText}>{txn.notes}</Text>}
          </View>
        )}

        {txn.reference_id && (
          <Text style={s.txnRef}>Ref: #{txn.reference_id}</Text>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: theme.accent, fontSize: 16 }}>← Back</Text>
        </Pressable>
        <Text style={s.headerTitle}>Transactions</Text>
        <View style={s.headerActions}>
          <Pressable style={s.headerBtn} onPress={handleExport}>
            <Text style={s.headerBtnText}>Export</Text>
          </Pressable>
          <Pressable
            style={[s.headerBtn, hasActiveFilters && { backgroundColor: theme.accent + '33', borderColor: theme.accent }]}
            onPress={() => setShowFilterModal(true)}
          >
            <Text style={[s.headerBtnText, hasActiveFilters && { color: theme.accent }]}>
              Filter{hasActiveFilters ? ' *' : ''}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Active filter chips */}
      {hasActiveFilters && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.activeFilters}>
          {filterType && (
            <View style={s.activeChip}>
              <Text style={s.activeChipText}>{filterType}</Text>
              <Pressable onPress={() => setFilterType('')}>
                <Text style={s.activeChipX}>✕</Text>
              </Pressable>
            </View>
          )}
          {selectedStock && (
            <View style={s.activeChip}>
              <Text style={s.activeChipText}>{selectedStock.name}</Text>
              <Pressable onPress={() => setFilterStockId('')}>
                <Text style={s.activeChipX}>✕</Text>
              </Pressable>
            </View>
          )}
          {startDate && (
            <View style={s.activeChip}>
              <Text style={s.activeChipText}>From: {startDate}</Text>
              <Pressable onPress={() => setStartDate('')}>
                <Text style={s.activeChipX}>✕</Text>
              </Pressable>
            </View>
          )}
          {endDate && (
            <View style={s.activeChip}>
              <Text style={s.activeChipText}>To: {endDate}</Text>
              <Pressable onPress={() => setEndDate('')}>
                <Text style={s.activeChipX}>✕</Text>
              </Pressable>
            </View>
          )}
          <Pressable style={s.clearChip} onPress={clearFilters}>
            <Text style={s.clearChipText}>Clear All</Text>
          </Pressable>
        </ScrollView>
      )}

      {/* Quick type filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.pillScroll}
        contentContainerStyle={s.pillContainer}
      >
        {TRANSACTION_TYPES.map((tt) => (
          <Pressable
            key={tt.value}
            style={[s.pill, filterType === tt.value && s.pillActive]}
            onPress={() => setFilterType(tt.value)}
          >
            <Text style={[s.pillText, filterType === tt.value && s.pillTextActive]}>
              {tt.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Summary bar */}
      <View style={s.summaryBar}>
        <Text style={s.summaryText}>
          {transactions.length} transaction{transactions.length !== 1 ? 's' : ''}
        </Text>
        <Text style={s.summaryText}>
          In:{' '}
          <Text style={{ color: theme.success }}>
            +{transactions.filter((t) => t.quantity_change > 0).reduce((sum, t) => sum + t.quantity_change, 0)}
          </Text>
          {'  '}Out:{' '}
          <Text style={{ color: theme.error }}>
            {transactions.filter((t) => t.quantity_change < 0).reduce((sum, t) => sum + t.quantity_change, 0)}
          </Text>
        </Text>
      </View>

      {/* Transaction list */}
      <FlatList
        data={transactions}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderTransaction}
        contentContainerStyle={s.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
        ListEmptyComponent={
          <View style={s.center}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>📋</Text>
            <Text style={s.emptyText}>No transactions found</Text>
            <Text style={[s.emptyText, { fontSize: 13 }]}>
              {hasActiveFilters ? 'Try adjusting your filters' : 'Stock movements will appear here'}
            </Text>
          </View>
        }
      />

      {/* ---- Filter Modal ---- */}
      <Modal visible={showFilterModal} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Filter Transactions</Text>
              <Pressable onPress={() => setShowFilterModal(false)}>
                <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.modalBody}>
              {/* Stock item filter */}
              <Text style={s.label}>Stock Item</Text>
              <Pressable style={s.pickerBtn} onPress={() => setShowItemPicker(true)}>
                <Text style={selectedStock ? s.pickerText : s.pickerPlaceholder}>
                  {selectedStock?.name || 'All Items'}
                </Text>
                <Text style={{ color: theme.textSecondary }}>▾</Text>
              </Pressable>

              {/* Transaction type */}
              <Text style={s.label}>Transaction Type</Text>
              <View style={s.chipContainer}>
                {TRANSACTION_TYPES.map((tt) => (
                  <Pressable
                    key={tt.value}
                    style={[s.chip, filterType === tt.value && s.chipActive]}
                    onPress={() => setFilterType(tt.value)}
                  >
                    <Text style={[s.chipText, filterType === tt.value && s.chipTextActive]}>
                      {tt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* Date range */}
              <Text style={s.label}>Start Date</Text>
              <TextInput
                style={s.input}
                value={startDate}
                onChangeText={setStartDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={s.label}>End Date</Text>
              <TextInput
                style={s.input}
                value={endDate}
                onChangeText={setEndDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.textSecondary}
              />

              <View style={s.filterActions}>
                <Pressable
                  style={[s.filterBtn, { backgroundColor: theme.border }]}
                  onPress={clearFilters}
                >
                  <Text style={s.filterBtnText}>Clear All</Text>
                </Pressable>
                <Pressable
                  style={[s.filterBtn, { backgroundColor: theme.accent }]}
                  onPress={() => {
                    setShowFilterModal(false);
                    fetchTransactions();
                  }}
                >
                  <Text style={s.filterBtnText}>Apply Filters</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ---- Item Picker Modal ---- */}
      <Modal visible={showItemPicker} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Select Stock Item</Text>
              <Pressable onPress={() => setShowItemPicker(false)}>
                <Text style={{ color: theme.accent, fontSize: 16 }}>Done</Text>
              </Pressable>
            </View>
            <Pressable
              style={[s.pickerOption, !filterStockId && s.pickerOptionActive]}
              onPress={() => {
                setFilterStockId('');
                setShowItemPicker(false);
              }}
            >
              <Text style={[s.pickerOptionText, !filterStockId && { color: theme.accent }]}>
                All Items
              </Text>
            </Pressable>
            <FlatList
              data={stockItems}
              keyExtractor={(item) => String(item.id)}
              renderItem={({ item }) => (
                <Pressable
                  style={[
                    s.pickerOption,
                    filterStockId === String(item.id) && s.pickerOptionActive,
                  ]}
                  onPress={() => {
                    setFilterStockId(String(item.id));
                    setShowItemPicker(false);
                  }}
                >
                  <Text
                    style={[
                      s.pickerOptionText,
                      filterStockId === String(item.id) && { color: theme.accent },
                    ]}
                  >
                    {item.name}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createS = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
  },
  headerTitle: { color: theme.text, fontSize: 20, fontWeight: 'bold', flex: 1 },
  headerActions: { flexDirection: 'row', gap: 8 },
  headerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  headerBtnText: { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },

  // Active filters
  activeFilters: { maxHeight: 40, paddingHorizontal: 16, marginBottom: 4 },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.accent + '22',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    marginRight: 8,
    gap: 6,
  },
  activeChipText: { color: theme.accent, fontSize: 12, fontWeight: '500', textTransform: 'capitalize' },
  activeChipX: { color: theme.accent, fontSize: 12 },
  clearChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: theme.error + '22',
    marginRight: 8,
  },
  clearChipText: { color: theme.error, fontSize: 12, fontWeight: '500' },

  // Pills
  pillScroll: { maxHeight: 44, marginBottom: 4 },
  pillContainer: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  pillActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  pillText: { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },
  pillTextActive: { color: theme.text },

  // Summary
  summaryBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  summaryText: { color: theme.textSecondary, fontSize: 13 },

  // List
  listContent: { padding: 16, paddingBottom: 40 },

  // Transaction card
  txnCard: {
    backgroundColor: theme.surface,
    borderRadius: 12,
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
  },
  txnHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  txnItemName: { color: theme.text, fontSize: 15, fontWeight: '600' },
  txnMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 8 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  typeBadgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  txnDate: { color: theme.textSecondary, fontSize: 11 },
  txnChange: { fontSize: 20, fontWeight: '800', marginLeft: 12 },

  txnDetails: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.border + '66',
  },
  txnDetailText: { color: theme.textSecondary, fontSize: 12 },

  txnNotes: {
    marginTop: 6,
    padding: 8,
    backgroundColor: theme.background,
    borderRadius: 6,
  },
  txnReasonText: { color: theme.warning, fontSize: 12, fontWeight: '500', textTransform: 'capitalize' },
  txnNotesText: { color: theme.textSecondary, fontSize: 12, marginTop: 2 },
  txnRef: { color: theme.textSecondary, fontSize: 11, marginTop: 4 },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  modalTitle: { color: theme.text, fontSize: 17, fontWeight: '700' },
  modalBody: { padding: 16 },

  // Filter form
  label: { color: theme.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: theme.surface,
    borderRadius: 10,
    padding: 12,
    color: theme.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.border,
  },
  pickerBtn: {
    backgroundColor: theme.surface,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pickerText: { color: theme.text, fontSize: 15 },
  pickerPlaceholder: { color: theme.textSecondary, fontSize: 15 },

  chipContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  chipActive: { backgroundColor: theme.accent + '33', borderColor: theme.accent },
  chipText: { color: theme.textSecondary, fontSize: 12, fontWeight: '500' },
  chipTextActive: { color: theme.accent },

  filterActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  filterBtn: {
    flex: 1,
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  filterBtnText: { color: theme.text, fontSize: 15, fontWeight: '600' },

  // Picker option
  pickerOption: {
    padding: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  pickerOptionActive: { backgroundColor: theme.accent + '15' },
  pickerOptionText: { color: theme.text, fontSize: 15 },

  retryBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyText: { color: theme.textSecondary, fontSize: 15, textAlign: 'center' },
});
