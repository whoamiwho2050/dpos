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
interface BOMLine {
  id?: number;
  component_id: number;
  component_name?: string;
  component_unit?: string;
  quantity: number;
  unit?: string;
  cost_per_unit?: number;
  line_cost?: number;
}

interface KitchenItem {
  id: number;
  name: string;
  item_type: 'purchased' | 'produced' | 'phantom';
  unit: string;
  category?: string;
  quantity_on_hand: number;
  cost_per_unit: number;
  min_threshold?: number;
  par_level?: number;
  recipe_id?: number;
  recipe_name?: string;
  is_active: boolean | number;
  bom?: BOMLine[];
  bom_count?: number;
}

interface NewBOMLine {
  component_id: string;
  quantity: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  purchased: { label: 'Raw Material', color: '#42a5f5' },
  produced: { label: 'Prep Item', color: COLORS.success },
  phantom: { label: 'Assembly', color: '#ab47bc' },
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function KitchenItemsScreen() {
  const api = useApi();
  const [items, setItems] = useState<KitchenItem[]>([]);
  const [allItems, setAllItems] = useState<KitchenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [expandedItem, setExpandedItem] = useState<KitchenItem | null>(null);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<KitchenItem | null>(null);
  const [form, setForm] = useState({
    name: '', item_type: 'produced' as string, unit: 'each', category: '',
    cost_per_unit: '0', quantity_on_hand: '0', min_threshold: '', par_level: '',
  });
  const [bomLines, setBomLines] = useState<NewBOMLine[]>([]);
  const [saving, setSaving] = useState(false);

  // Batch production
  const [showBatch, setShowBatch] = useState(false);
  const [batchItem, setBatchItem] = useState<KitchenItem | null>(null);
  const [batchQty, setBatchQty] = useState('');
  const [batchProducing, setBatchProducing] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const params: any = { is_active: 'true' };
      if (typeFilter) params.item_type = typeFilter;
      if (search) params.search = search;

      const [itemsRes, allRes] = await Promise.all([
        api.get('/kitchen-items', { params }),
        api.get('/kitchen-items', { params: { is_active: 'true' } }),
      ]);
      setItems(itemsRes.data || []);
      setAllItems(allRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load kitchen items');
    } finally {
      setLoading(false);
    }
  }, [api, typeFilter, search]);

  useEffect(() => { setLoading(true); fetchData(); }, [typeFilter]);

  // Debounce search
  const [searchDraft, setSearchDraft] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchDraft), 300);
    return () => clearTimeout(t);
  }, [searchDraft]);
  useEffect(() => { if (search !== undefined) fetchData(); }, [search]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Stats
  // --------------------------------------------------
  const stats = useMemo(() => ({
    total: allItems.length,
    raw: allItems.filter(i => i.item_type === 'purchased').length,
    prep: allItems.filter(i => i.item_type === 'produced').length,
    low: allItems.filter(i => {
      const t = i.item_type === 'purchased' ? i.min_threshold : i.par_level;
      return (t || 0) > 0 && (i.quantity_on_hand || 0) <= (t || 0);
    }).length,
  }), [allItems]);

  // Reorder suggestions
  const reorderSuggestions = useMemo(() => {
    return allItems.filter(item => {
      const threshold = item.item_type === 'purchased' ? item.min_threshold : item.par_level;
      return (threshold || 0) > 0 && (item.quantity_on_hand || 0) < (threshold || 0);
    });
  }, [allItems]);

  // --------------------------------------------------
  // Expand item
  // --------------------------------------------------
  const toggleExpand = useCallback(async (id: number) => {
    if (expandedId === id) { setExpandedId(null); setExpandedItem(null); return; }
    setExpandedId(id);
    try {
      const res = await api.get(`/kitchen-items/${id}`);
      setExpandedItem(res.data);
    } catch { setExpandedItem(null); }
  }, [api, expandedId]);

  // --------------------------------------------------
  // Form
  // --------------------------------------------------
  const openForm = (item: KitchenItem | null = null) => {
    if (item) {
      setEditingItem(item);
      setForm({
        name: item.name, item_type: item.item_type, unit: item.unit, category: item.category || '',
        cost_per_unit: String(item.cost_per_unit || 0), quantity_on_hand: String(item.quantity_on_hand || 0),
        min_threshold: item.min_threshold ? String(item.min_threshold) : '',
        par_level: item.par_level ? String(item.par_level) : '',
      });
      setBomLines((item.bom || []).map(b => ({ component_id: String(b.component_id), quantity: String(b.quantity) })));
    } else {
      setEditingItem(null);
      setForm({ name: '', item_type: 'produced', unit: 'each', category: '', cost_per_unit: '0', quantity_on_hand: '0', min_threshold: '', par_level: '' });
      setBomLines([]);
    }
    setShowForm(true);
  };

  const handleSave = useCallback(async () => {
    if (!form.name.trim()) { Alert.alert('Error', 'Name is required'); return; }
    setSaving(true);
    try {
      const payload: any = {
        name: form.name, item_type: form.item_type, unit: form.unit, category: form.category || null,
        cost_per_unit: parseFloat(form.cost_per_unit) || 0,
        quantity_on_hand: parseFloat(form.quantity_on_hand) || 0,
        min_threshold: form.min_threshold ? parseFloat(form.min_threshold) : null,
        par_level: form.par_level ? parseFloat(form.par_level) : null,
      };
      if (form.item_type !== 'purchased') {
        payload.bom = bomLines
          .filter(b => b.component_id && b.quantity)
          .map(b => ({ component_id: parseInt(b.component_id), quantity: parseFloat(b.quantity) }));
      }
      if (editingItem) {
        await api.put(`/kitchen-items/${editingItem.id}`, payload);
      } else {
        await api.post('/kitchen-items', payload);
      }
      setShowForm(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save item');
    } finally {
      setSaving(false);
    }
  }, [api, form, bomLines, editingItem, fetchData]);

  // --------------------------------------------------
  // Batch production
  // --------------------------------------------------
  const openBatch = (item: KitchenItem) => {
    setBatchItem(item);
    setBatchQty('');
    setShowBatch(true);
  };

  const handleBatch = useCallback(async () => {
    if (!batchItem || !batchQty) return;
    setBatchProducing(true);
    try {
      await api.post(`/kitchen-items/${batchItem.id}/produce`, {
        quantity: parseFloat(batchQty),
      });
      Alert.alert('Success', `Produced ${batchQty} ${batchItem.unit} of ${batchItem.name}`);
      setShowBatch(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to record production');
    } finally {
      setBatchProducing(false);
    }
  }, [api, batchItem, batchQty, fetchData]);

  // BOM helpers
  const addBomLine = () => setBomLines(prev => [...prev, { component_id: '', quantity: '' }]);
  const updateBomLine = (idx: number, field: string, value: string) =>
    setBomLines(prev => prev.map((line, i) => i === idx ? { ...line, [field]: value } : line));
  const removeBomLine = (idx: number) => setBomLines(prev => prev.filter((_, i) => i !== idx));

  // --------------------------------------------------
  // Render item card
  // --------------------------------------------------
  const renderItem = useCallback(({ item }: { item: KitchenItem }) => {
    const typeCfg = TYPE_CONFIG[item.item_type] || TYPE_CONFIG.purchased;
    const isExpanded = expandedId === item.id;
    const isLow = (item.par_level || item.min_threshold || 0) > 0 && item.quantity_on_hand <= (item.par_level || item.min_threshold || 0);

    return (
      <Pressable style={styles.itemCard} onPress={() => toggleExpand(item.id)}>
        <View style={styles.itemHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.itemName}>{item.name}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
              <View style={[styles.typeBadge, { backgroundColor: typeCfg.color + '22' }]}>
                <Text style={[styles.typeBadgeText, { color: typeCfg.color }]}>{typeCfg.label}</Text>
              </View>
              {item.category && (
                <View style={[styles.typeBadge, { backgroundColor: COLORS.textSecondary + '22' }]}>
                  <Text style={[styles.typeBadgeText, { color: COLORS.textSecondary }]}>{item.category}</Text>
                </View>
              )}
              {isLow && (
                <View style={[styles.typeBadge, { backgroundColor: COLORS.warning + '22' }]}>
                  <Text style={[styles.typeBadgeText, { color: COLORS.warning }]}>Low</Text>
                </View>
              )}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.qtyText, isLow && { color: COLORS.warning }]}>{item.quantity_on_hand}</Text>
            <Text style={styles.unitText}>{item.unit}</Text>
            {item.cost_per_unit > 0 && <Text style={styles.costText}>${item.cost_per_unit.toFixed(2)}/unit</Text>}
          </View>
        </View>

        {/* Expanded */}
        {isExpanded && (
          <View style={styles.expandedSection}>
            <View style={styles.divider} />

            {/* BOM */}
            {expandedItem?.bom && expandedItem.bom.length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionLabel}>Bill of Materials</Text>
                {expandedItem.bom.map((line, idx) => (
                  <View key={idx} style={styles.bomRow}>
                    <Text style={styles.bomName}>{line.component_name || `Item #${line.component_id}`}</Text>
                    <Text style={styles.bomQty}>{line.quantity} {line.component_unit || line.unit}</Text>
                    {line.line_cost != null && <Text style={styles.bomCost}>${line.line_cost.toFixed(2)}</Text>}
                  </View>
                ))}
              </View>
            )}

            {/* Details */}
            {item.par_level != null && item.par_level > 0 && (
              <Text style={styles.detailLine}>Par Level: {item.par_level} {item.unit}</Text>
            )}
            {item.min_threshold != null && item.min_threshold > 0 && (
              <Text style={styles.detailLine}>Min Threshold: {item.min_threshold} {item.unit}</Text>
            )}
            {item.recipe_name && (
              <Text style={styles.detailLine}>Linked Recipe: {item.recipe_name}</Text>
            )}

            {/* Actions */}
            <View style={styles.actionRow}>
              {item.item_type === 'produced' && (
                <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.success }]} onPress={() => openBatch(item)}>
                  <Text style={styles.actionBtnText}>Record Production</Text>
                </Pressable>
              )}
              <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.accent }]} onPress={() => openForm(item)}>
                <Text style={styles.actionBtnText}>Edit</Text>
              </Pressable>
            </View>
          </View>
        )}
      </Pressable>
    );
  }, [expandedId, expandedItem, toggleExpand]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Kitchen Items</Text>
          <Text style={styles.headerSub}>{stats.total} items{stats.low > 0 ? ` -- ${stats.low} low stock` : ''}</Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => openForm()}>
          <Text style={styles.addBtnText}>+ New</Text>
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <TextInput style={styles.searchInput} placeholder="Search items..." placeholderTextColor={COLORS.textSecondary} value={searchDraft} onChangeText={setSearchDraft} />
      </View>

      {/* Type filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterContent}>
        <Pressable style={[styles.filterChip, !typeFilter && styles.filterChipActive]} onPress={() => setTypeFilter('')}>
          <Text style={[styles.filterChipText, !typeFilter && styles.filterChipTextActive]}>All ({stats.total})</Text>
        </Pressable>
        {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
          <Pressable key={key} style={[styles.filterChip, typeFilter === key && styles.filterChipActive]} onPress={() => setTypeFilter(typeFilter === key ? '' : key)}>
            <Text style={[styles.filterChipText, typeFilter === key && styles.filterChipTextActive]}>
              {cfg.label} ({key === 'purchased' ? stats.raw : key === 'produced' ? stats.prep : stats.total - stats.raw - stats.prep})
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Reorder suggestions */}
      {reorderSuggestions.length > 0 && !typeFilter && (
        <View style={styles.reorderSection}>
          <Text style={styles.reorderTitle}>Reorder Needed ({reorderSuggestions.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {reorderSuggestions.slice(0, 8).map(item => (
              <View key={item.id} style={styles.reorderChip}>
                <Text style={styles.reorderChipName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.reorderChipQty}>{item.quantity_on_hand}/{item.par_level || item.min_threshold} {item.unit}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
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
          <Text style={styles.loadingText}>Loading kitchen items...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x1F4E6;</Text>
              <Text style={styles.emptyTitle}>No kitchen items</Text>
              <Text style={styles.emptySub}>Add raw materials, prep items, and assemblies</Text>
            </View>
          }
        />
      )}

      {/* ============== FORM MODAL ============== */}
      <Modal visible={showForm} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowForm(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{editingItem ? 'Edit Item' : 'New Item'}</Text>
              <Pressable onPress={handleSave} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>{saving ? 'Saving...' : 'Save'}</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              {/* Item type */}
              <Text style={styles.fieldLabel}>Type</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                  <Pressable key={key} style={[styles.typeCard, form.item_type === key && { borderColor: cfg.color, backgroundColor: cfg.color + '11' }]}
                    onPress={() => setForm(f => ({ ...f, item_type: key }))}>
                    <Text style={[styles.typeCardLabel, form.item_type === key && { color: cfg.color }]}>{cfg.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput style={styles.input} value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} placeholder="Item name" placeholderTextColor={COLORS.textSecondary} />

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Unit</Text>
                  <TextInput style={styles.input} value={form.unit} onChangeText={v => setForm(f => ({ ...f, unit: v }))} placeholder="kg, L, each" placeholderTextColor={COLORS.textSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Category</Text>
                  <TextInput style={styles.input} value={form.category} onChangeText={v => setForm(f => ({ ...f, category: v }))} placeholder="e.g. Produce" placeholderTextColor={COLORS.textSecondary} />
                </View>
              </View>

              {form.item_type === 'purchased' && (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Cost per Unit ($)</Text>
                    <TextInput style={styles.input} value={form.cost_per_unit} onChangeText={v => setForm(f => ({ ...f, cost_per_unit: v }))} keyboardType="decimal-pad" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Initial Qty</Text>
                    <TextInput style={styles.input} value={form.quantity_on_hand} onChangeText={v => setForm(f => ({ ...f, quantity_on_hand: v }))} keyboardType="decimal-pad" />
                  </View>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Min Threshold</Text>
                  <TextInput style={styles.input} value={form.min_threshold} onChangeText={v => setForm(f => ({ ...f, min_threshold: v }))} keyboardType="decimal-pad" placeholder="Optional" placeholderTextColor={COLORS.textSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Par Level</Text>
                  <TextInput style={styles.input} value={form.par_level} onChangeText={v => setForm(f => ({ ...f, par_level: v }))} keyboardType="decimal-pad" placeholder="Optional" placeholderTextColor={COLORS.textSecondary} />
                </View>
              </View>

              {/* BOM (for produced/phantom) */}
              {form.item_type !== 'purchased' && (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, marginTop: 8 }}>
                    <Text style={styles.sectionLabel}>Bill of Materials</Text>
                    <Pressable style={styles.addSmallBtn} onPress={addBomLine}>
                      <Text style={styles.addSmallBtnText}>+ Add</Text>
                    </Pressable>
                  </View>
                  {bomLines.length === 0 && <Text style={styles.emptyHint}>No components added. Add raw ingredients for this item.</Text>}
                  {bomLines.map((line, idx) => (
                    <View key={idx} style={styles.bomForm}>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                        <View style={{ flexDirection: 'row', gap: 4 }}>
                          {allItems.filter(i => i.id !== editingItem?.id).map(i => (
                            <Pressable key={i.id} style={[styles.itemChip, line.component_id === String(i.id) && styles.itemChipActive]}
                              onPress={() => updateBomLine(idx, 'component_id', String(i.id))}>
                              <Text style={[styles.itemChipText, line.component_id === String(i.id) && styles.itemChipTextActive]} numberOfLines={1}>
                                {i.name} ({i.unit})
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </ScrollView>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput style={[styles.input, { flex: 1 }]} value={line.quantity} onChangeText={v => updateBomLine(idx, 'quantity', v)} placeholder="Qty" placeholderTextColor={COLORS.textSecondary} keyboardType="decimal-pad" />
                        <Pressable style={styles.removeBtn} onPress={() => removeBomLine(idx)}>
                          <Text style={styles.removeBtnText}>X</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* ============== BATCH PRODUCTION MODAL ============== */}
      <Modal visible={showBatch} animationType="slide" transparent>
        <View style={styles.batchOverlay}>
          <View style={styles.batchContent}>
            <Text style={styles.batchTitle}>Record Production</Text>
            <Text style={styles.batchSubtitle}>{batchItem?.name}</Text>

            <Text style={styles.fieldLabel}>Quantity Produced</Text>
            <TextInput style={styles.input} value={batchQty} onChangeText={setBatchQty} keyboardType="decimal-pad" placeholder={`Amount in ${batchItem?.unit || 'units'}`} placeholderTextColor={COLORS.textSecondary} autoFocus />

            {batchItem && batchQty ? (
              <View style={styles.batchEstimate}>
                <Text style={styles.batchEstimateText}>
                  Estimated cost: ${((batchItem.cost_per_unit || 0) * parseFloat(batchQty || '0')).toFixed(2)}
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Pressable style={[styles.batchBtn, { backgroundColor: COLORS.border }]} onPress={() => setShowBatch(false)}>
                <Text style={styles.batchBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.batchBtn, { backgroundColor: COLORS.success, flex: 2 }]} onPress={handleBatch} disabled={batchProducing}>
                <Text style={styles.batchBtnText}>{batchProducing ? 'Recording...' : 'Record'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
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
  headerSub: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  addBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  addBtnText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },

  searchRow: { paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { backgroundColor: COLORS.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border },

  filterScroll: { maxHeight: 40, marginBottom: 8 },
  filterContent: { paddingHorizontal: 12, gap: 6 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  filterChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  filterChipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: COLORS.text },

  reorderSection: { paddingHorizontal: 12, marginBottom: 8 },
  reorderTitle: { color: COLORS.warning, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  reorderChip: { backgroundColor: COLORS.warning + '11', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: COLORS.warning + '33', minWidth: 100 },
  reorderChipName: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  reorderChipQty: { color: COLORS.warning, fontSize: 11, marginTop: 2 },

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
  emptyHint: { color: COLORS.textSecondary, fontSize: 13, fontStyle: 'italic', marginBottom: 12 },

  // Item card
  itemCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  itemName: { color: COLORS.text, fontSize: 15, fontWeight: 'bold' },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  typeBadgeText: { fontSize: 10, fontWeight: '700' },
  qtyText: { color: COLORS.text, fontSize: 20, fontWeight: 'bold' },
  unitText: { color: COLORS.textSecondary, fontSize: 11 },
  costText: { color: COLORS.textSecondary, fontSize: 10, marginTop: 2 },

  expandedSection: { marginTop: 10 },
  divider: { height: 1, backgroundColor: COLORS.border, marginBottom: 10 },
  sectionLabel: { color: COLORS.text, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  bomRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  bomName: { color: '#ccc', fontSize: 13, flex: 1 },
  bomQty: { color: COLORS.textSecondary, fontSize: 12, marginRight: 8 },
  bomCost: { color: COLORS.warning, fontSize: 12, fontWeight: '600' },
  detailLine: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 4 },

  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionBtn: { flex: 1, borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  actionBtnText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },

  // Modal
  modalContainer: { flex: 1, backgroundColor: COLORS.background },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 17, fontWeight: 'bold' },
  modalCancel: { color: COLORS.textSecondary, fontSize: 15 },
  modalSave: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  input: { backgroundColor: COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },

  typeCard: { flex: 1, borderRadius: 8, borderWidth: 1.5, borderColor: COLORS.border, padding: 10, alignItems: 'center' },
  typeCardLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },

  addSmallBtn: { backgroundColor: COLORS.accent + '33', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  addSmallBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },
  bomForm: { backgroundColor: COLORS.background, borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  itemChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, maxWidth: 160 },
  itemChipActive: { backgroundColor: COLORS.accent + '44', borderColor: COLORS.accent },
  itemChipText: { color: COLORS.textSecondary, fontSize: 11 },
  itemChipTextActive: { color: COLORS.text },
  removeBtn: { width: 32, height: 32, borderRadius: 6, backgroundColor: COLORS.error + '22', justifyContent: 'center', alignItems: 'center' },
  removeBtnText: { color: COLORS.error, fontSize: 14, fontWeight: 'bold' },

  // Batch
  batchOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  batchContent: { backgroundColor: COLORS.card, borderRadius: 16, padding: 20 },
  batchTitle: { color: COLORS.text, fontSize: 18, fontWeight: 'bold' },
  batchSubtitle: { color: COLORS.textSecondary, fontSize: 14, marginBottom: 16 },
  batchEstimate: { backgroundColor: COLORS.accent + '11', borderRadius: 8, padding: 10 },
  batchEstimateText: { color: COLORS.accent, fontSize: 13 },
  batchBtn: { flex: 1, borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  batchBtnText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
});
