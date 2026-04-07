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
interface WasteEntry {
  id: number;
  item_id: number;
  item_name: string;
  item_type?: string;
  quantity: number;
  unit: string;
  reason: string;
  notes?: string;
  cost: number;
  logged_by?: string;
  created_at: string;
}

interface StockItem {
  id: number;
  name: string;
  unit: string;
  cost_per_unit?: number;
  item_type?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const REASONS = ['expired', 'spoiled', 'overproduction', 'dropped', 'damaged', 'quality', 'other'];

const REASON_COLORS: Record<string, string> = {
  expired: '#ffa726', spoiled: '#ef5350', overproduction: '#42a5f5',
  dropped: '#ab47bc', damaged: '#ff7043', quality: '#ffd54f', other: '#8888aa',
};

function getToday() { return new Date().toISOString().split('T')[0]; }
function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
function formatTime(d: string) {
  return new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function WasteLogScreen() {
  const api = useApi();
  const [entries, setEntries] = useState<WasteEntry[]>([]);
  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(getToday());
  const [view, setView] = useState<'today' | 'history'>('today');

  // Form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ item_id: '', quantity: '', reason: 'expired', notes: '' });
  const [saving, setSaving] = useState(false);
  const [itemSearch, setItemSearch] = useState('');

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [entriesRes, itemsRes] = await Promise.all([
        api.get('/waste-log', { params: { date: selectedDate } }),
        api.get('/kitchen-items', { params: { is_active: 'true' } }).catch(() =>
          api.get('/stock')
        ),
      ]);
      const entriesData = entriesRes.data;
      setEntries(Array.isArray(entriesData) ? entriesData : entriesData?.entries || []);
      const itemsData = itemsRes.data;
      setItems(Array.isArray(itemsData) ? itemsData : itemsData?.items || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load waste log');
    } finally {
      setLoading(false);
    }
  }, [api, selectedDate]);

