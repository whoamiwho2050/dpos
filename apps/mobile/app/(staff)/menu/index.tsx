import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  SectionList,
  Pressable,
  StyleSheet,
  SafeAreaView,
  TextInput,
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Animated,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Swipeable } from 'react-native-gesture-handler';
import { useApi } from '@/hooks/useApi';
import { useSocketEvent } from '@/hooks/useSocket';
import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface MenuItem {
  id: number;
  name: string;
  description?: string;
  price: number;
  category: string;
  category_id?: number;
  category_name?: string;
  image_url?: string;
  is_available: boolean | number;
  is_86d: boolean | number;
  preparation_time?: number;
  tags?: { id: number; name: string; color: string; icon: string }[];
  is_featured?: boolean | number;
  course_type?: string;
}

interface Category {
  id: number;
  name: string;
}

type SectionData = { title: string; data: MenuItem[] };

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function MenuManagementScreen() {
  const api = useApi();
  const router = useRouter();
  const theme = useTheme();
  const s = createStyles(theme);

  const [items, setItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [show86d, setShow86d] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  // ---- Data loading ----
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [menuRes, catRes] = await Promise.all([
        api.get('/menu-items'),
        api.get('/menu-categories').catch(() => ({ data: { categories: [] } })),
      ]);
      setItems(menuRes.data ?? []);
      const cats = catRes.data?.categories ?? catRes.data ?? [];
      setCategories(Array.isArray(cats) ? cats : []);
    } catch (e: any) {
      setError(e.response?.data?.error || e.message || 'Failed to load menu');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Socket listeners
  useSocketEvent(
    'menu-items:updated',
    useCallback(() => fetchData(), [fetchData]),
  );

  // ---- Pull to refresh ----
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  // ---- Filtering ----
  const filtered = items.filter((item) => {
    if (show86d && !item.is_86d) return false;
    if (
      activeCategory !== 'all' &&
      String(item.category_id) !== activeCategory &&
      item.category !== activeCategory
    )
      return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.category_name?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Group by category for SectionList
  const sections: SectionData[] = Object.values(
    filtered.reduce<Record<string, SectionData>>((acc, item) => {
      const cat = item.category_name || item.category || 'Uncategorized';
      if (!acc[cat]) acc[cat] = { title: cat, data: [] };
      acc[cat].data.push(item);
      return acc;
    }, {}),
  );

  // ---- Actions ----
  const toggleAvailability = async (item: MenuItem) => {
    const newVal = item.is_available ? false : true;
    try {
      await api.patch(`/menu-items/${item.id}`, { is_available: newVal });
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, is_available: newVal } : i)),
      );
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to update');
    }
  };

  const mark86d = async (item: MenuItem) => {
    const newVal = !item.is_86d;
    try {
      await api.patch(`/menu-items/${item.id}`, { is_86d: newVal });
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, is_86d: newVal } : i)),
      );
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to update');
    }
  };

  const deleteItem = async (id: number) => {
    Alert.alert('Delete Item', 'Are you sure you want to delete this menu item?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/menu-items/${id}`);
            setItems((prev) => prev.filter((i) => i.id !== id));
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // ---- Bulk ----
  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const bulkDelete = () => {
    if (selectedIds.size === 0) return;
    Alert.alert(
      'Delete Selected',
      `Delete ${selectedIds.size} item(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await Promise.all(
                Array.from(selectedIds).map((id) => api.delete(`/menu-items/${id}`)),
              );
              setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
              setSelectedIds(new Set());
              setBulkMode(false);
            } catch {
              Alert.alert('Error', 'Some items could not be deleted');
            }
          },
        },
      ],
    );
  };

  const exitBulk = () => {
    setBulkMode(false);
    setSelectedIds(new Set());
  };

  // ---- Swipe actions ----
  const renderRightActions = (item: MenuItem) => (
    <View style={s.swipeActions}>
      <Pressable
        style={[s.swipeBtn, { backgroundColor: theme.warning }]}
        onPress={() => mark86d(item)}
      >
        <Text style={s.swipeBtnText}>{item.is_86d ? 'Un-86' : "86'd"}</Text>
      </Pressable>
      <Pressable
        style={[s.swipeBtn, { backgroundColor: theme.error }]}
        onPress={() => deleteItem(item.id)}
      >
        <Text style={s.swipeBtnText}>Delete</Text>
      </Pressable>
    </View>
  );

  // ---- Render item ----
  const renderItem = ({ item }: { item: MenuItem }) => {
    const isAvail = !!item.is_available && !item.is_86d;
    const selected = selectedIds.has(item.id);

    const row = (
      <Pressable
        style={[
          s.itemCard,
          selected && { borderColor: theme.accent, borderWidth: 2 },
        ]}
        onPress={() => {
          if (bulkMode) {
            toggleSelect(item.id);
          } else {
            router.push(`/(staff)/menu/${item.id}`);
          }
        }}
        onLongPress={() => {
          if (!bulkMode) {
            setBulkMode(true);
            toggleSelect(item.id);
          }
        }}
      >
        {/* Thumbnail */}
        {item.image_url ? (
          <Image source={{ uri: item.image_url }} style={s.thumb} />
        ) : (
          <View style={[s.thumb, s.thumbPlaceholder]}>
            <Text style={{ color: theme.textSecondary, fontSize: 20 }}>🍽</Text>
          </View>
        )}

        {/* Info */}
        <View style={s.itemInfo}>
          <Text style={s.itemName} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={s.metaRow}>
            <Text style={s.itemCategory}>
              {item.category_name || item.category || 'Uncategorized'}
            </Text>
            {item.preparation_time ? (
              <Text style={s.prepTime}>{item.preparation_time}m</Text>
            ) : null}
          </View>
          {item.tags && item.tags.length > 0 && (
            <View style={s.tagRow}>
              {item.tags.slice(0, 3).map((t) => (
                <View key={t.id} style={[s.tag, { backgroundColor: (t.color || theme.accent) + '22' }]}>
                  <Text style={[s.tagText, { color: t.color || theme.accent }]}>
                    {t.icon} {t.name}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Right side */}
        <View style={s.rightCol}>
          <Text style={s.price}>${parseFloat(String(item.price)).toFixed(2)}</Text>
          {item.is_86d ? (
            <View style={[s.badge, { backgroundColor: theme.error + '22' }]}>
              <Text style={[s.badgeText, { color: theme.error }]}>86'd</Text>
            </View>
          ) : (
            <Switch
              value={!!item.is_available}
              onValueChange={() => toggleAvailability(item)}
              trackColor={{ false: theme.border, true: theme.success + '66' }}
              thumbColor={item.is_available ? theme.success : theme.textMuted}
              style={{ transform: [{ scaleX: 0.75 }, { scaleY: 0.75 }] }}
            />
          )}
        </View>

        {/* Bulk checkbox */}
        {bulkMode && (
          <View style={[s.checkbox, selected && s.checkboxActive]}>
            {selected && <Text style={{ color: theme.text, fontSize: 12 }}>✓</Text>}
          </View>
        )}
      </Pressable>
    );

    if (bulkMode) return row;

    return (
      <Swipeable renderRightActions={() => renderRightActions(item)} overshootRight={false}>
        {row}
      </Swipeable>
    );
  };

  // ---- Loading / Error ----
  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[s.emptyText, { marginTop: 12 }]}>Loading menu...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <Text style={{ color: theme.error, fontSize: 16, marginBottom: 12 }}>
            {error}
          </Text>
          <Pressable style={s.retryBtn} onPress={fetchData}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.title}>Menu</Text>
        {bulkMode ? (
          <View style={s.bulkHeader}>
            <Text style={s.bulkCount}>{selectedIds.size} selected</Text>
            <Pressable style={[s.bulkBtn, { backgroundColor: theme.error }]} onPress={bulkDelete}>
              <Text style={s.bulkBtnText}>Delete</Text>
            </Pressable>
            <Pressable style={[s.bulkBtn, { backgroundColor: theme.border }]} onPress={exitBulk}>
              <Text style={s.bulkBtnText}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={[s.bulkBtn, { backgroundColor: theme.border }]}
            onPress={() => setShow86d(!show86d)}
          >
            <Text style={[s.bulkBtnText, show86d && { color: theme.error }]}>
              {show86d ? "Show All" : "86'd"}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Search */}
      <TextInput
        style={s.searchInput}
        placeholder="Search menu items..."
        placeholderTextColor={theme.textSecondary}
        value={search}
        onChangeText={setSearch}
      />

      {/* Category pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.pillScroll}
        contentContainerStyle={s.pillContainer}
      >
        <Pressable
          style={[s.pill, activeCategory === 'all' && s.pillActive]}
          onPress={() => setActiveCategory('all')}
        >
          <Text style={[s.pillText, activeCategory === 'all' && s.pillTextActive]}>
            All
          </Text>
        </Pressable>
        {categories.map((cat) => (
          <Pressable
            key={cat.id}
            style={[s.pill, activeCategory === String(cat.id) && s.pillActive]}
            onPress={() => setActiveCategory(String(cat.id))}
          >
            <Text
              style={[
                s.pillText,
                activeCategory === String(cat.id) && s.pillTextActive,
              ]}
            >
              {cat.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* List */}
      <SectionList
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => (
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>{section.title}</Text>
            <Text style={s.sectionCount}>{section.data.length}</Text>
          </View>
        )}
        contentContainerStyle={s.listContent}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
        ListEmptyComponent={
          <View style={s.center}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🍽</Text>
            <Text style={s.emptyText}>No menu items found</Text>
            <Text style={[s.emptyText, { fontSize: 13 }]}>
              {search || activeCategory !== 'all' ? 'Try adjusting your filters' : 'Add your first menu item'}
            </Text>
          </View>
        }
      />

      {/* FAB */}
      {!bulkMode && (
        <Pressable
          style={s.fab}
          onPress={() => router.push('/(staff)/menu/new')}
        >
          <Text style={s.fabText}>+</Text>
        </Pressable>
      )}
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

  // Bulk mode
  bulkHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bulkCount: { color: theme.text, fontSize: 14, fontWeight: '600', marginRight: 4 },
  bulkBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  bulkBtnText: { color: theme.text, fontSize: 13, fontWeight: '600' },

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

  // Section headers
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  sectionTitle: { color: theme.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  sectionCount: { color: theme.textSecondary, fontSize: 12, backgroundColor: theme.surface, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },

  // Item card
  listContent: { paddingBottom: 100 },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
  },
  thumb: { width: 52, height: 52, borderRadius: 10, marginRight: 12 },
  thumbPlaceholder: {
    backgroundColor: theme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemInfo: { flex: 1 },
  itemName: { color: theme.text, fontSize: 15, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 8 },
  itemCategory: { color: theme.textSecondary, fontSize: 12 },
  prepTime: { color: theme.textSecondary, fontSize: 11 },
  tagRow: { flexDirection: 'row', gap: 4, marginTop: 4 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontSize: 10, fontWeight: '600' },

  rightCol: { alignItems: 'flex-end', gap: 4 },
  price: { color: theme.accent, fontSize: 16, fontWeight: 'bold' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '700' },

  // Swipe
  swipeActions: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginRight: 16 },
  swipeBtn: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 72,
    height: '100%',
    borderRadius: 10,
    marginLeft: 4,
  },
  swipeBtnText: { color: theme.text, fontSize: 12, fontWeight: '700' },

  // Checkbox
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.textSecondary,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  checkboxActive: { backgroundColor: theme.accent, borderColor: theme.accent },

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

  retryBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyText: { color: theme.textSecondary, fontSize: 15, textAlign: 'center' },
});
