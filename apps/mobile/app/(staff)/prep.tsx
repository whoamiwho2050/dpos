import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface PrepItem {
  id: number;
  prep_list_id: number;
  recipe_id?: number;
  recipe_name?: string;
  menu_item_name?: string;
  item_name?: string;
  required_quantity: number;
  prepared_quantity: number;
  unit: string;
  status: 'pending' | 'in_progress' | 'completed';
  station_name?: string;
  category?: string;
  notes?: string;
}

interface PrepList {
  id: number;
  date: string;
  shift?: string;
  status: 'draft' | 'active' | 'completed';
  created_at: string;
  items?: PrepItem[];
  completion_pct?: number;
  total_items?: number;
  completed_items?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const STATUS_COLORS: Record<string, { color: string; bg: string }> = {
  pending: { color: COLORS.warning, bg: COLORS.warning + '22' },
  in_progress: { color: COLORS.accent, bg: COLORS.accent + '22' },
  completed: { color: COLORS.success, bg: COLORS.success + '22' },
  draft: { color: COLORS.textSecondary, bg: COLORS.textSecondary + '22' },
  active: { color: COLORS.accent, bg: COLORS.accent + '22' },
};

function formatDate(d: string) {
  const date = new Date(d);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function getToday() {
  return new Date().toISOString().split('T')[0];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function PrepScreen() {
  const api = useApi();
  const [prepLists, setPrepLists] = useState<PrepList[]>([]);
  const [activePrepList, setActivePrepList] = useState<PrepList | null>(null);
  const [items, setItems] = useState<PrepItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(getToday());
  const [groupBy, setGroupBy] = useState<'none' | 'station' | 'category'>('station');
  const [generating, setGenerating] = useState(false);
  const [view, setView] = useState<'today' | 'history'>('today');

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/prep-lists', { params: { date: selectedDate } });
      const lists: PrepList[] = Array.isArray(res.data) ? res.data : res.data?.prep_lists || [];
      setPrepLists(lists);

      // Find active list for selected date
      const active = lists.find(l => l.status === 'active') || lists[0] || null;
      setActivePrepList(active);

      if (active?.id) {
        try {
          const detailRes = await api.get(`/prep-lists/${active.id}`);
          const listData = detailRes.data;
          setItems(listData.items || []);
          setActivePrepList(listData);
        } catch {
          setItems(active.items || []);
        }
      } else {
        setItems([]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load prep lists');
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
  // Generate prep list
  // --------------------------------------------------
  const generatePrepList = useCallback(async () => {
    setGenerating(true);
    try {
      await api.post('/prep-lists/generate', { date: selectedDate });
      Alert.alert('Success', 'Prep list generated');
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to generate prep list');
    } finally {
      setGenerating(false);
    }
  }, [api, selectedDate, fetchData]);

  // --------------------------------------------------
  // Update prepared quantity
  // --------------------------------------------------
  const updatePrepared = useCallback(async (item: PrepItem, delta: number) => {
    const newQty = Math.max(0, item.prepared_quantity + delta);
    const newStatus = newQty >= item.required_quantity ? 'completed' : newQty > 0 ? 'in_progress' : 'pending';
    try {
      await api.put(`/prep-lists/${item.prep_list_id}/items/${item.id}`, {
        prepared_quantity: newQty,
        status: newStatus,
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, prepared_quantity: newQty, status: newStatus } : i));
    } catch {
      Alert.alert('Error', 'Failed to update quantity');
    }
  }, [api]);

  const toggleItemComplete = useCallback(async (item: PrepItem) => {
    const newStatus = item.status === 'completed' ? 'pending' : 'completed';
    const newQty = newStatus === 'completed' ? item.required_quantity : 0;
    try {
      await api.put(`/prep-lists/${item.prep_list_id}/items/${item.id}`, {
        prepared_quantity: newQty,
        status: newStatus,
      });
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, prepared_quantity: newQty, status: newStatus } : i));
    } catch {
      Alert.alert('Error', 'Failed to update item');
    }
  }, [api]);

  // --------------------------------------------------
  // Mark list complete
  // --------------------------------------------------
  const markListComplete = useCallback(async () => {
    if (!activePrepList) return;
    Alert.alert('Complete Prep List', 'Mark this prep list as complete?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Complete', onPress: async () => {
          try {
            await api.put(`/prep-lists/${activePrepList.id}`, { status: 'completed' });
            fetchData();
          } catch { Alert.alert('Error', 'Failed to complete prep list'); }
        },
      },
    ]);
  }, [api, activePrepList, fetchData]);

  // --------------------------------------------------
  // Group items
  // --------------------------------------------------
  const groupedItems = useMemo(() => {
    if (groupBy === 'none') return [{ key: 'all', label: 'All Items', items: items }];
    const groups: Record<string, PrepItem[]> = {};
    items.forEach(item => {
      const key = groupBy === 'station' ? (item.station_name || 'Unassigned') : (item.category || 'Other');
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    });
    return Object.entries(groups).map(([key, items]) => ({ key, label: key, items })).sort((a, b) => a.label.localeCompare(b.label));
  }, [items, groupBy]);

  // Stats
  const stats = useMemo(() => {
    const total = items.length;
    const completed = items.filter(i => i.status === 'completed').length;
    const inProgress = items.filter(i => i.status === 'in_progress').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, inProgress, pct };
  }, [items]);

  // Date navigation
  const navigateDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  // --------------------------------------------------
  // Render prep item
  // --------------------------------------------------
  const renderPrepItem = (item: PrepItem) => {
    const statusCfg = STATUS_COLORS[item.status] || STATUS_COLORS.pending;
    const progress = item.required_quantity > 0 ? (item.prepared_quantity / item.required_quantity) * 100 : 0;
    const displayName = item.menu_item_name || item.item_name || item.recipe_name || 'Unknown Item';

    return (
      <Pressable key={item.id} style={styles.prepItem} onPress={() => toggleItemComplete(item)}>
        {/* Checkbox */}
        <Pressable style={[styles.checkbox, item.status === 'completed' && styles.checkboxDone]} onPress={() => toggleItemComplete(item)}>
          {item.status === 'completed' && <Text style={styles.checkmark}>&#10003;</Text>}
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.prepItemName, item.status === 'completed' && styles.completedText]}>
            {displayName}
          </Text>
          <View style={styles.prepItemMeta}>
            <Text style={styles.prepItemQty}>
              {item.prepared_quantity}/{item.required_quantity} {item.unit}
            </Text>
            <View style={[styles.statusDot, { backgroundColor: statusCfg.color }]} />
          </View>
          {/* Progress bar */}
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${Math.min(progress, 100)}%`, backgroundColor: statusCfg.color }]} />
          </View>
        </View>

        {/* Quick increment buttons */}
        <View style={styles.incrementRow}>
          <Pressable style={styles.incrementBtn} onPress={() => updatePrepared(item, -1)}>
            <Text style={styles.incrementBtnText}>-</Text>
          </Pressable>
          <Text style={styles.incrementValue}>{item.prepared_quantity}</Text>
          <Pressable style={[styles.incrementBtn, { backgroundColor: COLORS.accent }]} onPress={() => updatePrepared(item, 1)}>
            <Text style={styles.incrementBtnText}>+</Text>
          </Pressable>
        </View>
      </Pressable>
    );
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Prep Lists</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable style={[styles.viewBtn, view === 'today' && styles.viewBtnActive]} onPress={() => setView('today')}>
            <Text style={[styles.viewBtnText, view === 'today' && styles.viewBtnTextActive]}>Today</Text>
          </Pressable>
          <Pressable style={[styles.viewBtn, view === 'history' && styles.viewBtnActive]} onPress={() => setView('history')}>
            <Text style={[styles.viewBtnText, view === 'history' && styles.viewBtnTextActive]}>History</Text>
          </Pressable>
        </View>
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

      {/* Stats summary */}
      {activePrepList && items.length > 0 && (
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{stats.pct}%</Text>
            <Text style={styles.statLabel}>Done</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: COLORS.success }]}>{stats.completed}</Text>
            <Text style={styles.statLabel}>Completed</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: COLORS.accent }]}>{stats.inProgress}</Text>
            <Text style={styles.statLabel}>In Progress</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: COLORS.warning }]}>{stats.total - stats.completed - stats.inProgress}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
        </View>
      )}

      {/* Group by toggle */}
      {items.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.groupByScroll} contentContainerStyle={styles.groupByContent}>
          {(['none', 'station', 'category'] as const).map(g => (
            <Pressable key={g} style={[styles.groupByBtn, groupBy === g && styles.groupByBtnActive]} onPress={() => setGroupBy(g)}>
              <Text style={[styles.groupByBtnText, groupBy === g && styles.groupByBtnTextActive]}>
                {g === 'none' ? 'All' : g.charAt(0).toUpperCase() + g.slice(1)}
              </Text>
            </Pressable>
          ))}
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
          <Text style={styles.loadingText}>Loading prep list...</Text>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>&#x1F4CB;</Text>
          <Text style={styles.emptyTitle}>No prep list for this date</Text>
          <Text style={styles.emptySub}>Generate a prep list from sales forecast</Text>
          <Pressable style={[styles.generateBtn, generating && { opacity: 0.5 }]} onPress={generatePrepList} disabled={generating}>
            <Text style={styles.generateBtnText}>{generating ? 'Generating...' : 'Generate Prep List'}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
        >
          {groupedItems.map(group => (
            <View key={group.key} style={{ marginBottom: 16 }}>
              {groupBy !== 'none' && (
                <View style={styles.groupHeader}>
                  <Text style={styles.groupHeaderText}>{group.label}</Text>
                  <Text style={styles.groupHeaderCount}>
                    {group.items.filter(i => i.status === 'completed').length}/{group.items.length}
                  </Text>
                </View>
              )}
              {group.items.map(item => renderPrepItem(item))}
            </View>
          ))}

          {/* Complete list button */}
          {activePrepList && activePrepList.status !== 'completed' && stats.completed === stats.total && stats.total > 0 && (
            <Pressable style={styles.completeListBtn} onPress={markListComplete}>
              <Text style={styles.completeListBtnText}>Mark Prep List Complete</Text>
            </Pressable>
          )}

          {/* Generate button */}
          <Pressable style={styles.generateBtnSmall} onPress={generatePrepList} disabled={generating}>
            <Text style={styles.generateBtnSmallText}>{generating ? 'Generating...' : 'Re-generate Prep List'}</Text>
          </Pressable>
        </ScrollView>
      )}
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

  viewBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  viewBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  viewBtnText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  viewBtnTextActive: { color: COLORS.text },

  dateNav: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, paddingVertical: 8, marginBottom: 4 },
  dateNavBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  dateNavBtnText: { color: COLORS.text, fontSize: 20, fontWeight: 'bold' },
  dateNavLabel: { color: COLORS.text, fontSize: 16, fontWeight: '600' },

  statsRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8 },
  statCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  statValue: { color: COLORS.text, fontSize: 18, fontWeight: 'bold' },
  statLabel: { color: COLORS.textSecondary, fontSize: 10, marginTop: 2 },

  groupByScroll: { maxHeight: 40, marginBottom: 8 },
  groupByContent: { paddingHorizontal: 12, gap: 6 },
  groupByBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  groupByBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  groupByBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  groupByBtnTextActive: { color: COLORS.text },

  errorBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.error + '22', marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  errorText: { color: COLORS.error, fontSize: 13, flex: 1 },
  retryText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },

  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: COLORS.textSecondary, fontSize: 14 },
  listContent: { padding: 12, paddingBottom: 32 },

  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: COLORS.textSecondary, fontSize: 16, fontWeight: '600' },
  emptySub: { color: '#555', fontSize: 13, marginTop: 4, marginBottom: 20 },

  generateBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8 },
  generateBtnText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  generateBtnSmall: { backgroundColor: COLORS.card, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 12, borderWidth: 1, borderColor: COLORS.border },
  generateBtnSmallText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },

  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: COLORS.border, marginBottom: 8 },
  groupHeaderText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  groupHeaderCount: { color: COLORS.textSecondary, fontSize: 12 },

  prepItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.card, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  checkbox: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: COLORS.border, justifyContent: 'center', alignItems: 'center' },
  checkboxDone: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  checkmark: { color: COLORS.text, fontSize: 14, fontWeight: 'bold' },
  prepItemName: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  completedText: { textDecorationLine: 'line-through', opacity: 0.5 },
  prepItemMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  prepItemQty: { color: COLORS.textSecondary, fontSize: 12 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  progressBarBg: { height: 3, backgroundColor: COLORS.border, borderRadius: 2, marginTop: 6 },
  progressBarFill: { height: 3, borderRadius: 2 },

  incrementRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  incrementBtn: { width: 32, height: 32, borderRadius: 6, backgroundColor: COLORS.border, justifyContent: 'center', alignItems: 'center' },
  incrementBtnText: { color: COLORS.text, fontSize: 16, fontWeight: 'bold' },
  incrementValue: { color: COLORS.text, fontSize: 14, fontWeight: 'bold', minWidth: 28, textAlign: 'center' },

  completeListBtn: { backgroundColor: COLORS.success, borderRadius: 8, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  completeListBtnText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
});
