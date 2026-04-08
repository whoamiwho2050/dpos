import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  SafeAreaView,
  Image,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  Animated,
  Dimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import axios from 'axios';
import { config } from '@/lib/config';
import { useCart } from '@/contexts/CustomerCartContext';
import type { CartModifier } from '@/contexts/CustomerCartContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { Icon } from '@/components/ui/Icon';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ─── Types ───────────────────────────────────────────────────────────────────

interface MenuItem {
  id: number;
  name: string;
  description?: string;
  price: number;
  category: string;
  image_url?: string;
  allergens?: string;
  is_available?: boolean;
  dietary_tags?: string[];
  featured_badge?: string;
}

interface ModifierGroup {
  id: number;
  menu_item_id: number;
  name: string;
  min_selections: number;
  max_selections: number;
}

interface Modifier {
  id: number;
  group_id: number;
  name: string;
  price_adjustment: number;
}

interface Restaurant {
  name: string;
  logo_url?: string;
  rating?: number;
  delivery_time?: string;
  minimum_order?: number;
  currency_symbol?: string;
}

interface MenuData {
  items: MenuItem[];
  categories: string[];
  modifier_groups: ModifierGroup[];
  modifiers: Modifier[];
  restaurant?: Restaurant;
  dietary_tags?: Array<{ id: number; name: string; icon?: string }>;
}

// ─── Dietary Tag Icons ───────────────────────────────────────────────────────

const DIETARY_ICONS: Record<string, string> = {
  vegetarian: 'V',
  vegan: 'VG',
  'gluten-free': 'GF',
  'gluten free': 'GF',
  halal: 'H',
  kosher: 'K',
  'dairy-free': 'DF',
  'nut-free': 'NF',
};

// ─── Component ───────────────────────────────────────────────────────────────

