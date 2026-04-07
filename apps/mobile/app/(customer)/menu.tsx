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

// ─── Theme ───────────────────────────────────────────────────────────────────

const T = {
  bg: '#0f0f23',
  surface: '#1a1a3e',
  card: '#1e1e42',
  accent: '#6c63ff',
  accentLight: '#8b83ff',
  border: '#2a2a52',
  text: '#ffffff',
  textSecondary: '#b0b0cc',
  textMuted: '#8888aa',
  success: '#00c853',
  error: '#ff4757',
  warning: '#ffb300',
};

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
          pressed && styles.cardPressed,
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
            <View style={styles.cardImgPlaceholder}>
              <Text style={styles.cardImgLetter}>{item.name.charAt(0)}</Text>
            </View>
          )}
          {unavailable && (
            <View style={styles.unavailableOverlay}>
              <Text style={styles.unavailableText}>Unavailable</Text>
            </View>
          )}
          {qty > 0 && (
            <View style={styles.qtyBadge}>
              <Text style={styles.qtyBadgeText}>{qty}</Text>
            </View>
          )}
        </View>

        {/* Content */}
        <View style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardName} numberOfLines={1}>
              {item.name}
            </Text>
            {item.featured_badge && (
              <View style={styles.featuredBadge}>
                <Text style={styles.featuredBadgeText}>{item.featured_badge}</Text>
              </View>
            )}
          </View>

          {item.description && (
            <Text style={styles.cardDesc} numberOfLines={2}>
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
                    <Text style={styles.dietaryTagText}>{abbr}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Footer */}
          <View style={styles.cardFooter}>
            <Text style={styles.cardPrice}>
              {sym}
              {Number(item.price).toFixed(2)}
            </Text>
            <Pressable
              style={[styles.addBtn, unavailable && styles.addBtnDisabled]}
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
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={T.accent} />
          <Text style={styles.loadingText}>Loading menu...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.container}>
      {/* Restaurant Header */}
      <View style={styles.restaurantHeader}>
        <View style={styles.restaurantInfo}>
          {restaurant.logo_url ? (
            <Image source={{ uri: restaurant.logo_url }} style={styles.restaurantLogo} />
          ) : (
            <View style={styles.restaurantLogoPlaceholder}>
              <Text style={styles.restaurantLogoText}>{restaurant.name.charAt(0)}</Text>
            </View>
          )}
          <View style={styles.restaurantMeta}>
            <Text style={styles.restaurantName}>{restaurant.name}</Text>
            <View style={styles.restaurantDetails}>
              {restaurant.rating && (
                <Text style={styles.restaurantStat}>{'\u2605'} {restaurant.rating}</Text>
              )}
              {restaurant.delivery_time && (
                <Text style={styles.restaurantStat}>{'\u23F1'} {restaurant.delivery_time}</Text>
              )}
              {restaurant.minimum_order && restaurant.minimum_order > 0 && (
                <Text style={styles.restaurantStat}>
                  Min {sym}{restaurant.minimum_order.toFixed(0)}
                </Text>
              )}
            </View>
          </View>
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Text style={styles.searchIcon}>{'\uD83D\uDD0D'}</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search menu items..."
          placeholderTextColor={T.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')} style={styles.searchClear}>
            <Text style={styles.searchClearText}>{'\u2715'}</Text>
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
            style={[styles.categoryTab, selectedCategory === cat && styles.categoryTabActive]}
            onPress={() => setSelectedCategory(cat)}
          >
            <Text style={[styles.categoryText, selectedCategory === cat && styles.categoryTextActive]}>
              {cat}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Error State */}
      {error && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchMenu}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      )}

      {/* Empty State */}
      {!error && filteredItems.length === 0 && !loading && (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>{'\uD83D\uDD0D'}</Text>
          <Text style={styles.emptyTitle}>No items found</Text>
          <Text style={styles.emptySubtext}>Try adjusting your search or category</Text>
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
                  <Text style={styles.sectionTitle}>{listItem.title}</Text>
                  <Text style={styles.sectionCount}>{listItem.count} items</Text>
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
        <Pressable style={styles.cartBar} onPress={() => router.push('/(customer)/cart')}>
          <View style={styles.cartBarLeft}>
            <Text style={styles.cartBarIcon}>{'\uD83D\uDED2'}</Text>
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
          <View style={styles.modalSheet}>
            {/* Handle */}
            <View style={styles.modalHandle} />

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* Item Info */}
              <View style={styles.modalHeader}>
                <Text style={styles.modalItemName}>{modifierItem?.name}</Text>
                <Text style={styles.modalItemPrice}>
                  {sym}
                  {Number(modifierItem?.price || 0).toFixed(2)}
                </Text>
                {modifierItem?.description && (
                  <Text style={styles.modalItemDesc}>{modifierItem.description}</Text>
                )}
              </View>

              {/* Modifier Groups */}
              {modifierItem &&
                itemModifierGroups(modifierItem.id).map(group => (
                  <View key={group.id} style={styles.modGroup}>
                    <View style={styles.modGroupHeader}>
                      <Text style={styles.modGroupName}>{group.name}</Text>
                      <View style={styles.modGroupMeta}>
                        {group.min_selections > 0 && (
                          <View style={styles.requiredBadge}>
                            <Text style={styles.requiredBadgeText}>Required</Text>
                          </View>
                        )}
                        {group.max_selections > 0 && (
                          <Text style={styles.modGroupLimit}>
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
                          style={[styles.modOption, isSelected && styles.modOptionSelected]}
                          onPress={() => toggleModifier(group.id, mod.id, group.max_selections)}
                        >
                          <View style={[styles.modCheck, isRadio && styles.modRadio, isSelected && styles.modCheckActive]}>
                            {isSelected && <Text style={styles.modCheckMark}>{'\u2713'}</Text>}
                          </View>
                          <Text style={styles.modOptionName}>{mod.name}</Text>
                          {mod.price_adjustment > 0 && (
                            <Text style={styles.modOptionPrice}>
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
                <Text style={styles.instructionsLabel}>Special Instructions</Text>
                <TextInput
                  style={styles.instructionsInput}
                  placeholder="e.g., No onions, extra sauce..."
                  placeholderTextColor={T.textMuted}
                  value={specialInstructions}
                  onChangeText={setSpecialInstructions}
                  multiline
                  maxLength={200}
                />
              </View>
            </ScrollView>

            {/* Footer */}
            <View style={styles.modalFooter}>
              <Pressable style={styles.modalCancelBtn} onPress={() => setModifierItem(null)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalAddBtn, !modifierRequirementsMet && styles.modalAddBtnDisabled]}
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
  container: { flex: 1, backgroundColor: T.bg },

  // Loading
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: T.textMuted, fontSize: 15 },

  // Restaurant Header
  restaurantHeader: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  restaurantInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  restaurantLogo: { width: 52, height: 52, borderRadius: 14 },
  restaurantLogoPlaceholder: {
    width: 52, height: 52, borderRadius: 14,
    backgroundColor: T.accent, justifyContent: 'center', alignItems: 'center',
  },
  restaurantLogoText: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  restaurantMeta: { flex: 1 },
  restaurantName: { color: T.text, fontSize: 22, fontWeight: '800' },
  restaurantDetails: { flexDirection: 'row', gap: 12, marginTop: 4 },
  restaurantStat: { color: T.textSecondary, fontSize: 13 },

  // Search
  searchContainer: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: T.surface, borderRadius: 12, marginHorizontal: 16,
    marginTop: 10, marginBottom: 8, paddingHorizontal: 12, height: 44,
    borderWidth: 1, borderColor: T.border,
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, color: T.text, fontSize: 15 },
  searchClear: { padding: 6 },
  searchClearText: { color: T.textMuted, fontSize: 16 },

  // Categories
  categoryBar: { maxHeight: 46, marginBottom: 4 },
  categoryContent: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  categoryTab: {
    paddingHorizontal: 18, paddingVertical: 9, borderRadius: 22,
    backgroundColor: T.surface, borderWidth: 1, borderColor: T.border,
  },
  categoryTabActive: { backgroundColor: T.accent, borderColor: T.accent },
  categoryText: { color: T.textMuted, fontSize: 14, fontWeight: '600' },
  categoryTextActive: { color: '#fff' },

  // Section Headers
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 16, paddingBottom: 8, paddingHorizontal: 2,
  },
  sectionTitle: { color: T.text, fontSize: 20, fontWeight: '800' },
  sectionCount: { color: T.textMuted, fontSize: 13 },

  // Menu List
  list: { paddingHorizontal: 16, paddingBottom: 100 },

  // Card
  card: {
    flexDirection: 'row', backgroundColor: T.card, borderRadius: 14,
    overflow: 'hidden', marginBottom: 10, borderWidth: 1, borderColor: T.border,
  },
  cardPressed: { borderColor: T.accent, opacity: 0.9 },
  cardUnavailable: { opacity: 0.5 },

  cardImage: { width: 110, position: 'relative' },
  cardImg: { width: '100%', height: '100%', minHeight: 110 },
  cardImgPlaceholder: {
    width: '100%', minHeight: 110, backgroundColor: T.surface,
    justifyContent: 'center', alignItems: 'center',
  },
  cardImgLetter: { color: T.accent, fontSize: 36, fontWeight: '800' },
  unavailableOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center',
  },
  unavailableText: { color: T.text, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },

  qtyBadge: {
    position: 'absolute', top: 6, right: 6, backgroundColor: T.accent,
    borderRadius: 12, minWidth: 24, height: 24,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6,
  },
  qtyBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },

  cardBody: { flex: 1, padding: 12, justifyContent: 'space-between' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  cardName: { color: T.text, fontSize: 16, fontWeight: '700', flex: 1 },
  featuredBadge: {
    backgroundColor: T.warning, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
  },
  featuredBadgeText: { color: '#000', fontSize: 10, fontWeight: '800' },
  cardDesc: { color: T.textSecondary, fontSize: 13, lineHeight: 18, marginBottom: 6 },

  tagRow: { flexDirection: 'row', gap: 4, marginBottom: 6 },
  dietaryTag: {
    backgroundColor: '#1a3a2a', paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 6, borderWidth: 1, borderColor: '#2a5a3a',
  },
  dietaryTagText: { color: T.success, fontSize: 10, fontWeight: '800' },

  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardPrice: { color: T.accent, fontSize: 18, fontWeight: '800' },
  addBtn: {
    width: 36, height: 36, borderRadius: 12,
    backgroundColor: T.accent, justifyContent: 'center', alignItems: 'center',
  },
  addBtnDisabled: { backgroundColor: T.border },
  addBtnText: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: -1 },

  // Error
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  errorText: { color: T.error, fontSize: 15, textAlign: 'center', marginBottom: 16 },
  retryBtn: {
    backgroundColor: T.accent, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10,
  },
  retryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  // Empty
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { color: T.text, fontSize: 18, fontWeight: '700' },
  emptySubtext: { color: T.textMuted, fontSize: 14, marginTop: 4 },

  // Cart Bar
  cartBar: {
    position: 'absolute', bottom: 0, left: 16, right: 16,
    backgroundColor: T.accent, borderRadius: 16, paddingVertical: 14,
    paddingHorizontal: 18, flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 8,
    shadowColor: T.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
  },
  cartBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cartBarIcon: { fontSize: 18 },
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
    backgroundColor: T.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '85%',
  },
  modalHandle: {
    width: 40, height: 4, backgroundColor: T.border, borderRadius: 2,
    alignSelf: 'center', marginTop: 12, marginBottom: 8,
  },
  modalScroll: { paddingHorizontal: 20 },
  modalHeader: { marginBottom: 16 },
  modalItemName: { color: T.text, fontSize: 22, fontWeight: '800' },
  modalItemPrice: { color: T.accent, fontSize: 18, fontWeight: '700', marginTop: 4 },
  modalItemDesc: { color: T.textSecondary, fontSize: 14, marginTop: 8, lineHeight: 20 },

  // Modifier Groups
  modGroup: { marginBottom: 20 },
  modGroupHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 10,
  },
  modGroupName: { color: T.text, fontSize: 16, fontWeight: '700' },
  modGroupMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  requiredBadge: {
    backgroundColor: '#3a1a1a', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
    borderWidth: 1, borderColor: '#5a2a2a',
  },
  requiredBadgeText: { color: T.error, fontSize: 10, fontWeight: '800' },
  modGroupLimit: { color: T.textMuted, fontSize: 12 },

  // Modifier Options
  modOption: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    paddingHorizontal: 14, backgroundColor: T.surface, borderRadius: 10,
    marginBottom: 6, borderWidth: 1, borderColor: T.border,
  },
  modOptionSelected: { borderColor: T.accent, backgroundColor: '#1a1a4a' },
  modCheck: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: T.border,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  modRadio: { borderRadius: 11 },
  modCheckActive: { backgroundColor: T.accent, borderColor: T.accent },
  modCheckMark: { color: '#fff', fontSize: 13, fontWeight: '800' },
  modOptionName: { flex: 1, color: T.text, fontSize: 15 },
  modOptionPrice: { color: T.accent, fontSize: 14, fontWeight: '600' },

  // Special Instructions
  instructionsSection: { marginBottom: 20 },
  instructionsLabel: { color: T.text, fontSize: 16, fontWeight: '700', marginBottom: 8 },
  instructionsInput: {
    backgroundColor: T.surface, borderRadius: 10, padding: 14,
    color: T.text, fontSize: 14, minHeight: 60, textAlignVertical: 'top',
    borderWidth: 1, borderColor: T.border,
  },

  // Modal Footer
  modalFooter: {
    flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 16,
    paddingBottom: 36, gap: 10, borderTopWidth: 1, borderTopColor: T.border,
  },
  modalCancelBtn: {
    paddingHorizontal: 20, paddingVertical: 14, borderRadius: 12,
    backgroundColor: T.surface, borderWidth: 1, borderColor: T.border,
  },
  modalCancelText: { color: T.textMuted, fontSize: 15, fontWeight: '600' },
  modalAddBtn: {
    flex: 1, backgroundColor: T.accent, borderRadius: 12,
    paddingVertical: 14, alignItems: 'center',
  },
  modalAddBtnDisabled: { backgroundColor: T.border },
  modalAddText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
