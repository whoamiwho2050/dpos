import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface POItem {
  id: number;
  stock_id: number;
  stock_name: string;
  unit: string;
  quantity_ordered: number;
  quantity_received?: number;
  unit_price: number;
  notes?: string;
}

interface PurchaseOrder {
  id: number;
  po_number: string;
  supplier_id: number;
  supplier_name: string;
  status: string;
  total_amount: number;
  expected_delivery?: string;
  notes?: string;
  created_at: string;
  items?: POItem[];
  item_count?: number;
  auto_generated?: number;
}

interface Supplier {
  id: number;
  name: string;
}

interface StockItem {
  id: number;
  name: string;
  unit: string;
  quantity_on_hand?: number;
  min_threshold?: number;
  par_level?: number;
  cost_per_unit?: number;
}

interface NewPOItem {
  stock_id: string;
  quantity_ordered: string;
  unit_price: string;
  notes: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft', pending_approval: 'Pending Approval', approved: 'Approved',
  sent: 'Sent', received: 'Received', cancelled: 'Cancelled',
};
const STATUS_COLORS: Record<string, { color: string; bg: string }> = {
  draft: { color: COLORS.textSecondary, bg: COLORS.textSecondary + '22' },
  pending_approval: { color: COLORS.warning, bg: COLORS.warning + '22' },
  approved: { color: COLORS.accent, bg: COLORS.accent + '22' },
  sent: { color: '#ab47bc', bg: '#ab47bc22' },
  received: { color: COLORS.success, bg: COLORS.success + '22' },
  cancelled: { color: COLORS.error, bg: COLORS.error + '22' },
};

