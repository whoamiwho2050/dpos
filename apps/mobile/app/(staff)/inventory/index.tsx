import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  SafeAreaView,
  TextInput,
  ScrollView,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { useSocketEvent } from '@/hooks/useSocket';
import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface StockItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  min_threshold: number;
  cost_per_unit: number;
  supplier?: string;
  category?: string;
  track_expiry?: boolean | number;
  expiry_date?: string;
  expiry_alert_days?: number;
  barcode?: string;
}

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
  user_name?: string;
  created_at: string;
}

interface StockBatch {
  id: number;
  batch_number?: string;
  lot_number?: string;
  quantity: number;
  expiry_date?: string;
  cost_per_unit?: number;
}

type StockStatus = 'all' | 'low' | 'out';
type FilterStatus = 'all' | 'low' | 'out';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const UNITS = ['pieces', 'kg', 'g', 'lbs', 'oz', 'liters', 'ml', 'bottles', 'cans', 'boxes', 'bags', 'each'];
const REASON_CODES = ['waste', 'spillage', 'theft', 'correction', 'count_adjustment', 'damaged', 'expired', 'other'];

function getStockStatusColor(item: StockItem, theme: ThemeColors): string {
  if (item.quantity <= 0) return theme.error;
  if (item.quantity <= item.min_threshold) return theme.warning;
  return theme.success;
}