export default function CustomerMenuScreen() {
  const router = useRouter();
  const { addItem, itemCount, subtotal, items: cartItems } = useCart();
  const theme = useTheme();

  // Data state
  const [menuData, setMenuData] = useState<MenuData>({
    items: [],
    categories: [],
    modifier_groups: [],
    modifiers: [],
  });
  const [restaurant, setRestaurant] = useState<Restaurant>({
    name: 'Restaurant',
    currency_symbol: '$',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // UI state
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [modifierItem, setModifierItem] = useState<MenuItem | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<Record<number, number[]>>({});
  const [specialInstructions, setSpecialInstructions] = useState('');

  const sym = restaurant.currency_symbol || '$';

  // ─── Data Loading ────────────────────────────────────────────────────────

  const fetchMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${config.apiUrl}/public/menu`, {
        timeout: config.requestTimeoutMs,
      });
      const data = res.data;
      setMenuData({
        items: data.items || data || [],
        categories: data.categories || [],
        modifier_groups: data.modifier_groups || [],
        modifiers: data.modifiers || [],
        dietary_tags: data.dietary_tags,
      });
      if (data.restaurant) {
        setRestaurant(data.restaurant);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load menu. Pull to refresh.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMenu();
  }, [fetchMenu]);

  // ─── Filtering ───────────────────────────────────────────────────────────

  const categories = useMemo(() => {
    const cats = [...new Set(menuData.items.map(i => i.category).filter(Boolean))];
    return ['All', ...cats];
  }, [menuData.items]);

  const filteredItems = useMemo(() => {
    return menuData.items.filter(item => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !(item.description || '').toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });
  }, [menuData.items, selectedCategory, search]);

  const itemsByCategory = useMemo(() => {
    if (selectedCategory !== 'All') return { [selectedCategory]: filteredItems };
    const map: Record<string, MenuItem[]> = {};
    filteredItems.forEach(item => {
      const cat = item.category || 'Other';
      if (!map[cat]) map[cat] = [];
      map[cat].push(item);
    });
    return map;
  }, [filteredItems, selectedCategory]);

  // ─── Modifier Logic ──────────────────────────────────────────────────────

  const itemModifierGroups = useCallback(
    (itemId: number) => menuData.modifier_groups.filter(mg => mg.menu_item_id === itemId),
    [menuData.modifier_groups]
  );

  const groupModifiers = useCallback(
    (groupId: number) => menuData.modifiers.filter(m => m.group_id === groupId),
    [menuData.modifiers]
  );

  const hasModifiers = useCallback(
    (itemId: number) => menuData.modifier_groups.some(mg => mg.menu_item_id === itemId),
    [menuData.modifier_groups]
  );

  const handleAddToCart = useCallback(
    (item: MenuItem) => {
      if (hasModifiers(item.id)) {
        setModifierItem(item);
        setSelectedModifiers({});
        setSpecialInstructions('');
      } else {
        addItem({
          menu_item_id: item.id,
          name: item.name,
          price: item.price,
          image_url: item.image_url,
        });
      }
    },
    [hasModifiers, addItem]
  );

  const toggleModifier = useCallback(
    (groupId: number, modifierId: number, maxSelections: number) => {
      setSelectedModifiers(prev => {
        const current = prev[groupId] || [];
        if (current.includes(modifierId)) {
          return { ...prev, [groupId]: current.filter(id => id !== modifierId) };
        }
        if (maxSelections === 1) {
          return { ...prev, [groupId]: [modifierId] };
        }
        if (current.length >= maxSelections && maxSelections > 0) {
          return prev;
        }
        return { ...prev, [groupId]: [...current, modifierId] };
      });
    },
    []
  );

  const confirmModifiers = useCallback(() => {
    if (!modifierItem) return;

    const allSelectedIds = Object.values(selectedModifiers).flat();
    const mods: CartModifier[] = allSelectedIds
      .map(id => menuData.modifiers.find(m => m.id === id))
      .filter(Boolean)
      .map(m => ({
        id: m!.id,
        name: m!.name,
        price_adjustment: m!.price_adjustment,
      }));

    addItem({
      menu_item_id: modifierItem.id,
      name: modifierItem.name,
      price: modifierItem.price,
      image_url: modifierItem.image_url,
      modifiers: mods,
      special_instructions: specialInstructions,
    });

    setModifierItem(null);
  }, [modifierItem, selectedModifiers, specialInstructions, menuData.modifiers, addItem]);

  const modifierTotal = useMemo(() => {
    if (!modifierItem) return 0;
    let total = modifierItem.price;
    Object.values(selectedModifiers)
      .flat()
      .forEach(id => {
        const mod = menuData.modifiers.find(m => m.id === id);
        if (mod) total += mod.price_adjustment;
      });
    return total;
  }, [modifierItem, selectedModifiers, menuData.modifiers]);

  // ─── Check if modifier requirements are met ──────────────────────────────

  const modifierRequirementsMet = useMemo(() => {
    if (!modifierItem) return false;
    const groups = itemModifierGroups(modifierItem.id);
    return groups.every(group => {
      const selected = selectedModifiers[group.id] || [];
      return selected.length >= group.min_selections;
    });
  }, [modifierItem, selectedModifiers, itemModifierGroups]);

  // ─── Get cart quantity for an item ────────────────────────────────────────

  const getCartQty = useCallback(
    (menuItemId: number) =>
      cartItems
        .filter(ci => ci.menu_item_id === menuItemId)
        .reduce((sum, ci) => sum + ci.quantity, 0),
    [cartItems]
  );

  // ─── Render helpers ──────────────────────────────────────────────────────

  const parseDietaryTags = (item: MenuItem): string[] => {
    if (item.dietary_tags && Array.isArray(item.dietary_tags)) return item.dietary_tags;
    return [];
  };

  const renderMenuItem = ({ item }: { item: MenuItem }) => {
    const qty = getCartQty(item.id);
    const tags = parseDietaryTags(item);
    const unavailable = item.is_available === false;

    return (
      <Pressable
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
          pressed && [styles.cardPressed, { borderColor: theme.accent }],
          unavailable && styles.cardUnavailable,
        ]}
        onPress={() => !unavailable && handleAddToCart(item)}
        disabled={unavailable}
      >
        {/* Image */}
        <View style={styles.cardImage}>
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={styles.cardImg} resizeMode="cover" />
          ) : (
            <View style={[styles.cardImgPlaceholder, { backgroundColor: theme.surface }]}>
              <Text style={[styles.cardImgLetter, { color: theme.accent }]}>{item.name.charAt(0)}</Text>
            </View>
          )}
          {unavailable && (
            <View style={styles.unavailableOverlay}>
              <Text style={[styles.unavailableText, { color: theme.text }]}>Unavailable</Text>
            </View>
          )}
          {qty > 0 && (
            <View style={[styles.qtyBadge, { backgroundColor: theme.accent }]}>
              <Text style={styles.qtyBadgeText}>{qty}</Text>
            </View>
          )}
        </View>

        {/* Content */}
        <View style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
              {item.name}
            </Text>
            {item.featured_badge && (
              <View style={[styles.featuredBadge, { backgroundColor: theme.warning }]}>
                <Text style={styles.featuredBadgeText}>{item.featured_badge}</Text>
              </View>
            )}
          </View>

          {item.description && (
            <Text style={[styles.cardDesc, { color: theme.textSecondary }]} numberOfLines={2}>
              {item.description}
            </Text>
          )}

          {/* Dietary Tags */}
          {tags.length > 0 && (
            <View style={styles.tagRow}>
              {tags.map(tag => {
                const abbr = DIETARY_ICONS[tag.toLowerCase()] || tag.charAt(0).toUpperCase();
                return (
                  <View key={tag} style={styles.dietaryTag}>
                    <Text style={[styles.dietaryTagText, { color: theme.success }]}>{abbr}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Footer */}
          <View style={styles.cardFooter}>
            <Text style={[styles.cardPrice, { color: theme.accent }]}>
              {sym}
              {Number(item.price).toFixed(2)}
            </Text>
            <Pressable
              style={[styles.addBtn, { backgroundColor: theme.accent }, unavailable && { backgroundColor: theme.border }]}
              onPress={e => {
                e.stopPropagation?.();
                if (!unavailable) handleAddToCart(item);
              }}
              disabled={unavailable}
            >
              <Text style={styles.addBtnText}>+</Text>
            </Pressable>
          </View>
        </View>
      </Pressable>
    );
  };

  // ─── Build flat list data with section headers ────────────────────────────

  type ListItem = { type: 'header'; title: string; count: number } | { type: 'item'; item: MenuItem };

  const listData = useMemo((): ListItem[] => {
    const data: ListItem[] = [];
    Object.entries(itemsByCategory).forEach(([cat, items]) => {
      data.push({ type: 'header', title: cat, count: items.length });
      items.forEach(item => data.push({ type: 'item', item }));
    });
    return data;
  }, [itemsByCategory]);

  // ─── Loading State ───────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[styles.loadingText, { color: theme.textMuted }]}>Loading menu...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Restaurant Header */}
      <View style={styles.restaurantHeader}>
        <View style={styles.restaurantInfo}>
          {restaurant.logo_url ? (
            <Image source={{ uri: restaurant.logo_url }} style={styles.restaurantLogo} />
          ) : (
            <View style={[styles.restaurantLogoPlaceholder, { backgroundColor: theme.accent }]}>
              <Text style={styles.restaurantLogoText}>{restaurant.name.charAt(0)}</Text>
            </View>
          )}
          <View style={styles.restaurantMeta}>
            <Text style={[styles.restaurantName, { color: theme.text }]}>{restaurant.name}</Text>
            <View style={styles.restaurantDetails}>
              {restaurant.rating && (
                <Text style={[styles.restaurantStat, { color: theme.textSecondary }]}>{'\u2605'} {restaurant.rating}</Text>
              )}
              {restaurant.delivery_time && (
                <Text style={[styles.restaurantStat, { color: theme.textSecondary }]}>{'\u23F1'} {restaurant.delivery_time}</Text>
              )}
              {restaurant.minimum_order && restaurant.minimum_order > 0 && (
                <Text style={[styles.restaurantStat, { color: theme.textSecondary }]}>
                  Min {sym}{restaurant.minimum_order.toFixed(0)}
                </Text>
              )}
            </View>
          </View>
        </View>
      </View>

      {/* Search Bar */}
      <View style={[styles.searchContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Icon name="Search" size={16} color={theme.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: theme.text }]}
          placeholder="Search menu items..."
          placeholderTextColor={theme.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')} style={styles.searchClear}>
            <Text style={[styles.searchClearText, { color: theme.textMuted }]}>{'\u2715'}</Text>
          </Pressable>
        )}
      </View>

      {/* Category Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoryBar}
        contentContainerStyle={styles.categoryContent}
      >
        {categories.map(cat => (
          <Pressable
            key={cat}
            style={[
              styles.categoryTab,
              { backgroundColor: theme.surface, borderColor: theme.border },
              selectedCategory === cat && { backgroundColor: theme.accent, borderColor: theme.accent },
            ]}
            onPress={() => setSelectedCategory(cat)}
          >
            <Text style={[
              styles.categoryText,
              { color: theme.textMuted },
              selectedCategory === cat && styles.categoryTextActive,
            ]}>
              {cat}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Error State */}
      {error && (
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: theme.error }]}>{error}</Text>
          <Pressable style={[styles.retryBtn, { backgroundColor: theme.accent }]} onPress={fetchMenu}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      )}

      {/* Empty State */}
      {!error && filteredItems.length === 0 && !loading && (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>{'\uD83D\uDD0D'}</Text>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>No items found</Text>
          <Text style={[styles.emptySubtext, { color: theme.textMuted }]}>Try adjusting your search or category</Text>
        </View>
      )}

      {/* Menu Items */}
      {!error && filteredItems.length > 0 && (
        <FlatList
          data={listData}
          keyExtractor={(item, index) =>
            item.type === 'header' ? `header-${item.title}` : `item-${item.item.id}-${index}`
          }
          contentContainerStyle={styles.list}
          renderItem={({ item: listItem }) => {
            if (listItem.type === 'header') {
              return (
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>{listItem.title}</Text>
                  <Text style={[styles.sectionCount, { color: theme.textMuted }]}>{listItem.count} items</Text>
                </View>
              );
            }
            return renderMenuItem({ item: listItem.item });
          }}
          onRefresh={fetchMenu}
          refreshing={loading}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Sticky Cart Bar */}
      {itemCount > 0 && (
        <Pressable
          style={[styles.cartBar, { backgroundColor: theme.accent, shadowColor: theme.accent }]}
          onPress={() => router.push('/(customer)/cart')}
        >
          <View style={styles.cartBarLeft}>
            <Icon name="ShoppingCart" size={18} color="#fff" />
            <Text style={styles.cartBarLabel}>View Cart</Text>
          </View>
          <View style={styles.cartBarRight}>
            <View style={styles.cartBarBadge}>
              <Text style={styles.cartBarBadgeText}>{itemCount}</Text>
            </View>
            <Text style={styles.cartBarTotal}>
              {sym}
              {subtotal.toFixed(2)}
            </Text>
          </View>
        </Pressable>
      )}

      {/* Modifier Selection Modal */}
      <Modal visible={!!modifierItem} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.background }]}>
            {/* Handle */}
            <View style={[styles.modalHandle, { backgroundColor: theme.border }]} />

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* Item Info */}
              <View style={styles.modalHeader}>
                <Text style={[styles.modalItemName, { color: theme.text }]}>{modifierItem?.name}</Text>
                <Text style={[styles.modalItemPrice, { color: theme.accent }]}>
                  {sym}
                  {Number(modifierItem?.price || 0).toFixed(2)}
                </Text>
                {modifierItem?.description && (
                  <Text style={[styles.modalItemDesc, { color: theme.textSecondary }]}>{modifierItem.description}</Text>
                )}
              </View>

              {/* Modifier Groups */}
              {modifierItem &&
                itemModifierGroups(modifierItem.id).map(group => (
                  <View key={group.id} style={styles.modGroup}>
                    <View style={styles.modGroupHeader}>
                      <Text style={[styles.modGroupName, { color: theme.text }]}>{group.name}</Text>
                      <View style={styles.modGroupMeta}>
                        {group.min_selections > 0 && (
                          <View style={styles.requiredBadge}>
                            <Text style={[styles.requiredBadgeText, { color: theme.error }]}>Required</Text>
                          </View>
                        )}
                        {group.max_selections > 0 && (
                          <Text style={[styles.modGroupLimit, { color: theme.textMuted }]}>
                            Select {group.min_selections === group.max_selections
                              ? group.max_selections
                              : `${group.min_selections}-${group.max_selections}`}
                          </Text>
                        )}
                      </View>
                    </View>

                    {groupModifiers(group.id).map(mod => {
                      const isSelected = (selectedModifiers[group.id] || []).includes(mod.id);
                      const isRadio = group.max_selections === 1;

                      return (
                        <Pressable
                          key={mod.id}
                          style={[
                            styles.modOption,
                            { backgroundColor: theme.surface, borderColor: theme.border },
                            isSelected && [styles.modOptionSelected, { borderColor: theme.accent }],
                          ]}
                          onPress={() => toggleModifier(group.id, mod.id, group.max_selections)}
                        >
                          <View style={[
                            styles.modCheck,
                            { borderColor: theme.border },
                            isRadio && styles.modRadio,
                            isSelected && { backgroundColor: theme.accent, borderColor: theme.accent },
                          ]}>
                            {isSelected && <Text style={styles.modCheckMark}>{'\u2713'}</Text>}
                          </View>
                          <Text style={[styles.modOptionName, { color: theme.text }]}>{mod.name}</Text>
                          {mod.price_adjustment > 0 && (
                            <Text style={[styles.modOptionPrice, { color: theme.accent }]}>
                              +{sym}
                              {mod.price_adjustment.toFixed(2)}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}

              {/* Special Instructions */}
              <View style={styles.instructionsSection}>
                <Text style={[styles.instructionsLabel, { color: theme.text }]}>Special Instructions</Text>
                <TextInput
                  style={[styles.instructionsInput, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                  placeholder="e.g., No onions, extra sauce..."
                  placeholderTextColor={theme.textMuted}
                  value={specialInstructions}
                  onChangeText={setSpecialInstructions}
                  multiline
                  maxLength={200}
                />
              </View>
            </ScrollView>

            {/* Footer */}
            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <Pressable style={[styles.modalCancelBtn, { backgroundColor: theme.surface, borderColor: theme.border }]} onPress={() => setModifierItem(null)}>
                <Text style={[styles.modalCancelText, { color: theme.textMuted }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalAddBtn, { backgroundColor: theme.accent }, !modifierRequirementsMet && { backgroundColor: theme.border }]}
                onPress={confirmModifiers}
                disabled={!modifierRequirementsMet}
              >
                <Text style={styles.modalAddText}>
                  Add to Cart {'\u2014'} {sym}
                  {modifierTotal.toFixed(2)}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },

  // Loading
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 15 },

  // Restaurant Header
  restaurantHeader: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  restaurantInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  restaurantLogo: { width: 52, height: 52, borderRadius: 14 },
  restaurantLogoPlaceholder: {
    width: 52, height: 52, borderRadius: 14,
    justifyContent: 'center', alignItems: 'center',
  },
  restaurantLogoText: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  restaurantMeta: { flex: 1 },
  restaurantName: { fontSize: 22, fontWeight: '800' },
  restaurantDetails: { flexDirection: 'row', gap: 12, marginTop: 4 },
  restaurantStat: { fontSize: 13 },

  // Search
  searchContainer: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 12, marginHorizontal: 16,
    marginTop: 10, marginBottom: 8, paddingHorizontal: 12, height: 44,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 15, marginLeft: 8 },
  searchClear: { padding: 6 },
  searchClearText: { fontSize: 16 },

  // Categories
  categoryBar: { maxHeight: 46, marginBottom: 4 },
  categoryContent: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  categoryTab: {
    paddingHorizontal: 18, paddingVertical: 9, borderRadius: 22,
    borderWidth: 1,
  },
  categoryText: { fontSize: 14, fontWeight: '600' },
  categoryTextActive: { color: '#fff' },

  // Section Headers
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 16, paddingBottom: 8, paddingHorizontal: 2,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800' },
  sectionCount: { fontSize: 13 },

  // Menu List
  list: { paddingHorizontal: 16, paddingBottom: 120 },

  // Card
  card: {
    flexDirection: 'row', borderRadius: 14,
    overflow: 'hidden', marginBottom: 10, borderWidth: 1,
  },
  cardPressed: { opacity: 0.9 },
  cardUnavailable: { opacity: 0.5 },

  cardImage: { width: 110, position: 'relative' },
  cardImg: { width: '100%', height: '100%', minHeight: 110 },
  cardImgPlaceholder: {
    width: '100%', minHeight: 110,
    justifyContent: 'center', alignItems: 'center',
  },
  cardImgLetter: { fontSize: 36, fontWeight: '800' },
  unavailableOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center',
  },
  unavailableText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },

  qtyBadge: {
    position: 'absolute', top: 6, right: 6,
    borderRadius: 12, minWidth: 24, height: 24,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6,
  },
  qtyBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },

  cardBody: { flex: 1, padding: 12, justifyContent: 'space-between' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  cardName: { fontSize: 16, fontWeight: '700', flex: 1 },
  featuredBadge: {
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
  },
  featuredBadgeText: { color: '#000', fontSize: 10, fontWeight: '800' },
  cardDesc: { fontSize: 13, lineHeight: 18, marginBottom: 6 },

  tagRow: { flexDirection: 'row', gap: 4, marginBottom: 6 },
  dietaryTag: {
    backgroundColor: '#1a3a2a', paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 6, borderWidth: 1, borderColor: '#2a5a3a',
  },
  dietaryTagText: { fontSize: 10, fontWeight: '800' },

  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardPrice: { fontSize: 18, fontWeight: '800' },
  addBtn: {
    width: 36, height: 36, borderRadius: 12,
    justifyContent: 'center', alignItems: 'center',
  },
  addBtnText: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: -1 },

  // Error
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  errorText: { fontSize: 15, textAlign: 'center', marginBottom: 16 },
  retryBtn: {
    paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10,
  },
  retryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  // Empty
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptySubtext: { fontSize: 14, marginTop: 4 },

  // Cart Bar
  cartBar: {
    position: 'absolute', bottom: 0, left: 16, right: 16,
    borderRadius: 16, paddingVertical: 14,
    paddingHorizontal: 18, flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
  },
  cartBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cartBarLabel: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cartBarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cartBarBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 10,
    minWidth: 24, height: 24, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 6,
  },
  cartBarBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  cartBarTotal: { color: '#fff', fontSize: 16, fontWeight: '800' },

  // Modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '85%',
  },
  modalHandle: {
    width: 40, height: 4, borderRadius: 2,
    alignSelf: 'center', marginTop: 12, marginBottom: 8,
  },
  modalScroll: { paddingHorizontal: 20 },
  modalHeader: { marginBottom: 16 },
  modalItemName: { fontSize: 22, fontWeight: '800' },
  modalItemPrice: { fontSize: 18, fontWeight: '700', marginTop: 4 },
  modalItemDesc: { fontSize: 14, marginTop: 8, lineHeight: 20 },

  // Modifier Groups
  modGroup: { marginBottom: 20 },
  modGroupHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 10,
  },
  modGroupName: { fontSize: 16, fontWeight: '700' },
  modGroupMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  requiredBadge: {
    backgroundColor: '#3a1a1a', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
    borderWidth: 1, borderColor: '#5a2a2a',
  },
  requiredBadgeText: { fontSize: 10, fontWeight: '800' },
  modGroupLimit: { fontSize: 12 },

  // Modifier Options
  modOption: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    paddingHorizontal: 14, borderRadius: 10,
    marginBottom: 6, borderWidth: 1,
  },
  modOptionSelected: { backgroundColor: '#1a1a4a' },
  modCheck: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  modRadio: { borderRadius: 11 },
  modCheckMark: { color: '#fff', fontSize: 13, fontWeight: '800' },
  modOptionName: { flex: 1, fontSize: 15 },
  modOptionPrice: { fontSize: 14, fontWeight: '600' },

  // Special Instructions
  instructionsSection: { marginBottom: 20 },
  instructionsLabel: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  instructionsInput: {
    borderRadius: 10, padding: 14,
    fontSize: 14, minHeight: 60, textAlignVertical: 'top',
    borderWidth: 1,
  },

  // Modal Footer
  modalFooter: {
    flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 16,
    paddingBottom: 36, gap: 10, borderTopWidth: 1,
  },
  modalCancelBtn: {
    paddingHorizontal: 20, paddingVertical: 14, borderRadius: 12,
    borderWidth: 1,
  },
  modalCancelText: { fontSize: 15, fontWeight: '600' },
  modalAddBtn: {
    flex: 1, borderRadius: 12,
    paddingVertical: 14, alignItems: 'center',
  },
  modalAddText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