const STATUS_PIPELINE = ['draft', 'pending_approval', 'approved', 'sent'];
const NEXT_STATUS: Record<string, string> = {
  draft: 'pending_approval', pending_approval: 'approved', approved: 'sent',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function PurchasingScreen() {
  const api = useApi();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [showNewPO, setShowNewPO] = useState(false);
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
  const [autoDrafting, setAutoDrafting] = useState(false);

  // New PO form
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poExpectedDelivery, setPoExpectedDelivery] = useState('');
  const [poItems, setPoItems] = useState<NewPOItem[]>([{ stock_id: '', quantity_ordered: '', unit_price: '', notes: '' }]);
  const [saving, setSaving] = useState(false);

  // Receive modal
  const [showReceive, setShowReceive] = useState(false);
  const [receivedQtys, setReceivedQtys] = useState<Record<number, string>>({});

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const params: any = {};
      if (statusFilter) params.status = statusFilter;
      const [ordersRes, suppliersRes, stockRes] = await Promise.all([
        api.get('/purchase-orders', { params }),
        api.get('/suppliers', { params: { active: true } }),
        api.get('/stock'),
      ]);
      setOrders(ordersRes.data || []);
      setSuppliers(suppliersRes.data || []);
      const stock = stockRes.data;
      setStockItems(Array.isArray(stock) ? stock : stock?.items || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load purchase orders');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter]);

  useEffect(() => { setLoading(true); fetchData(); }, [statusFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Stats
  // --------------------------------------------------
  const stats = useMemo(() => {
    const pending = orders.filter(o => !['received', 'cancelled'].includes(o.status)).length;
    const monthSpend = orders
      .filter(o => o.status === 'received' && new Date(o.created_at).getMonth() === new Date().getMonth())
      .reduce((sum, o) => sum + (o.total_amount || 0), 0);
    const supplierCount = new Set(orders.map(o => o.supplier_id)).size;
    return { pending, monthSpend, supplierCount };
  }, [orders]);

  // Suggested reorders
  const suggestedReorders = useMemo(() => {
    return stockItems.filter(item => {
      const threshold = item.min_threshold || item.par_level || 0;
      return threshold > 0 && (item.quantity_on_hand || 0) < threshold;
    }).map(item => ({
      ...item,
      suggestedQty: (item.par_level || item.min_threshold || 0) - (item.quantity_on_hand || 0),
    }));
  }, [stockItems]);

  // Status counts
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    STATUS_PIPELINE.forEach(s => { counts[s] = orders.filter(o => o.status === s).length; });
    return counts;
  }, [orders]);

  // --------------------------------------------------
  // Auto-draft
  // --------------------------------------------------
  const handleAutoDraft = useCallback(async () => {
    setAutoDrafting(true);
    try {
      const res = await api.post('/purchase-orders/auto-draft');
      if (res.data.created === 0) {
        Alert.alert('Info', 'No items below reorder level');
      } else {
        Alert.alert('Success', `Created ${res.data.created} draft PO(s)`);
        fetchData();
      }
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to auto-draft');
    } finally {
      setAutoDrafting(false);
    }
  }, [api, fetchData]);

  // --------------------------------------------------
  // Create PO
  // --------------------------------------------------
  const addPOItem = () => setPoItems(prev => [...prev, { stock_id: '', quantity_ordered: '', unit_price: '', notes: '' }]);
  const removePOItem = (idx: number) => setPoItems(prev => prev.filter((_, i) => i !== idx));
  const updatePOItem = (idx: number, field: string, value: string) =>
    setPoItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));

  const poTotal = useMemo(() => {
    return poItems.reduce((s, i) => s + ((parseFloat(i.quantity_ordered) || 0) * (parseFloat(i.unit_price) || 0)), 0);
  }, [poItems]);

  const handleCreatePO = useCallback(async () => {
    if (!poSupplierId) { Alert.alert('Error', 'Select a supplier'); return; }
    const validItems = poItems.filter(i => i.stock_id && i.quantity_ordered);
    if (!validItems.length) { Alert.alert('Error', 'Add at least one item with quantity'); return; }
    setSaving(true);
    try {
      await api.post('/purchase-orders', {
        supplier_id: parseInt(poSupplierId),
        notes: poNotes || null,
        expected_delivery: poExpectedDelivery || null,
        items: validItems.map(i => ({
          stock_id: parseInt(i.stock_id),
          quantity_ordered: parseFloat(i.quantity_ordered),
          unit_price: parseFloat(i.unit_price) || 0,
          notes: i.notes || null,
        })),
      });
      setShowNewPO(false);
      setPoSupplierId('');
      setPoNotes('');
      setPoExpectedDelivery('');
      setPoItems([{ stock_id: '', quantity_ordered: '', unit_price: '', notes: '' }]);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create PO');
    } finally {
      setSaving(false);
    }
  }, [api, poSupplierId, poNotes, poExpectedDelivery, poItems, fetchData]);

  // --------------------------------------------------
  // PO Detail + Status change
  // --------------------------------------------------
  const loadPODetail = useCallback(async (po: PurchaseOrder) => {
    try {
      const res = await api.get(`/purchase-orders/${po.id}`);
      setSelectedPO(res.data);
    } catch {
      setSelectedPO(po);
    }
  }, [api]);

  const handleStatusChange = useCallback(async (newStatus: string) => {
    if (!selectedPO) return;
    try {
      const res = await api.put(`/purchase-orders/${selectedPO.id}/status`, { status: newStatus });
      setSelectedPO(prev => prev ? { ...prev, status: newStatus, ...res.data } : prev);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update status');
    }
  }, [api, selectedPO, fetchData]);

  const handleCancelPO = useCallback(() => {
    if (!selectedPO) return;
    Alert.alert('Cancel PO', 'Cancel this purchase order?', [
      { text: 'No', style: 'cancel' },
      { text: 'Cancel PO', style: 'destructive', onPress: () => handleStatusChange('cancelled') },
    ]);
  }, [selectedPO, handleStatusChange]);

  // --------------------------------------------------
  // Receive
  // --------------------------------------------------
  const openReceive = useCallback(() => {
    if (!selectedPO?.items) return;
    setReceivedQtys(Object.fromEntries(selectedPO.items.map(i => [i.id, String(i.quantity_ordered)])));
    setShowReceive(true);
  }, [selectedPO]);

  const handleReceive = useCallback(async () => {
    if (!selectedPO) return;
    setSaving(true);
    try {
      const items = (selectedPO.items || []).map(i => ({
        po_item_id: i.id,
        quantity_received: parseFloat(receivedQtys[i.id]) || 0,
      }));
      await api.post(`/purchase-orders/${selectedPO.id}/receive`, { items });
      Alert.alert('Success', 'Stock updated - items received');
      setShowReceive(false);
      loadPODetail(selectedPO);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to receive PO');
    } finally {
      setSaving(false);
    }
  }, [api, selectedPO, receivedQtys, loadPODetail, fetchData]);

  // --------------------------------------------------
  // Render PO card
  // --------------------------------------------------
  const renderPO = useCallback(({ item: order }: { item: PurchaseOrder }) => {
    const statusCfg = STATUS_COLORS[order.status] || STATUS_COLORS.draft;
    return (
      <Pressable style={styles.poCard} onPress={() => loadPODetail(order)}>
        <View style={styles.poHeader}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.poNumber}>{order.po_number}</Text>
              <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
                <Text style={[styles.statusBadgeText, { color: statusCfg.color }]}>
                  {STATUS_LABELS[order.status] || order.status}
                </Text>
              </View>
              {order.auto_generated === 1 && (
                <View style={[styles.statusBadge, { backgroundColor: '#ab47bc22' }]}>
                  <Text style={[styles.statusBadgeText, { color: '#ab47bc' }]}>Auto</Text>
                </View>
              )}
            </View>
            <Text style={styles.poSupplier}>
              {order.supplier_name} -- {order.item_count || 0} items
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.poTotal}>${parseFloat(String(order.total_amount || 0)).toFixed(2)}</Text>
            <Text style={styles.poDate}>{new Date(order.created_at).toLocaleDateString()}</Text>
          </View>
        </View>
      </Pressable>
    );
  }, [loadPODetail]);

  // --------------------------------------------------
  // PO Detail View
  // --------------------------------------------------
  if (selectedPO) {
    const statusCfg = STATUS_COLORS[selectedPO.status] || STATUS_COLORS.draft;
    const nextStatus = NEXT_STATUS[selectedPO.status];

    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => setSelectedPO(null)}>
            <Text style={{ color: COLORS.accent, fontSize: 15 }}>&#8249; Back</Text>
          </Pressable>
          <Text style={styles.headerTitle}>{selectedPO.po_number}</Text>
          <View style={{ width: 50 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: 16 }}>
          {/* Status + Supplier */}
          <View style={styles.detailCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
                <Text style={[styles.statusBadgeText, { color: statusCfg.color }]}>
                  {STATUS_LABELS[selectedPO.status]}
                </Text>
              </View>
              {selectedPO.auto_generated === 1 && (
                <View style={[styles.statusBadge, { backgroundColor: '#ab47bc22' }]}>
                  <Text style={[styles.statusBadgeText, { color: '#ab47bc' }]}>Auto-generated</Text>
                </View>
              )}
            </View>
            <Text style={styles.detailLabel}>Supplier: <Text style={styles.detailValue}>{selectedPO.supplier_name}</Text></Text>
            {selectedPO.expected_delivery && (
              <Text style={styles.detailLabel}>Delivery: <Text style={styles.detailValue}>{selectedPO.expected_delivery}</Text></Text>
            )}
            <Text style={styles.detailLabel}>Total: <Text style={[styles.detailValue, { color: COLORS.accent }]}>${parseFloat(String(selectedPO.total_amount || 0)).toFixed(2)}</Text></Text>
            {selectedPO.notes && <Text style={styles.detailNotes}>Notes: {selectedPO.notes}</Text>}
          </View>

          {/* Items */}
          <Text style={styles.sectionTitle}>Items</Text>
          {(selectedPO.items || []).map(item => (
            <View key={item.id} style={styles.detailItemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailItemName}>{item.stock_name}</Text>
                <Text style={styles.detailItemMeta}>{item.unit} -- ${parseFloat(String(item.unit_price || 0)).toFixed(2)}/unit</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.detailItemQty}>Qty: {item.quantity_ordered}</Text>
                <Text style={styles.detailItemTotal}>${(item.quantity_ordered * item.unit_price).toFixed(2)}</Text>
                {selectedPO.status === 'received' && item.quantity_received != null && (
                  <Text style={{ color: COLORS.success, fontSize: 11 }}>Recv: {item.quantity_received}</Text>
                )}
              </View>
            </View>
          ))}

          {/* Actions */}
          {!['received', 'cancelled'].includes(selectedPO.status) && (
            <View style={{ gap: 8, marginTop: 16 }}>
              {nextStatus && (
                <Pressable style={[styles.primaryBtn, { backgroundColor: COLORS.accent }]} onPress={() => handleStatusChange(nextStatus)}>
                  <Text style={styles.primaryBtnText}>Move to {STATUS_LABELS[nextStatus]}</Text>
                </Pressable>
              )}
              {selectedPO.status === 'sent' && (
                <Pressable style={[styles.primaryBtn, { backgroundColor: COLORS.success }]} onPress={openReceive}>
                  <Text style={styles.primaryBtnText}>Receive Stock</Text>
                </Pressable>
              )}
              <Pressable style={[styles.primaryBtn, { backgroundColor: 'transparent', borderWidth: 1, borderColor: COLORS.error }]} onPress={handleCancelPO}>
                <Text style={[styles.primaryBtnText, { color: COLORS.error }]}>Cancel PO</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        {/* Receive Modal */}
        <Modal visible={showReceive} animationType="slide" presentationStyle="pageSheet">
          <SafeAreaView style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowReceive(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>Receive: {selectedPO.po_number}</Text>
              <Pressable onPress={handleReceive} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>{saving ? 'Processing...' : 'Confirm'}</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={styles.receiveHint}>Enter actual quantities received. Stock levels will be updated.</Text>
              {(selectedPO.items || []).map(item => (
                <View key={item.id} style={styles.receiveRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.receiveItemName}>{item.stock_name}</Text>
                    <Text style={styles.receiveItemMeta}>Ordered: {item.quantity_ordered} {item.unit}</Text>
                  </View>
                  <TextInput
                    style={styles.receiveInput}
                    value={receivedQtys[item.id] || ''}
                    onChangeText={v => setReceivedQtys(prev => ({ ...prev, [item.id]: v }))}
                    keyboardType="decimal-pad"
                  />
                  <Text style={styles.receiveUnit}>{item.unit}</Text>
                </View>
              ))}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    );
  }

  // --------------------------------------------------
  // Main List View
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Purchasing</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable style={[styles.actionSmallBtn, autoDrafting && { opacity: 0.5 }]} onPress={handleAutoDraft} disabled={autoDrafting}>
            <Text style={styles.actionSmallBtnText}>{autoDrafting ? 'Checking...' : 'Auto-draft'}</Text>
          </Pressable>
          <Pressable style={styles.addBtn} onPress={() => setShowNewPO(true)}>
            <Text style={styles.addBtnText}>+ New PO</Text>
          </Pressable>
        </View>
      </View>

      {/* Summary cards */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{stats.pending}</Text>
          <Text style={styles.summaryLabel}>Pending</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={[styles.summaryValue, { color: COLORS.success }]}>${stats.monthSpend.toFixed(0)}</Text>
          <Text style={styles.summaryLabel}>This Month</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={[styles.summaryValue, { color: COLORS.accent }]}>{stats.supplierCount}</Text>
          <Text style={styles.summaryLabel}>Suppliers</Text>
        </View>
      </View>

      {/* Suggested reorders */}
      {suggestedReorders.length > 0 && (
        <View style={styles.reorderSection}>
          <Text style={styles.reorderTitle}>Low Stock ({suggestedReorders.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {suggestedReorders.slice(0, 10).map(item => (
              <View key={item.id} style={styles.reorderChip}>
                <Text style={styles.reorderChipName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.reorderChipQty}>{item.quantity_on_hand}/{item.par_level || item.min_threshold} {item.unit}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Status pipeline */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pipelineScroll} contentContainerStyle={styles.pipelineContent}>
        <Pressable style={[styles.pipelineBtn, !statusFilter && styles.pipelineBtnActive]} onPress={() => setStatusFilter('')}>
          <Text style={[styles.pipelineBtnText, !statusFilter && styles.pipelineBtnTextActive]}>All</Text>
        </Pressable>
        {STATUS_PIPELINE.map(s => (
          <Pressable key={s} style={[styles.pipelineBtn, statusFilter === s && styles.pipelineBtnActive]} onPress={() => setStatusFilter(statusFilter === s ? '' : s)}>
            <Text style={[styles.pipelineBtnText, statusFilter === s && styles.pipelineBtnTextActive]}>
              {STATUS_LABELS[s]} ({statusCounts[s] || 0})
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Error */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchData}><Text style={styles.retryText}>Retry</Text></Pressable>
        </View>
      )}

      {/* Content */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading purchase orders...</Text>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={item => String(item.id)}
          renderItem={renderPO}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x1F6D2;</Text>
              <Text style={styles.emptyTitle}>No purchase orders</Text>
              <Text style={styles.emptySub}>Create a PO or use auto-draft for low stock items</Text>
            </View>
          }
        />
      )}

      {/* ============== NEW PO MODAL ============== */}
      <Modal visible={showNewPO} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowNewPO(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>New Purchase Order</Text>
              <Pressable onPress={handleCreatePO} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>{saving ? 'Creating...' : 'Create'}</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              {/* Supplier */}
              <Text style={styles.fieldLabel}>Supplier *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {suppliers.map(s => (
                    <Pressable key={s.id} style={[styles.chipBtn, poSupplierId === String(s.id) && styles.chipBtnActive]}
                      onPress={() => setPoSupplierId(String(s.id))}>
                      <Text style={[styles.chipBtnText, poSupplierId === String(s.id) && styles.chipBtnTextActive]}>{s.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput style={styles.input} value={poNotes} onChangeText={setPoNotes} placeholder="Optional notes" placeholderTextColor={COLORS.textSecondary} />

              {/* Items */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionHeaderText}>Order Items</Text>
                <Pressable style={styles.addSmallBtn} onPress={addPOItem}>
                  <Text style={styles.addSmallBtnText}>+ Add Item</Text>
                </Pressable>
              </View>

              {poItems.map((item, idx) => (
                <View key={idx} style={styles.poItemForm}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      {stockItems.map(s => (
                        <Pressable key={s.id} style={[styles.itemChip, item.stock_id === String(s.id) && styles.itemChipActive]}
                          onPress={() => {
                            updatePOItem(idx, 'stock_id', String(s.id));
                            if (s.cost_per_unit && !item.unit_price) updatePOItem(idx, 'unit_price', String(s.cost_per_unit));
                          }}>
                          <Text style={[styles.itemChipText, item.stock_id === String(s.id) && styles.itemChipTextActive]} numberOfLines={1}>
                            {s.name} ({s.unit})
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput style={[styles.input, { flex: 1 }]} value={item.quantity_ordered} onChangeText={v => updatePOItem(idx, 'quantity_ordered', v)} placeholder="Qty" placeholderTextColor={COLORS.textSecondary} keyboardType="decimal-pad" />
                    <TextInput style={[styles.input, { flex: 1 }]} value={item.unit_price} onChangeText={v => updatePOItem(idx, 'unit_price', v)} placeholder="$ Price" placeholderTextColor={COLORS.textSecondary} keyboardType="decimal-pad" />
                    <Pressable style={styles.removeBtn} onPress={() => removePOItem(idx)}>
                      <Text style={styles.removeBtnText}>X</Text>
                    </Pressable>
                  </View>
                </View>
              ))}

              {poTotal > 0 && (
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Order Total</Text>
                  <Text style={styles.totalValue}>${poTotal.toFixed(2)}</Text>
                </View>
              )}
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
  container: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  headerTitle: { color: COLORS.text, fontSize: 24, fontWeight: 'bold' },
  addBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  addBtnText: { color: COLORS.text, fontWeight: '700', fontSize: 13 },
  actionSmallBtn: { backgroundColor: COLORS.card, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  actionSmallBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },

  summaryRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8 },
  summaryCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 10, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  summaryValue: { color: COLORS.text, fontSize: 20, fontWeight: 'bold' },
  summaryLabel: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  reorderSection: { paddingHorizontal: 12, marginBottom: 8 },
  reorderTitle: { color: COLORS.warning, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  reorderChip: { backgroundColor: COLORS.warning + '11', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: COLORS.warning + '33', minWidth: 100 },
  reorderChipName: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  reorderChipQty: { color: COLORS.warning, fontSize: 11, marginTop: 2 },

  pipelineScroll: { maxHeight: 42, marginBottom: 8 },
  pipelineContent: { paddingHorizontal: 12, gap: 6 },
  pipelineBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  pipelineBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  pipelineBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  pipelineBtnTextActive: { color: COLORS.text },

  errorBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.error + '22', marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  errorText: { color: COLORS.error, fontSize: 13, flex: 1 },
  retryText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: COLORS.textSecondary, fontSize: 14 },
  listContent: { padding: 12, gap: 10, paddingBottom: 32 },
  emptyState: { alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: COLORS.textSecondary, fontSize: 16, fontWeight: '600' },
  emptySub: { color: '#555', fontSize: 13, marginTop: 4 },

  poCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  poHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  poNumber: { color: COLORS.text, fontSize: 16, fontWeight: 'bold' },
  poSupplier: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },
  poTotal: { color: COLORS.accent, fontSize: 16, fontWeight: 'bold' },
  poDate: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusBadgeText: { fontSize: 11, fontWeight: '600' },

  // Detail
  detailCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: COLORS.border },
  detailLabel: { color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },
  detailValue: { color: COLORS.text, fontWeight: '600' },
  detailNotes: { color: COLORS.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 6 },
  sectionTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 10 },
  detailItemRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.card, borderRadius: 8, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: COLORS.border },
  detailItemName: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  detailItemMeta: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  detailItemQty: { color: COLORS.textSecondary, fontSize: 12 },
  detailItemTotal: { color: COLORS.accent, fontSize: 14, fontWeight: 'bold' },
  primaryBtn: { borderRadius: 8, paddingVertical: 14, alignItems: 'center' },
  primaryBtnText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },

  // Modal
  modalContainer: { flex: 1, backgroundColor: COLORS.background },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 17, fontWeight: 'bold' },
  modalCancel: { color: COLORS.textSecondary, fontSize: 15 },
  modalSave: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },

  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  input: { backgroundColor: COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  chipBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  chipBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  chipBtnTextActive: { color: COLORS.text },
  itemChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, maxWidth: 160 },
  itemChipActive: { backgroundColor: COLORS.accent + '44', borderColor: COLORS.accent },
  itemChipText: { color: COLORS.textSecondary, fontSize: 11 },
  itemChipTextActive: { color: COLORS.text },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionHeaderText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  addSmallBtn: { backgroundColor: COLORS.accent + '33', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  addSmallBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },

  poItemForm: { backgroundColor: COLORS.background, borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  removeBtn: { width: 32, height: 32, borderRadius: 6, backgroundColor: COLORS.error + '22', justifyContent: 'center', alignItems: 'center' },
  removeBtnText: { color: COLORS.error, fontSize: 14, fontWeight: 'bold' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.border, marginTop: 8 },
  totalLabel: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  totalValue: { color: COLORS.accent, fontSize: 20, fontWeight: 'bold' },

  // Receive
  receiveHint: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 16 },
  receiveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.card, borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  receiveItemName: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  receiveItemMeta: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  receiveInput: { width: 80, backgroundColor: COLORS.background, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8, color: COLORS.text, fontSize: 14, textAlign: 'right', borderWidth: 1, borderColor: COLORS.border },
  receiveUnit: { color: COLORS.textSecondary, fontSize: 12, width: 36 },
});