function getStockStatusLabel(item: StockItem): string {
  if (item.quantity <= 0) return 'Out';
  if (item.quantity <= item.min_threshold) return 'Low';
  return 'OK';
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function InventoryScreen() {
  const api = useApi();
  const router = useRouter();
  const theme = useTheme();
  const s = createStyles(theme);

  const [items, setItems] = useState<StockItem[]>([]);
  const [lowStockItems, setLowStockItems] = useState<StockItem[]>([]);
  const [expiringItems, setExpiringItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [categories, setCategories] = useState<string[]>([]);
  const [filterCategory, setFilterCategory] = useState('all');

  // Expand
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [expandedTxns, setExpandedTxns] = useState<StockTransaction[]>([]);
  const [txnLoading, setTxnLoading] = useState(false);

  // Alerts section
  const [showAlerts, setShowAlerts] = useState(true);

  // Restock modal
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [restockItem, setRestockItem] = useState<StockItem | null>(null);
  const [restockForm, setRestockForm] = useState({
    quantity: '',
    cost_per_unit: '',
    supplier: '',
    batch_number: '',
    lot_number: '',
    expiry_date: '',
    notes: '',
  });
  const [restockSaving, setRestockSaving] = useState(false);

  // Adjust modal
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustItem, setAdjustItem] = useState<StockItem | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    quantity: '',
    reason_code: '',
    notes: '',
  });
  const [adjustSaving, setAdjustSaving] = useState(false);

  // Add item modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    unit: 'pieces',
    quantity: '',
    min_threshold: '10',
    cost_per_unit: '',
    supplier: '',
    category: '',
  });
  const [addSaving, setAddSaving] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);

  // ---- Data loading ----
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const params: any = {};
      if (filterCategory !== 'all') params.category = filterCategory;

      const [allRes, lowRes, expiringRes, catRes] = await Promise.all([
        api.get('/stock', { params }),
        api.get('/stock/low-stock').catch(() => ({ data: [] })),
        api.get('/stock/expiring', { params: { days: 7 } }).catch(() => ({ data: [] })),
        api.get('/stock/categories').catch(() => ({ data: [] })),
      ]);

      setItems(Array.isArray(allRes.data) ? allRes.data : []);
      setLowStockItems(Array.isArray(lowRes.data) ? lowRes.data : []);
      setExpiringItems(Array.isArray(expiringRes.data) ? expiringRes.data : []);
      setCategories(Array.isArray(catRes.data) ? catRes.data.map((c: any) => typeof c === 'object' ? c.name : c).filter(Boolean) : []);
    } catch (e: any) {
      setError(e.response?.data?.error || e.message || 'Failed to load inventory');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api, filterCategory]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useSocketEvent(
    'stock:list-updated',
    useCallback(() => fetchData(), [fetchData]),
  );
  useSocketEvent(
    'stock:low-stock',
    useCallback(
      (item: any) => {
        Alert.alert('Low Stock Alert', `${item?.name || 'An item'} is running low!`);
        fetchData();
      },
      [fetchData],
    ),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  // ---- Expand item ----
  const toggleExpand = async (item: StockItem) => {
    if (expandedId === item.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.id);
    setTxnLoading(true);
    try {
      const res = await api.get('/stock/transactions', {
        params: { stockId: item.id, limit: 10 },
      });
      setExpandedTxns(Array.isArray(res.data) ? res.data : []);
    } catch {
      setExpandedTxns([]);
    } finally {
      setTxnLoading(false);
    }
  };

  // ---- Filtering ----
  const filtered = items.filter((item) => {
    if (filterStatus === 'low' && item.quantity > item.min_threshold) return false;
    if (filterStatus === 'out' && item.quantity > 0) return false;
    if (search) {
      const q = search.toLowerCase();
      return item.name.toLowerCase().includes(q) || item.supplier?.toLowerCase().includes(q);
    }
    return true;
  });

  // ---- Restock ----
  const openRestock = (item: StockItem) => {
    setRestockItem(item);
    setRestockForm({
      quantity: '',
      cost_per_unit: item.cost_per_unit ? String(item.cost_per_unit) : '',
      supplier: item.supplier || '',
      batch_number: '',
      lot_number: '',
      expiry_date: '',
      notes: '',
    });
    setShowRestockModal(true);
  };

  const submitRestock = async () => {
    if (!restockForm.quantity || parseFloat(restockForm.quantity) <= 0) {
      Alert.alert('Validation', 'Enter a quantity greater than 0');
      return;
    }
    setRestockSaving(true);
    try {
      await api.post(`/stock/${restockItem!.id}/restock`, {
        quantity: parseFloat(restockForm.quantity),
        cost_per_unit: restockForm.cost_per_unit ? parseFloat(restockForm.cost_per_unit) : undefined,
        supplier: restockForm.supplier || undefined,
        batch_number: restockForm.batch_number || undefined,
        lot_number: restockForm.lot_number || undefined,
        expiry_date: restockForm.expiry_date || undefined,
        notes: restockForm.notes || undefined,
      });
      setShowRestockModal(false);
      fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to restock');
    } finally {
      setRestockSaving(false);
    }
  };

  // ---- Adjust ----
  const openAdjust = (item: StockItem) => {
    setAdjustItem(item);
    setAdjustForm({
      quantity: String(item.quantity),
      reason_code: '',
      notes: '',
    });
    setShowAdjustModal(true);
  };

  const submitAdjust = async () => {
    if (!adjustForm.reason_code) {
      Alert.alert('Validation', 'Select a reason for adjustment');
      return;
    }
    setAdjustSaving(true);
    try {
      await api.post(`/stock/${adjustItem!.id}/adjust`, {
        quantity: parseFloat(adjustForm.quantity),
        reason_code: adjustForm.reason_code,
        notes: adjustForm.notes || undefined,
      });
      setShowAdjustModal(false);
      fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to adjust');
    } finally {
      setAdjustSaving(false);
    }
  };

  // ---- Add / Edit Item ----
  const openAddModal = (item: StockItem | null = null) => {
    if (item) {
      setEditingItem(item);
      setAddForm({
        name: item.name,
        unit: item.unit,
        quantity: String(item.quantity),
        min_threshold: String(item.min_threshold),
        cost_per_unit: item.cost_per_unit ? String(item.cost_per_unit) : '',
        supplier: item.supplier || '',
        category: item.category || '',
      });
    } else {
      setEditingItem(null);
      setAddForm({
        name: '',
        unit: 'pieces',
        quantity: '',
        min_threshold: '10',
        cost_per_unit: '',
        supplier: '',
        category: '',
      });
    }
    setShowAddModal(true);
  };

  const submitAdd = async () => {
    if (!addForm.name.trim()) {
      Alert.alert('Validation', 'Name is required');
      return;
    }
    setAddSaving(true);
    try {
      const data = {
        name: addForm.name,
        unit: addForm.unit,
        quantity: parseFloat(addForm.quantity || '0'),
        min_threshold: parseFloat(addForm.min_threshold || '10'),
        cost_per_unit: addForm.cost_per_unit ? parseFloat(addForm.cost_per_unit) : 0,
        supplier: addForm.supplier || undefined,
        category: addForm.category || undefined,
      };
      if (editingItem) {
        await api.put(`/stock/${editingItem.id}`, data);
      } else {
        await api.post('/stock', data);
      }
      setShowAddModal(false);
      fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to save');
    } finally {
      setAddSaving(false);
    }
  };

  const deleteItem = (item: StockItem) => {
    Alert.alert('Delete', `Delete "${item.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/stock/${item.id}`);
            fetchData();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // ---- Render ----
  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[s.emptyText, { marginTop: 12 }]}>Loading inventory...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <Text style={{ color: theme.error, fontSize: 16, marginBottom: 12 }}>{error}</Text>
          <Pressable style={s.retryBtn} onPress={fetchData}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const renderStockItem = ({ item }: { item: StockItem }) => {
    const statusColor = getStockStatusColor(item, theme);
    const statusLabel = getStockStatusLabel(item);
    const isExpanded = expandedId === item.id;

    return (
      <View style={s.itemCard}>
        <Pressable style={s.itemHeader} onPress={() => toggleExpand(item)}>
          {/* Status dot */}
          <View style={[s.statusDot, { backgroundColor: statusColor }]} />

          <View style={{ flex: 1 }}>
            <Text style={s.itemName}>{item.name}</Text>
            <View style={s.itemMeta}>
              <Text style={s.itemMetaText}>
                {item.quantity} {item.unit}
              </Text>
              <Text style={s.itemMetaText}>Min: {item.min_threshold}</Text>
              {item.supplier && <Text style={s.itemMetaText}>{item.supplier}</Text>}
            </View>
          </View>

          <View style={s.itemRight}>
            <View style={[s.statusBadge, { backgroundColor: statusColor + '22' }]}>
              <Text style={[s.statusBadgeText, { color: statusColor }]}>
                {statusLabel}
              </Text>
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 14 }}>
              {isExpanded ? '▴' : '▾'}
            </Text>
          </View>
        </Pressable>

        {/* Action buttons */}
        <View style={s.actionRow}>
          <Pressable style={[s.actionBtn, { backgroundColor: theme.success + '22' }]} onPress={() => openRestock(item)}>
            <Text style={[s.actionBtnText, { color: theme.success }]}>Restock</Text>
          </Pressable>
          <Pressable style={[s.actionBtn, { backgroundColor: theme.warning + '22' }]} onPress={() => openAdjust(item)}>
            <Text style={[s.actionBtnText, { color: theme.warning }]}>Adjust</Text>
          </Pressable>
          <Pressable style={[s.actionBtn, { backgroundColor: theme.accent + '22' }]} onPress={() => openAddModal(item)}>
            <Text style={[s.actionBtnText, { color: theme.accent }]}>Edit</Text>
          </Pressable>
          <Pressable style={[s.actionBtn, { backgroundColor: theme.error + '22' }]} onPress={() => deleteItem(item)}>
            <Text style={[s.actionBtnText, { color: theme.error }]}>Del</Text>
          </Pressable>
        </View>

        {/* Expanded details */}
        {isExpanded && (
          <View style={s.expandedSection}>
            <View style={s.expandedRow}>
              <Text style={s.expandedLabel}>Cost/Unit:</Text>
              <Text style={s.expandedValue}>
                ${item.cost_per_unit?.toFixed(2) || '0.00'}
              </Text>
            </View>
            <View style={s.expandedRow}>
              <Text style={s.expandedLabel}>Total Value:</Text>
              <Text style={s.expandedValue}>
                ${((item.quantity || 0) * (item.cost_per_unit || 0)).toFixed(2)}
              </Text>
            </View>
            {item.category && (
              <View style={s.expandedRow}>
                <Text style={s.expandedLabel}>Category:</Text>
                <Text style={s.expandedValue}>{item.category}</Text>
              </View>
            )}
            {item.expiry_date && (
              <View style={s.expandedRow}>
                <Text style={s.expandedLabel}>Expires:</Text>
                <Text style={s.expandedValue}>{new Date(item.expiry_date).toLocaleDateString()}</Text>
              </View>
            )}

            {/* Recent Transactions */}
            <Text style={s.txnHeader}>Recent Transactions</Text>
            {txnLoading ? (
              <ActivityIndicator size="small" color={theme.accent} style={{ marginVertical: 8 }} />
            ) : expandedTxns.length > 0 ? (
              expandedTxns.slice(0, 5).map((txn) => (
                <View key={txn.id} style={s.txnRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.txnType}>{txn.transaction_type}</Text>
                    <Text style={s.txnDate}>
                      {new Date(txn.created_at).toLocaleDateString()}{' '}
                      {txn.user_name && `by ${txn.user_name}`}
                    </Text>
                  </View>
                  <Text
                    style={[
                      s.txnQty,
                      { color: txn.quantity_change >= 0 ? theme.success : theme.error },
                    ]}
                  >
                    {txn.quantity_change >= 0 ? '+' : ''}
                    {txn.quantity_change}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={s.noTxn}>No recent transactions</Text>
            )}

            <Pressable
              style={s.viewAllBtn}
              onPress={() => router.push('/(staff)/stock-transactions')}
            >
              <Text style={s.viewAllBtnText}>View All Transactions</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  const alertCount = lowStockItems.length + expiringItems.length;

  return (
    <SafeAreaView style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.title}>Inventory</Text>
        <Pressable
          style={s.txnLink}
          onPress={() => router.push('/(staff)/stock-transactions')}
        >
          <Text style={s.txnLinkText}>History</Text>
        </Pressable>
      </View>

      {/* Alerts */}
      {alertCount > 0 && (
        <Pressable
          style={s.alertBanner}
          onPress={() => setShowAlerts(!showAlerts)}
        >
          <Text style={s.alertBannerText}>
            ⚠ {alertCount} alert{alertCount > 1 ? 's' : ''}: {lowStockItems.length} low stock, {expiringItems.length} expiring
          </Text>
          <Text style={{ color: theme.warning }}>{showAlerts ? '▴' : '▾'}</Text>
        </Pressable>
      )}

      {showAlerts && lowStockItems.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.alertScroll}>
          {lowStockItems.map((item) => (
            <Pressable
              key={item.id}
              style={s.alertCard}
              onPress={() => openRestock(item)}
            >
              <View style={[s.statusDot, { backgroundColor: getStockStatusColor(item, theme), marginRight: 6 }]} />
              <View>
                <Text style={s.alertCardName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.alertCardQty}>
                  {item.quantity} / {item.min_threshold} {item.unit}
                </Text>
              </View>
            </Pressable>
          ))}
          {expiringItems.map((item) => (
            <View key={`exp-${item.id}`} style={[s.alertCard, { borderColor: theme.warning }]}>
              <Text style={{ color: theme.warning, marginRight: 4 }}>⏰</Text>
              <View>
                <Text style={s.alertCardName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.alertCardQty}>
                  Expires: {item.expiry_date ? new Date(item.expiry_date).toLocaleDateString() : 'soon'}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      {/* Search */}
      <TextInput
        style={s.searchInput}
        placeholder="Search stock items..."
        placeholderTextColor={theme.textSecondary}
        value={search}
        onChangeText={setSearch}
      />

      {/* Filter pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.pillScroll}
        contentContainerStyle={s.pillContainer}
      >
        {(['all', 'low', 'out'] as FilterStatus[]).map((status) => (
          <Pressable
            key={status}
            style={[s.pill, filterStatus === status && s.pillActive]}
            onPress={() => setFilterStatus(status)}
          >
            <Text style={[s.pillText, filterStatus === status && s.pillTextActive]}>
              {status === 'all' ? 'All' : status === 'low' ? 'Low Stock' : 'Out of Stock'}
            </Text>
          </Pressable>
        ))}
        {categories.map((cat) => (
          <Pressable
            key={cat}
            style={[s.pill, filterCategory === cat && s.pillActive]}
            onPress={() => setFilterCategory(filterCategory === cat ? 'all' : cat)}
          >
            <Text style={[s.pillText, filterCategory === cat && s.pillTextActive]}>
              {cat}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* List */}
      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderStockItem}
        contentContainerStyle={s.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
        ListEmptyComponent={
          <View style={s.center}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>📦</Text>
            <Text style={s.emptyText}>No stock items found</Text>
            <Text style={[s.emptyText, { fontSize: 13 }]}>
              {search || filterStatus !== 'all' ? 'Try adjusting your filters' : 'Add your first stock item'}
            </Text>
          </View>
        }
      />

      {/* FAB */}
      <Pressable style={s.fab} onPress={() => openAddModal()}>
        <Text style={s.fabText}>+</Text>
      </Pressable>

      {/* ---- Restock Modal ---- */}
      <Modal visible={showRestockModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalOverlay}>
            <View style={s.modalContent}>
              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>
                  Restock: {restockItem?.name}
                </Text>
                <Pressable onPress={() => setShowRestockModal(false)}>
                  <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={s.modalBody} keyboardShouldPersistTaps="handled">
                <Text style={s.currentQty}>
                  Current: {restockItem?.quantity} {restockItem?.unit}
                </Text>

                <Text style={s.label}>Quantity to Add *</Text>
                <TextInput
                  style={s.input}
                  value={restockForm.quantity}
                  onChangeText={(v) => setRestockForm((p) => ({ ...p, quantity: v }))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={theme.textSecondary}
                  autoFocus
                />

                <Text style={s.label}>Cost per Unit ($)</Text>
                <TextInput
                  style={s.input}
                  value={restockForm.cost_per_unit}
                  onChangeText={(v) => setRestockForm((p) => ({ ...p, cost_per_unit: v }))}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={theme.textSecondary}
                />

                <Text style={s.label}>Supplier</Text>
                <TextInput
                  style={s.input}
                  value={restockForm.supplier}
                  onChangeText={(v) => setRestockForm((p) => ({ ...p, supplier: v }))}
                  placeholder="Supplier name"
                  placeholderTextColor={theme.textSecondary}
                />

                <View style={s.formRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>Batch #</Text>
                    <TextInput
                      style={s.input}
                      value={restockForm.batch_number}
                      onChangeText={(v) => setRestockForm((p) => ({ ...p, batch_number: v }))}
                      placeholder="Batch"
                      placeholderTextColor={theme.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={s.label}>Lot #</Text>
                    <TextInput
                      style={s.input}
                      value={restockForm.lot_number}
                      onChangeText={(v) => setRestockForm((p) => ({ ...p, lot_number: v }))}
                      placeholder="Lot"
                      placeholderTextColor={theme.textSecondary}
                    />
                  </View>
                </View>

                <Text style={s.label}>Expiry Date</Text>
                <TextInput
                  style={s.input}
                  value={restockForm.expiry_date}
                  onChangeText={(v) => setRestockForm((p) => ({ ...p, expiry_date: v }))}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.textSecondary}
                />

                <Text style={s.label}>Notes</Text>
                <TextInput
                  style={[s.input, { height: 60, textAlignVertical: 'top' }]}
                  value={restockForm.notes}
                  onChangeText={(v) => setRestockForm((p) => ({ ...p, notes: v }))}
                  placeholder="Optional notes"
                  placeholderTextColor={theme.textSecondary}
                  multiline
                />

                <Pressable
                  style={[s.saveBtn, restockSaving && { opacity: 0.6 }]}
                  onPress={submitRestock}
                  disabled={restockSaving}
                >
                  {restockSaving ? (
                    <ActivityIndicator color={theme.text} />
                  ) : (
                    <Text style={s.saveBtnText}>Confirm Restock</Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ---- Adjust Modal ---- */}
      <Modal visible={showAdjustModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalOverlay}>
            <View style={s.modalContent}>
              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>
                  Adjust: {adjustItem?.name}
                </Text>
                <Pressable onPress={() => setShowAdjustModal(false)}>
                  <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={s.modalBody} keyboardShouldPersistTaps="handled">
                <Text style={s.currentQty}>
                  Current: {adjustItem?.quantity} {adjustItem?.unit}
                </Text>

                <Text style={s.label}>New Quantity *</Text>
                <TextInput
                  style={s.input}
                  value={adjustForm.quantity}
                  onChangeText={(v) => setAdjustForm((p) => ({ ...p, quantity: v }))}
                  keyboardType="decimal-pad"
                  placeholderTextColor={theme.textSecondary}
                  autoFocus
                />

                <Text style={s.label}>Reason *</Text>
                <View style={s.chipContainer}>
                  {REASON_CODES.map((code) => (
                    <Pressable
                      key={code}
                      style={[s.chip, adjustForm.reason_code === code && s.chipActive]}
                      onPress={() => setAdjustForm((p) => ({ ...p, reason_code: code }))}
                    >
                      <Text style={[s.chipText, adjustForm.reason_code === code && s.chipTextActive]}>
                        {code.replace(/_/g, ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={s.label}>Notes</Text>
                <TextInput
                  style={[s.input, { height: 60, textAlignVertical: 'top' }]}
                  value={adjustForm.notes}
                  onChangeText={(v) => setAdjustForm((p) => ({ ...p, notes: v }))}
                  placeholder="Optional notes"
                  placeholderTextColor={theme.textSecondary}
                  multiline
                />

                <Pressable
                  style={[s.saveBtn, adjustSaving && { opacity: 0.6 }]}
                  onPress={submitAdjust}
                  disabled={adjustSaving}
                >
                  {adjustSaving ? (
                    <ActivityIndicator color={theme.text} />
                  ) : (
                    <Text style={s.saveBtnText}>Confirm Adjustment</Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ---- Add/Edit Item Modal ---- */}
      <Modal visible={showAddModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalOverlay}>
            <View style={s.modalContent}>
              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>
                  {editingItem ? 'Edit Stock Item' : 'New Stock Item'}
                </Text>
                <Pressable onPress={() => setShowAddModal(false)}>
                  <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={s.modalBody} keyboardShouldPersistTaps="handled">
                <Text style={s.label}>Name *</Text>
                <TextInput
                  style={s.input}
                  value={addForm.name}
                  onChangeText={(v) => setAddForm((p) => ({ ...p, name: v }))}
                  placeholder="Stock item name"
                  placeholderTextColor={theme.textSecondary}
                  autoFocus
                />

                <Text style={s.label}>Unit</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={[s.chipContainer, { flexWrap: 'nowrap' }]}>
                    {UNITS.map((u) => (
                      <Pressable
                        key={u}
                        style={[s.chip, addForm.unit === u && s.chipActive]}
                        onPress={() => setAddForm((p) => ({ ...p, unit: u }))}
                      >
                        <Text style={[s.chipText, addForm.unit === u && s.chipTextActive]}>{u}</Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>

                <View style={s.formRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>Quantity</Text>
                    <TextInput
                      style={s.input}
                      value={addForm.quantity}
                      onChangeText={(v) => setAddForm((p) => ({ ...p, quantity: v }))}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={theme.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={s.label}>Min Threshold</Text>
                    <TextInput
                      style={s.input}
                      value={addForm.min_threshold}
                      onChangeText={(v) => setAddForm((p) => ({ ...p, min_threshold: v }))}
                      keyboardType="decimal-pad"
                      placeholder="10"
                      placeholderTextColor={theme.textSecondary}
                    />
                  </View>
                </View>

                <Text style={s.label}>Cost per Unit ($)</Text>
                <TextInput
                  style={s.input}
                  value={addForm.cost_per_unit}
                  onChangeText={(v) => setAddForm((p) => ({ ...p, cost_per_unit: v }))}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={theme.textSecondary}
                />

                <Text style={s.label}>Supplier</Text>
                <TextInput
                  style={s.input}
                  value={addForm.supplier}
                  onChangeText={(v) => setAddForm((p) => ({ ...p, supplier: v }))}
                  placeholder="Supplier name"
                  placeholderTextColor={theme.textSecondary}
                />

                <Text style={s.label}>Category</Text>
                <TextInput
                  style={s.input}
                  value={addForm.category}
                  onChangeText={(v) => setAddForm((p) => ({ ...p, category: v }))}
                  placeholder="e.g., Produce, Dairy"
                  placeholderTextColor={theme.textSecondary}
                />

                <Pressable
                  style={[s.saveBtn, addSaving && { opacity: 0.6 }]}
                  onPress={submitAdd}
                  disabled={addSaving}
                >
                  {addSaving ? (
                    <ActivityIndicator color={theme.text} />
                  ) : (
                    <Text style={s.saveBtnText}>
                      {editingItem ? 'Update Item' : 'Create Item'}
                    </Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: { color: theme.text, fontSize: 24, fontWeight: 'bold' },
  txnLink: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  txnLinkText: { color: theme.accent, fontSize: 13, fontWeight: '600' },

  // Alerts
  alertBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: theme.warning + '15',
    borderWidth: 1,
    borderColor: theme.warning + '44',
  },
  alertBannerText: { color: theme.warning, fontSize: 13, fontWeight: '600', flex: 1 },
  alertScroll: { maxHeight: 68, marginBottom: 8 },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.error + '44',
    marginLeft: 16,
    minWidth: 160,
  },
  alertCardName: { color: theme.text, fontSize: 13, fontWeight: '600', maxWidth: 120 },
  alertCardQty: { color: theme.textSecondary, fontSize: 11, marginTop: 2 },

  // Search
  searchInput: {
    backgroundColor: theme.surface,
    marginHorizontal: 16,
    borderRadius: 10,
    padding: 12,
    color: theme.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 8,
  },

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

  // List
  listContent: { padding: 16, paddingBottom: 100 },

  // Item card
  itemCard: {
    backgroundColor: theme.surface,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: 'hidden',
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  itemName: { color: theme.text, fontSize: 15, fontWeight: '600' },
  itemMeta: { flexDirection: 'row', gap: 10, marginTop: 3 },
  itemMetaText: { color: theme.textSecondary, fontSize: 12 },
  itemRight: { alignItems: 'flex-end', gap: 4 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },

  // Actions
  actionRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 6,
  },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionBtnText: { fontSize: 12, fontWeight: '600' },

  // Expanded
  expandedSection: {
    borderTopWidth: 1,
    borderTopColor: theme.border,
    padding: 14,
  },
  expandedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  expandedLabel: { color: theme.textSecondary, fontSize: 13 },
  expandedValue: { color: theme.text, fontSize: 13, fontWeight: '600' },
  txnHeader: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 6,
  },
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.border + '66',
  },
  txnType: { color: theme.text, fontSize: 13, textTransform: 'capitalize' },
  txnDate: { color: theme.textSecondary, fontSize: 11, marginTop: 1 },
  txnQty: { fontSize: 14, fontWeight: '700' },
  noTxn: { color: theme.textSecondary, fontSize: 13, paddingVertical: 8 },
  viewAllBtn: {
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.accent,
  },
  viewAllBtnText: { color: theme.accent, fontSize: 13, fontWeight: '600' },

  // FAB
  fab: {
    position: 'absolute',
    bottom: 28,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.accent,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: theme.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  fabText: { color: theme.text, fontSize: 28, fontWeight: '400', marginTop: -2 },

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
    maxHeight: '80%',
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
  modalTitle: { color: theme.text, fontSize: 17, fontWeight: '700', flex: 1, marginRight: 8 },
  modalBody: { padding: 16 },
  currentQty: {
    color: theme.accent,
    fontSize: 15,
    fontWeight: '600',
    backgroundColor: theme.accent + '15',
    padding: 10,
    borderRadius: 8,
    textAlign: 'center',
    marginBottom: 4,
  },

  // Form elements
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
  formRow: { flexDirection: 'row' },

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
  chipText: { color: theme.textSecondary, fontSize: 12, fontWeight: '500', textTransform: 'capitalize' },
  chipTextActive: { color: theme.accent },

  saveBtn: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  saveBtnText: { color: theme.text, fontSize: 16, fontWeight: '700' },

  retryBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyText: { color: theme.textSecondary, fontSize: 15, textAlign: 'center' },
});