  useEffect(() => { setLoading(true); fetchData(); }, [selectedDate]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Stats
  // --------------------------------------------------
  const stats = useMemo(() => {
    const totalCost = entries.reduce((sum, e) => sum + (e.cost || 0), 0);
    const byReason: Record<string, { count: number; cost: number }> = {};
    entries.forEach(e => {
      if (!byReason[e.reason]) byReason[e.reason] = { count: 0, cost: 0 };
      byReason[e.reason].count++;
      byReason[e.reason].cost += e.cost || 0;
    });
    const reasonBreakdown = Object.entries(byReason)
      .map(([reason, data]) => ({ reason, ...data }))
      .sort((a, b) => b.cost - a.cost);
    return { totalCost, totalEntries: entries.length, reasonBreakdown };
  }, [entries]);

  // --------------------------------------------------
  // Form
  // --------------------------------------------------
  const openForm = () => {
    setForm({ item_id: '', quantity: '', reason: 'expired', notes: '' });
    setItemSearch('');
    setShowForm(true);
  };

  const filteredItems = useMemo(() => {
    if (!itemSearch.trim()) return items.slice(0, 20);
    const q = itemSearch.toLowerCase();
    return items.filter(i => i.name.toLowerCase().includes(q)).slice(0, 20);
  }, [items, itemSearch]);

  const selectedItem = useMemo(() => {
    return items.find(i => String(i.id) === form.item_id);
  }, [items, form.item_id]);

  const estimatedCost = useMemo(() => {
    if (!selectedItem || !form.quantity) return 0;
    return (selectedItem.cost_per_unit || 0) * (parseFloat(form.quantity) || 0);
  }, [selectedItem, form.quantity]);

  const handleSave = useCallback(async () => {
    if (!form.item_id) { Alert.alert('Error', 'Select an item'); return; }
    if (!form.quantity || parseFloat(form.quantity) <= 0) { Alert.alert('Error', 'Enter a valid quantity'); return; }
    setSaving(true);
    try {
      await api.post('/waste-log', {
        item_id: parseInt(form.item_id),
        quantity: parseFloat(form.quantity),
        reason: form.reason,
        notes: form.notes || null,
      });
      setShowForm(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to log waste');
    } finally {
      setSaving(false);
    }
  }, [api, form, fetchData]);

  const deleteEntry = useCallback((entry: WasteEntry) => {
    Alert.alert('Delete Entry', `Remove this waste entry?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/waste-log/${entry.id}`);
            fetchData();
          } catch { Alert.alert('Error', 'Failed to delete entry'); }
        },
      },
    ]);
  }, [api, fetchData]);

  // Date navigation
  const navigateDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  // --------------------------------------------------
  // Render entry
  // --------------------------------------------------
  const renderEntry = useCallback(({ item: entry }: { item: WasteEntry }) => {
    const reasonColor = REASON_COLORS[entry.reason] || COLORS.textSecondary;
    return (
      <Pressable style={styles.entryCard} onLongPress={() => deleteEntry(entry)}>
        <View style={styles.entryHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.entryName}>{entry.item_name}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
              <View style={[styles.reasonBadge, { backgroundColor: reasonColor + '22' }]}>
                <Text style={[styles.reasonBadgeText, { color: reasonColor }]}>
                  {entry.reason.charAt(0).toUpperCase() + entry.reason.slice(1)}
                </Text>
              </View>
              <Text style={styles.entryQty}>{entry.quantity} {entry.unit}</Text>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.entryCost}>${(entry.cost || 0).toFixed(2)}</Text>
            <Text style={styles.entryTime}>{formatTime(entry.created_at)}</Text>
          </View>
        </View>
        {entry.notes && <Text style={styles.entryNotes}>{entry.notes}</Text>}
        {entry.logged_by && <Text style={styles.entryLogger}>by {entry.logged_by}</Text>}
      </Pressable>
    );
  }, [deleteEntry]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Waste Log</Text>
        <Pressable style={styles.addBtn} onPress={openForm}>
          <Text style={styles.addBtnText}>+ Log Waste</Text>
        </Pressable>
      </View>

      {/* Date navigator */}
      <View style={styles.dateNav}>
        <Pressable style={styles.dateNavBtn} onPress={() => navigateDate(-1)}>
          <Text style={styles.dateNavBtnText}>&#8249;</Text>
        </Pressable>
        <Pressable onPress={() => setSelectedDate(getToday())}>
          <Text style={styles.dateNavLabel}>
            {selectedDate === getToday() ? 'Today' : formatDate(selectedDate)}
          </Text>
        </Pressable>
        <Pressable style={styles.dateNavBtn} onPress={() => navigateDate(1)}>
          <Text style={styles.dateNavBtnText}>&#8250;</Text>
        </Pressable>
      </View>

      {/* Summary */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, { flex: 2 }]}>
          <Text style={[styles.summaryValue, { color: COLORS.error }]}>${stats.totalCost.toFixed(2)}</Text>
          <Text style={styles.summaryLabel}>Total Waste Cost</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{stats.totalEntries}</Text>
          <Text style={styles.summaryLabel}>Entries</Text>
        </View>
      </View>

      {/* Reason breakdown */}
      {stats.reasonBreakdown.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.breakdownScroll} contentContainerStyle={styles.breakdownContent}>
          {stats.reasonBreakdown.map(r => {
            const color = REASON_COLORS[r.reason] || COLORS.textSecondary;
            return (
              <View key={r.reason} style={[styles.breakdownChip, { borderColor: color + '44' }]}>
                <View style={[styles.breakdownDot, { backgroundColor: color }]} />
                <Text style={[styles.breakdownLabel, { color }]}>{r.reason}</Text>
                <Text style={styles.breakdownValue}>{r.count} (${r.cost.toFixed(0)})</Text>
              </View>
            );
          })}
        </ScrollView>
      )}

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
          <Text style={styles.loadingText}>Loading waste log...</Text>
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={item => String(item.id)}
          renderItem={renderEntry}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x267B;</Text>
              <Text style={styles.emptyTitle}>No waste logged</Text>
              <Text style={styles.emptySub}>Log waste entries to track food costs</Text>
            </View>
          }
        />
      )}

      {/* ============== LOG WASTE FORM ============== */}
      <Modal visible={showForm} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowForm(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>Log Waste</Text>
              <Pressable onPress={handleSave} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>{saving ? 'Logging...' : 'Log'}</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              {/* Item selection */}
              <Text style={styles.fieldLabel}>Item *</Text>
              {selectedItem ? (
                <View style={styles.selectedItemRow}>
                  <Text style={styles.selectedItemName}>{selectedItem.name}</Text>
                  <Text style={styles.selectedItemUnit}>({selectedItem.unit})</Text>
                  <Pressable onPress={() => setForm(f => ({ ...f, item_id: '' }))}>
                    <Text style={styles.clearBtn}>Change</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <TextInput style={styles.input} value={itemSearch} onChangeText={setItemSearch} placeholder="Search items..." placeholderTextColor={COLORS.textSecondary} autoFocus />
                  <View style={styles.itemPickerList}>
                    {filteredItems.map(item => (
                      <Pressable key={item.id} style={styles.itemPickerRow} onPress={() => { setForm(f => ({ ...f, item_id: String(item.id) })); setItemSearch(''); }}>
                        <Text style={styles.itemPickerName}>{item.name}</Text>
                        <Text style={styles.itemPickerUnit}>{item.unit}</Text>
                      </Pressable>
                    ))}
                    {filteredItems.length === 0 && <Text style={styles.emptyHint}>No items found</Text>}
                  </View>
                </>
              )}

              {/* Quantity */}
              <Text style={styles.fieldLabel}>Quantity *</Text>
              <TextInput style={styles.input} value={form.quantity} onChangeText={v => setForm(f => ({ ...f, quantity: v }))} keyboardType="decimal-pad" placeholder={`Amount in ${selectedItem?.unit || 'units'}`} placeholderTextColor={COLORS.textSecondary} />

              {/* Reason */}
              <Text style={styles.fieldLabel}>Reason</Text>
              <View style={styles.reasonGrid}>
                {REASONS.map(r => {
                  const color = REASON_COLORS[r] || COLORS.textSecondary;
                  const isActive = form.reason === r;
                  return (
                    <Pressable key={r} style={[styles.reasonBtn, isActive && { backgroundColor: color + '22', borderColor: color }]} onPress={() => setForm(f => ({ ...f, reason: r }))}>
                      <Text style={[styles.reasonBtnText, isActive && { color }]}>
                        {r.charAt(0).toUpperCase() + r.slice(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Notes */}
              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput style={[styles.input, { height: 70, textAlignVertical: 'top' }]} value={form.notes} onChangeText={v => setForm(f => ({ ...f, notes: v }))} multiline placeholder="Optional notes" placeholderTextColor={COLORS.textSecondary} />

              {/* Cost estimate */}
              {estimatedCost > 0 && (
                <View style={styles.costEstimate}>
                  <Text style={styles.costEstimateLabel}>Estimated waste cost:</Text>
                  <Text style={styles.costEstimateValue}>${estimatedCost.toFixed(2)}</Text>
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
  addBtn: { backgroundColor: COLORS.error, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  addBtnText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },

  dateNav: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, paddingVertical: 8 },
  dateNavBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  dateNavBtnText: { color: COLORS.text, fontSize: 20, fontWeight: 'bold' },
  dateNavLabel: { color: COLORS.text, fontSize: 16, fontWeight: '600' },

  summaryRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8 },
  summaryCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 10, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  summaryValue: { color: COLORS.text, fontSize: 20, fontWeight: 'bold' },
  summaryLabel: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  breakdownScroll: { maxHeight: 36, marginBottom: 8 },
  breakdownContent: { paddingHorizontal: 12, gap: 6 },
  breakdownChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  breakdownDot: { width: 8, height: 8, borderRadius: 4 },
  breakdownLabel: { fontSize: 11, fontWeight: '600' },
  breakdownValue: { color: COLORS.textSecondary, fontSize: 11 },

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
  emptyHint: { color: COLORS.textSecondary, fontSize: 13, fontStyle: 'italic', padding: 8 },

  // Entry card
  entryCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  entryHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  entryName: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  reasonBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  reasonBadgeText: { fontSize: 11, fontWeight: '600' },
  entryQty: { color: COLORS.textSecondary, fontSize: 12, alignSelf: 'center' },
  entryCost: { color: COLORS.error, fontSize: 16, fontWeight: 'bold' },
  entryTime: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  entryNotes: { color: COLORS.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 6 },
  entryLogger: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },

  // Modal
  modalContainer: { flex: 1, backgroundColor: COLORS.background },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 17, fontWeight: 'bold' },
  modalCancel: { color: COLORS.textSecondary, fontSize: 15 },
  modalSave: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  input: { backgroundColor: COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },

  selectedItemRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.accent + '11', borderRadius: 8, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: COLORS.accent + '33' },
  selectedItemName: { color: COLORS.text, fontSize: 15, fontWeight: '600', flex: 1 },
  selectedItemUnit: { color: COLORS.textSecondary, fontSize: 12 },
  clearBtn: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },

  itemPickerList: { maxHeight: 200, backgroundColor: COLORS.card, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  itemPickerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  itemPickerName: { color: COLORS.text, fontSize: 14 },
  itemPickerUnit: { color: COLORS.textSecondary, fontSize: 12 },

  reasonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  reasonBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  reasonBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },

  costEstimate: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.error + '11', borderRadius: 8, padding: 10, marginTop: 4 },
  costEstimateLabel: { color: COLORS.textSecondary, fontSize: 12 },
  costEstimateValue: { color: COLORS.error, fontSize: 14, fontWeight: 'bold', marginLeft: 4 },
});
