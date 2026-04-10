import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  FlatList,
  TextInput,
  Modal,

  SafeAreaView,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { useSocketEvent } from '@/hooks/useSocket';
import { useSync } from '@/contexts/SyncContext';
import { useAuth } from '@/contexts/AuthContext';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { ModifierSelector } from '@/components/pos/ModifierSelector';
import { PaymentSheet } from '@/components/pos/PaymentSheet';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { useIsTablet } from '@/lib/useDeviceType';
import { Icon } from '@/components/ui/Icon';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface MenuItem {
  id: number;
  name: string;
  price: number;
  category_id?: number;
  category_name?: string;
  category?: string;
  image_url?: string;
  available?: boolean;
  is_86d?: boolean;
  dietary_tags?: string[];
  modifier_groups?: ModifierGroup[];
}

interface Modifier {
  id: number;
  name: string;
  price: number;
  group_id?: number;
}

interface ModifierGroup {
  id: number;
  name: string;
  required: boolean;
  max_selections: number;
  modifiers: Modifier[];
}

interface CartItem {
  cartId: string; // unique per line (allows same item with different modifiers)
  menuItemId: number;
  name: string;
  price: number;
  quantity: number;
  modifiers: Modifier[];
  specialInstructions: string;
  image_url?: string;
}

interface Category {
  id: number | string;
  name: string;
  icon?: string;
  color?: string;
}

interface TableInfo {
  id: number;
  table_number: string;
  capacity: number;
  status: string;
  area_id?: number;
  area_name?: string;
}

interface Customer {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  loyalty_points?: number;
}

type OrderType = 'dine_in' | 'takeaway' | 'delivery';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
// COLORS constant removed — now using centralized theme via useTheme()

const TAX_RATE = 0.1;
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const IS_TABLET = SCREEN_WIDTH >= 768;
const MENU_COLUMNS = IS_TABLET ? 3 : 2;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function generateCartId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function POSScreen() {
  const theme = useTheme();
  const api = useApi();
  const router = useRouter();
  const { isOnline } = useSync();
  const { user } = useAuth();
  const isTablet = useIsTablet();

  // Data
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // UI
  const [selectedCategory, setSelectedCategory] = useState<string | number>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Order config
  const [orderType, setOrderType] = useState<OrderType>('takeaway');
  const [selectedTable, setSelectedTable] = useState<TableInfo | null>(null);
  const [showTablePicker, setShowTablePicker] = useState(false);

  // Customer
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState<Customer[]>([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [showCart, setShowCart] = useState(false);

  // Modifier selector
  const [modifierItem, setModifierItem] = useState<MenuItem | null>(null);
  const [showModifiers, setShowModifiers] = useState(false);

  // Payment
  const [showPayment, setShowPayment] = useState(false);

  // Discount
  const [discount, setDiscount] = useState<{ type: 'percentage' | 'fixed'; value: number } | null>(null);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchMenu = useCallback(async () => {
    try {
      setError(null);
      const [itemsRes, catsRes] = await Promise.all([
        api.get('/menu-items'),
        api.get('/menu-categories').catch(() => ({ data: [] })),
      ]);

      if (itemsRes.data && Array.isArray(itemsRes.data)) {
        setMenuItems(
          itemsRes.data.map((item: any) => ({
            ...item,
            available: item.available !== false && !item.is_86d,
            price: parseFloat(item.price) || 0,
          }))
        );
      }

      const cats = catsRes.data?.categories ?? (Array.isArray(catsRes.data) ? catsRes.data : []);
      if (Array.isArray(cats)) {
        setCategories(cats);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load menu');
    } finally {
      setLoading(false);
    }
  }, [api]);

  const fetchTables = useCallback(async () => {
    try {
      const res = await api.get('/tables');
      if (res.data && Array.isArray(res.data)) {
        setTables(res.data);
      }
    } catch {
      // Tables are optional
    }
  }, [api]);

  useEffect(() => {
    fetchMenu();
    fetchTables();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchMenu(), fetchTables()]);
    setRefreshing(false);
  }, [fetchMenu, fetchTables]);

  // Socket: real-time menu updates
  useSocketEvent('menu:updated', useCallback(() => {
    fetchMenu();
  }, [fetchMenu]));

  // --------------------------------------------------
  // Derived data
  // --------------------------------------------------
  const allCategories = useMemo<Category[]>(() => {
    const cats: Category[] = [{ id: 'all', name: 'All Items' }];
    if (categories.length > 0) {
      cats.push(...categories);
    } else {
      // Derive from menu items if no categories API
      const uniqueCats = new Set(menuItems.map((i) => i.category_name || i.category).filter(Boolean));
      uniqueCats.forEach((name) => {
        if (name) cats.push({ id: name, name });
      });
    }
    return cats;
  }, [categories, menuItems]);

  const filteredItems = useMemo(() => {
    let items = menuItems;

    if (selectedCategory !== 'all') {
      items = items.filter((item) => {
        if (typeof selectedCategory === 'number') {
          return item.category_id === selectedCategory;
        }
        return item.category_name === selectedCategory || item.category === selectedCategory;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter((item) => item.name.toLowerCase().includes(q));
    }

    return items;
  }, [menuItems, selectedCategory, searchQuery]);

  // Cart totals
  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      const modPrice = item.modifiers.reduce((ms, m) => ms + (m.price || 0), 0);
      return sum + (item.price + modPrice) * item.quantity;
    }, 0);
  }, [cart]);

  const discountAmount = useMemo(() => {
    if (!discount) return 0;
    if (discount.type === 'percentage') return subtotal * (discount.value / 100);
    return Math.min(discount.value, subtotal);
  }, [discount, subtotal]);

  const tax = (subtotal - discountAmount) * TAX_RATE;
  const grandTotal = subtotal - discountAmount + tax;
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // --------------------------------------------------
  // Cart operations
  // --------------------------------------------------
  const addToCart = useCallback((item: MenuItem, selectedModifiers: Modifier[] = [], instructions: string = '') => {
    setCart((prev) => {
      // If no modifiers and no instructions, merge with existing line
      if (selectedModifiers.length === 0 && !instructions) {
        const existing = prev.find(
          (ci) => ci.menuItemId === item.id && ci.modifiers.length === 0 && !ci.specialInstructions
        );
        if (existing) {
          return prev.map((ci) =>
            ci.cartId === existing.cartId ? { ...ci, quantity: ci.quantity + 1 } : ci
          );
        }
      }
      return [
        ...prev,
        {
          cartId: generateCartId(),
          menuItemId: item.id,
          name: item.name,
          price: item.price,
          quantity: 1,
          modifiers: selectedModifiers,
          specialInstructions: instructions,
          image_url: item.image_url,
        },
      ];
    });
    setShowCart(true);
  }, []);

  const handleItemPress = useCallback(
    async (item: MenuItem) => {
      if (!item.available && !item.is_86d) return;
      if (item.is_86d) {
        Alert.alert('Unavailable', `${item.name} is currently 86'd`);
        return;
      }

      // Check for modifier groups
      if (item.modifier_groups && item.modifier_groups.length > 0) {
        setModifierItem(item);
        setShowModifiers(true);
        return;
      }

      // Try fetching modifiers from API
      try {
        const res = await api.get(`/menu-items/${item.id}/modifiers`);
        if (res.data && Array.isArray(res.data) && res.data.length > 0) {
          setModifierItem({ ...item, modifier_groups: res.data });
          setShowModifiers(true);
          return;
        }
      } catch {
        // No modifiers, add directly
      }

      addToCart(item);
    },
    [api, addToCart]
  );

  const handleModifierConfirm = useCallback(
    (selected: Modifier[]) => {
      if (modifierItem) {
        addToCart(modifierItem, selected);
      }
      setShowModifiers(false);
      setModifierItem(null);
    },
    [modifierItem, addToCart]
  );

  const incrementItem = useCallback((cartId: string) => {
    setCart((prev) =>
      prev.map((ci) => (ci.cartId === cartId ? { ...ci, quantity: ci.quantity + 1 } : ci))
    );
  }, []);

  const decrementItem = useCallback((cartId: string) => {
    setCart((prev) =>
      prev
        .map((ci) => (ci.cartId === cartId ? { ...ci, quantity: ci.quantity - 1 } : ci))
        .filter((ci) => ci.quantity > 0)
    );
  }, []);

  const removeItem = useCallback((cartId: string) => {
    setCart((prev) => prev.filter((ci) => ci.cartId !== cartId));
  }, []);

  const updateSpecialInstructions = useCallback((cartId: string, instructions: string) => {
    setCart((prev) =>
      prev.map((ci) => (ci.cartId === cartId ? { ...ci, specialInstructions: instructions } : ci))
    );
  }, []);

  const clearCart = useCallback(() => {
    Alert.alert('Clear Order', 'Remove all items from the order?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          setCart([]);
          setShowCart(false);
          setDiscount(null);
          setCustomer(null);
          setSelectedTable(null);
        },
      },
    ]);
  }, []);

  // --------------------------------------------------
  // Hold order
  // --------------------------------------------------
  const holdOrder = useCallback(async () => {
    if (cart.length === 0) return;
    try {
      await api.post('/held-orders', {
        items: cart.map((item) => ({
          menu_item_id: item.menuItemId,
          name: item.name,
          quantity: item.quantity,
          price: item.price,
          modifiers: item.modifiers,
          special_instructions: item.specialInstructions,
        })),
        order_type: orderType,
        table_id: selectedTable?.id,
        customer_id: customer?.id,
        customer_name: customer?.name,
        subtotal,
        tax,
        total: grandTotal,
      });
      Alert.alert('Order Held', 'The order has been saved for later.');
      setCart([]);
      setShowCart(false);
      setDiscount(null);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to hold order');
    }
  }, [cart, api, orderType, selectedTable, customer, subtotal, tax, grandTotal]);

  // --------------------------------------------------
  // Place order / Pay
  // --------------------------------------------------
  const handlePay = useCallback(() => {
    if (cart.length === 0) return;
    setShowPayment(true);
  }, [cart]);

  const handlePaymentComplete = useCallback(
    async (method: string) => {
      try {
        const orderPayload = {
          items: cart.map((item) => ({
            menu_item_id: item.menuItemId,
            quantity: item.quantity,
            price: item.price,
            modifiers: item.modifiers.map((m) => ({ id: m.id, name: m.name, price: m.price })),
            special_instructions: item.specialInstructions,
          })),
          order_type: orderType,
          table_id: selectedTable?.id,
          table_number: selectedTable?.table_number,
          customer_id: customer?.id,
          customer_name: customer?.name,
          customer_phone: customer?.phone,
          payment_method: method,
          subtotal,
          tax,
          discount_amount: discountAmount,
          total: grandTotal,
        };

        await api.post('/orders', orderPayload);

        setCart([]);
        setShowCart(false);
        setShowPayment(false);
        setDiscount(null);
        setCustomer(null);
        setSelectedTable(null);
        Alert.alert('Success', 'Order placed successfully!');
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Failed to place order');
        throw err;
      }
    },
    [cart, api, orderType, selectedTable, customer, subtotal, tax, discountAmount, grandTotal]
  );

  // --------------------------------------------------
  // Customer search
  // --------------------------------------------------
  const searchCustomers = useCallback(
    async (query: string) => {
      setCustomerQuery(query);
      if (query.length < 2) {
        setCustomerResults([]);
        return;
      }
      setSearchingCustomers(true);
      try {
        const res = await api.get(`/customers?search=${encodeURIComponent(query)}`);
        setCustomerResults(res.data || []);
      } catch {
        setCustomerResults([]);
      } finally {
        setSearchingCustomers(false);
      }
    },
    [api]
  );

  // --------------------------------------------------
  // Render: Menu Item Card
  // --------------------------------------------------
  const renderMenuItem = useCallback(
    ({ item }: { item: MenuItem }) => {
      const isUnavailable = item.is_86d || item.available === false;
      const itemQty = cart.reduce((sum, ci) => ci.menuItemId === item.id ? sum + ci.quantity : sum, 0);
      return (
        <Pressable
          style={({ pressed }) => [
            {
              flex: 1,
              backgroundColor: theme.surface,
              borderRadius: radius.md,
              padding: 10,
              marginBottom: 8,
              alignItems: 'center' as const,
              borderWidth: 1,
              borderColor: theme.border,
            },
            isUnavailable && { opacity: 0.35 },
            pressed && !isUnavailable && { backgroundColor: theme.surfaceLight, borderColor: theme.accent },
          ]}
          onPress={() => handleItemPress(item)}
          disabled={isUnavailable}
        >
          {/* Image or compact placeholder */}
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={{ width: 40, height: 40, borderRadius: radius.sm, marginBottom: 6, backgroundColor: theme.border }} />
          ) : (
            <View style={{ width: 40, height: 40, borderRadius: radius.sm, backgroundColor: theme.surfaceLight, justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
              <Text style={{ color: theme.accent, fontSize: 16, fontWeight: 'bold' }}>{item.name.charAt(0).toUpperCase()}</Text>
            </View>
          )}

          {/* Quantity badge — only when in cart */}
          {itemQty > 0 && (
            <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: theme.accent, width: 20, height: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ color: theme.text, fontSize: 11, fontWeight: 'bold' }}>{itemQty}</Text>
            </View>
          )}

          {/* 86'd badge */}
          {item.is_86d && (
            <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: theme.error, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              <Text style={{ color: theme.text, fontSize: 9, fontWeight: '800' }}>86'd</Text>
            </View>
          )}

          <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600', textAlign: 'center', marginBottom: 2 }} numberOfLines={2}>
            {item.name}
          </Text>

          {/* Dietary tags */}
          {item.dietary_tags && item.dietary_tags.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 4, marginBottom: 2 }}>
              {item.dietary_tags.slice(0, 3).map((tag) => (
                <View key={tag} style={{ backgroundColor: theme.success + '22', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                  <Text style={{ color: theme.success, fontSize: 9, fontWeight: '600' }}>{tag}</Text>
                </View>
              ))}
            </View>
          )}

          <Text style={{ color: theme.accent, fontSize: 14, fontWeight: 'bold' }}>${item.price.toFixed(2)}</Text>
        </Pressable>
      );
    },
    [handleItemPress, cart, theme]
  );

  // --------------------------------------------------
  // Loading / Error states
  // --------------------------------------------------
  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={{ color: theme.textSecondary, fontSize: 14 }}>Loading menu...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // --------------------------------------------------
  // Main render
  // --------------------------------------------------
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      {!isOnline && <OfflineBanner />}

      {isTablet ? (
        /* ============================================================ */
        /* TABLET SPLIT-VIEW LAYOUT                                     */
        /* ============================================================ */
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {/* Left: Menu (60%) */}
          <View style={{ flex: 0.6 }}>
            {/* Header */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
              <Text style={{ color: theme.text, fontSize: 24, fontWeight: 'bold' }}>POS</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {customer && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.accentBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, gap: 6 }}>
                    <Text style={{ color: theme.accentLight, fontSize: 12, fontWeight: '600' }}>{customer.name}</Text>
                    <Pressable onPress={() => setCustomer(null)}>
                      <Text style={{ color: theme.error, fontSize: 14, fontWeight: 'bold' }}>x</Text>
                    </Pressable>
                  </View>
                )}
                <Pressable style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }} onPress={() => setShowCustomerSearch(true)}>
                  <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '600' }}>
                    {customer ? 'Change' : 'Customer'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Order Type Selector */}
            <View style={{ flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8, alignItems: 'center' }}>
              {([
                { key: 'dine_in' as OrderType, label: 'Dine-In', color: theme.orderDineIn },
                { key: 'takeaway' as OrderType, label: 'Takeaway', color: theme.orderTakeaway },
                { key: 'delivery' as OrderType, label: 'Delivery', color: theme.orderDelivery },
              ]).map(({ key, label, color }) => (
                <Pressable
                  key={key}
                  style={[
                    {
                      paddingHorizontal: 18,
                      paddingVertical: 10,
                      borderRadius: radius.md,
                      backgroundColor: theme.glassBg,
                      borderWidth: 1,
                      borderColor: theme.glassBorder,
                    },
                    orderType === key && { backgroundColor: color, borderColor: color },
                  ]}
                  onPress={() => {
                    setOrderType(key);
                    if (key === 'dine_in' && !selectedTable) {
                      setShowTablePicker(true);
                    }
                    if (key !== 'dine_in') {
                      setSelectedTable(null);
                    }
                  }}
                >
                  <Text
                    style={[
                      { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },
                      orderType === key && { color: theme.text },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}

              {/* Table selector for dine-in */}
              {orderType === 'dine_in' && (
                <Pressable
                  style={{ marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm, backgroundColor: theme.orderDineIn + '22', borderWidth: 1, borderColor: theme.orderDineIn }}
                  onPress={() => setShowTablePicker(true)}
                >
                  <Text style={{ color: theme.orderDineIn, fontSize: 12, fontWeight: '700' }}>
                    {selectedTable ? `T${selectedTable.table_number}` : 'Select Table'}
                  </Text>
                </Pressable>
              )}
            </View>

            {/* Search Bar */}
            <View style={{ paddingHorizontal: 12, marginBottom: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, paddingHorizontal: 12 }}>
                <Icon name="Search" size={16} color={theme.textSecondary} />
                <TextInput
                  style={{ flex: 1, paddingHorizontal: 10, paddingVertical: 10, color: theme.text, fontSize: 14 }}
                  placeholder="Search menu..."
                  placeholderTextColor={theme.textSecondary}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  returnKeyType="search"
                />
                {searchQuery.length > 0 && (
                  <Pressable style={{ padding: 4 }} onPress={() => setSearchQuery('')}>
                    <Icon name="X" size={16} color={theme.textSecondary} />
                  </Pressable>
                )}
              </View>
            </View>

            {/* Category Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ maxHeight: 50, marginBottom: 4 }}
              contentContainerStyle={{ paddingHorizontal: 12, gap: 8, alignItems: 'center' }}
            >
              {allCategories.map((cat) => {
                const isActive = String(selectedCategory) === String(cat.id);
                return (
                  <Pressable
                    key={String(cat.id)}
                    style={[
                      { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.full, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
                      isActive && { backgroundColor: theme.accent, borderColor: theme.accent },
                    ]}
                    onPress={() => setSelectedCategory(cat.id)}
                  >
                    <Text style={[
                      { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },
                      isActive && { color: theme.text },
                    ]}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Error banner */}
            {error && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.error + '22', marginHorizontal: 12, marginBottom: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.sm }}>
                <Text style={{ color: theme.error, fontSize: 13, flex: 1 }}>{error}</Text>
                <Pressable onPress={fetchMenu}>
                  <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '700', marginLeft: 12 }}>Retry</Text>
                </Pressable>
              </View>
            )}

            {/* Menu Grid — 3 columns on tablet */}
            <FlatList
              data={filteredItems}
              renderItem={renderMenuItem}
              keyExtractor={(item) => String(item.id)}
              numColumns={3}
              key="grid-tablet-3"
              contentContainerStyle={{ padding: 8 }}
              columnWrapperStyle={{ gap: 8 }}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
              }
              ListEmptyComponent={
                <View style={{ alignItems: 'center', paddingVertical: 48 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 16, fontWeight: '600' }}>No items found</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>Try a different category or search term</Text>
                </View>
              }
            />
          </View>

          {/* Right: Cart — always visible (40%) */}
          <View style={{ flex: 0.4, borderLeftWidth: 1, borderLeftColor: theme.border, backgroundColor: theme.surface }}>
            {/* Cart header */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border }}>
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: 'bold' }}>
                Current Order ({cartCount} {cartCount === 1 ? 'item' : 'items'})
              </Text>
              {cart.length > 0 && (
                <Pressable onPress={clearCart}>
                  <Text style={{ color: theme.error, fontSize: 13, fontWeight: '600' }}>Clear</Text>
                </Pressable>
              )}
            </View>

            {/* Cart items */}
            {cart.length === 0 ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 32 }}>
                <Text style={{ color: theme.textSecondary, fontSize: 15 }}>No items in order</Text>
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                <ScrollView style={{ flex: 1, paddingHorizontal: 16 }} showsVerticalScrollIndicator={false}>
                  {cart.map((item) => {
                    const modPrice = item.modifiers.reduce((s, m) => s + (m.price || 0), 0);
                    const lineTotal = (item.price + modPrice) * item.quantity;

                    return (
                      <View key={item.cartId} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                        <View style={{ flex: 1, marginRight: 12 }}>
                          <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{item.name}</Text>
                          {item.modifiers.length > 0 && (
                            <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>
                              {item.modifiers.map((m) => m.name).join(', ')}
                            </Text>
                          )}
                          {item.specialInstructions ? (
                            <Text style={{ color: theme.warning, fontSize: 11, fontStyle: 'italic', marginTop: 2 }}>{item.specialInstructions}</Text>
                          ) : null}
                          <TextInput
                            style={{ color: theme.text, fontSize: 11, backgroundColor: theme.background, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, marginTop: 4, borderWidth: 1, borderColor: theme.border }}
                            placeholder="Special instructions..."
                            placeholderTextColor={theme.textMuted}
                            value={item.specialInstructions}
                            onChangeText={(text) => updateSpecialInstructions(item.cartId, text)}
                          />
                          <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600', marginTop: 4 }}>${lineTotal.toFixed(2)}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <Pressable
                            style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surfaceLight, justifyContent: 'center', alignItems: 'center' }}
                            onPress={() =>
                              item.quantity === 1
                                ? removeItem(item.cartId)
                                : decrementItem(item.cartId)
                            }
                          >
                            <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>-</Text>
                          </Pressable>
                          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600', minWidth: 20, textAlign: 'center' }}>{item.quantity}</Text>
                          <Pressable
                            style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surfaceLight, justifyContent: 'center', alignItems: 'center' }}
                            onPress={() => incrementItem(item.cartId)}
                          >
                            <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>+</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>

                {/* Totals */}
                <View style={{ paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Text style={{ color: theme.textSecondary, fontSize: 13 }}>Subtotal</Text>
                    <Text style={{ color: theme.text, fontSize: 13 }}>${subtotal.toFixed(2)}</Text>
                  </View>
                  {discount && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={{ color: theme.success, fontSize: 13 }}>
                        Discount ({discount.type === 'percentage' ? `${discount.value}%` : `$${discount.value}`})
                      </Text>
                      <Text style={{ color: theme.success, fontSize: 13 }}>
                        -${discountAmount.toFixed(2)}
                      </Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Text style={{ color: theme.textSecondary, fontSize: 13 }}>Tax (10%)</Text>
                    <Text style={{ color: theme.text, fontSize: 13 }}>${tax.toFixed(2)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
                    <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>Total</Text>
                    <Text style={{ color: theme.accent, fontSize: 18, fontWeight: 'bold' }}>${grandTotal.toFixed(2)}</Text>
                  </View>
                </View>

                {/* Action buttons */}
                <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 12, paddingBottom: 16 }}>
                  <Pressable style={{ flex: 1, backgroundColor: theme.warning + '22', borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: theme.warning }} onPress={holdOrder}>
                    <Text style={{ color: theme.warning, fontSize: 15, fontWeight: '700' }}>Hold Order</Text>
                  </Pressable>
                  <Pressable style={{ flex: 2, backgroundColor: theme.accent, borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center' }} onPress={handlePay}>
                    <Text style={{ color: theme.text, fontSize: 16, fontWeight: 'bold' }}>Pay ${grandTotal.toFixed(2)}</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </View>
      ) : (
        /* ============================================================ */
        /* PHONE LAYOUT (existing, unchanged)                           */
        /* ============================================================ */
        <>
          {/* Header */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
            <Text style={{ color: theme.text, fontSize: 24, fontWeight: 'bold' }}>POS</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {customer && (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.accentBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, gap: 6 }}>
                  <Text style={{ color: theme.accentLight, fontSize: 12, fontWeight: '600' }}>{customer.name}</Text>
                  <Pressable onPress={() => setCustomer(null)}>
                    <Text style={{ color: theme.error, fontSize: 14, fontWeight: 'bold' }}>x</Text>
                  </Pressable>
                </View>
              )}
              <Pressable style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }} onPress={() => setShowCustomerSearch(true)}>
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '600' }}>
                  {customer ? 'Change' : 'Customer'}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Order Type Selector */}
          <View style={{ flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8, alignItems: 'center' }}>
            {([
              { key: 'dine_in' as OrderType, label: 'Dine-In', color: theme.orderDineIn },
              { key: 'takeaway' as OrderType, label: 'Takeaway', color: theme.orderTakeaway },
              { key: 'delivery' as OrderType, label: 'Delivery', color: theme.orderDelivery },
            ]).map(({ key, label, color }) => (
              <Pressable
                key={key}
                style={[
                  {
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: radius.md,
                    backgroundColor: theme.glassBg,
                    borderWidth: 1,
                    borderColor: theme.glassBorder,
                  },
                  orderType === key && { backgroundColor: color, borderColor: color },
                ]}
                onPress={() => {
                  setOrderType(key);
                  if (key === 'dine_in' && !selectedTable) {
                    setShowTablePicker(true);
                  }
                  if (key !== 'dine_in') {
                    setSelectedTable(null);
                  }
                }}
              >
                <Text
                  style={[
                    { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },
                    orderType === key && { color: theme.text },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}

            {/* Table selector for dine-in */}
            {orderType === 'dine_in' && (
              <Pressable
                style={{ marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm, backgroundColor: theme.orderDineIn + '22', borderWidth: 1, borderColor: theme.orderDineIn }}
                onPress={() => setShowTablePicker(true)}
              >
                <Text style={{ color: theme.orderDineIn, fontSize: 12, fontWeight: '700' }}>
                  {selectedTable ? `T${selectedTable.table_number}` : 'Select Table'}
                </Text>
              </Pressable>
            )}
          </View>

          {/* Search Bar */}
          <View style={{ paddingHorizontal: 12, marginBottom: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, paddingHorizontal: 12 }}>
              <Icon name="Search" size={16} color={theme.textSecondary} />
              <TextInput
                style={{ flex: 1, paddingHorizontal: 10, paddingVertical: 10, color: theme.text, fontSize: 14 }}
                placeholder="Search menu..."
                placeholderTextColor={theme.textSecondary}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
              />
              {searchQuery.length > 0 && (
                <Pressable style={{ padding: 4 }} onPress={() => setSearchQuery('')}>
                  <Icon name="X" size={16} color={theme.textSecondary} />
                </Pressable>
              )}
            </View>
          </View>

          {/* Category Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ maxHeight: 50, marginBottom: 4 }}
            contentContainerStyle={{ paddingHorizontal: 12, gap: 8, alignItems: 'center' }}
          >
            {allCategories.map((cat) => {
              const isActive = String(selectedCategory) === String(cat.id);
              return (
                <Pressable
                  key={String(cat.id)}
                  style={[
                    { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.full, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
                    isActive && { backgroundColor: theme.accent, borderColor: theme.accent },
                  ]}
                  onPress={() => setSelectedCategory(cat.id)}
                >
                  <Text style={[
                    { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },
                    isActive && { color: theme.text },
                  ]}>
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Error banner */}
          {error && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.error + '22', marginHorizontal: 12, marginBottom: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.sm }}>
              <Text style={{ color: theme.error, fontSize: 13, flex: 1 }}>{error}</Text>
              <Pressable onPress={fetchMenu}>
                <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '700', marginLeft: 12 }}>Retry</Text>
              </Pressable>
            </View>
          )}

          {/* Menu Grid */}
          <FlatList
            data={filteredItems}
            renderItem={renderMenuItem}
            keyExtractor={(item) => String(item.id)}
            numColumns={MENU_COLUMNS}
            key={`grid-${MENU_COLUMNS}`}
            contentContainerStyle={{ padding: 8, paddingBottom: 80 }}
            columnWrapperStyle={{ gap: 8 }}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
            }
            ListEmptyComponent={
              <View style={{ alignItems: 'center', paddingVertical: 48 }}>
                <Text style={{ color: theme.textSecondary, fontSize: 16, fontWeight: '600' }}>No items found</Text>
                <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>Try a different category or search term</Text>
              </View>
            }
          />

          {/* Cart Summary Bar (when cart hidden) */}
          {cartCount > 0 && !showCart && (
            <Pressable
              style={{ position: 'absolute', bottom: 70, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.accent, borderRadius: radius.lg, padding: 14, gap: 12 }}
              onPress={() => setShowCart(true)}
            >
              <View style={{ backgroundColor: theme.text, width: 26, height: 26, borderRadius: 13, justifyContent: 'center', alignItems: 'center' }}>
                <Text style={{ color: theme.accent, fontSize: 14, fontWeight: 'bold' }}>{cartCount}</Text>
              </View>
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600', flex: 1 }}>View Order</Text>
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>${grandTotal.toFixed(2)}</Text>
            </Pressable>
          )}

          {/* Cart Panel (Bottom Sheet) */}
          {showCart && (
            <View style={{ position: 'absolute', bottom: 70, left: 0, right: 0, backgroundColor: theme.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '50%', borderTopWidth: 1, borderColor: theme.glassBorder, paddingBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 16 }}>
              {/* Cart header */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                <Pressable onPress={() => setShowCart(false)}>
                  <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>Minimize</Text>
                </Pressable>
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: 'bold' }}>
                  Current Order ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                </Text>
                {cart.length > 0 && (
                  <Pressable onPress={clearCart}>
                    <Text style={{ color: theme.error, fontSize: 13, fontWeight: '600' }}>Clear</Text>
                  </Pressable>
                )}
              </View>

              {/* Cart items */}
              {cart.length === 0 ? (
                <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 15 }}>No items in order</Text>
                </View>
              ) : (
                <>
                  <ScrollView style={{ maxHeight: 200, paddingHorizontal: 16 }} showsVerticalScrollIndicator={false}>
                    {cart.map((item) => {
                      const modPrice = item.modifiers.reduce((s, m) => s + (m.price || 0), 0);
                      const lineTotal = (item.price + modPrice) * item.quantity;

                      return (
                        <View key={item.cartId} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                          <View style={{ flex: 1, marginRight: 12 }}>
                            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{item.name}</Text>
                            {item.modifiers.length > 0 && (
                              <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>
                                {item.modifiers.map((m) => m.name).join(', ')}
                              </Text>
                            )}
                            {item.specialInstructions ? (
                              <Text style={{ color: theme.warning, fontSize: 11, fontStyle: 'italic', marginTop: 2 }}>{item.specialInstructions}</Text>
                            ) : null}
                            <TextInput
                              style={{ color: theme.text, fontSize: 11, backgroundColor: theme.background, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, marginTop: 4, borderWidth: 1, borderColor: theme.border }}
                              placeholder="Special instructions..."
                              placeholderTextColor={theme.textMuted}
                              value={item.specialInstructions}
                              onChangeText={(text) => updateSpecialInstructions(item.cartId, text)}
                            />
                            <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600', marginTop: 4 }}>${lineTotal.toFixed(2)}</Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <Pressable
                              style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surfaceLight, justifyContent: 'center', alignItems: 'center' }}
                              onPress={() =>
                                item.quantity === 1
                                  ? removeItem(item.cartId)
                                  : decrementItem(item.cartId)
                              }
                            >
                              <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>-</Text>
                            </Pressable>
                            <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600', minWidth: 20, textAlign: 'center' }}>{item.quantity}</Text>
                            <Pressable
                              style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: theme.surfaceLight, justifyContent: 'center', alignItems: 'center' }}
                              onPress={() => incrementItem(item.cartId)}
                            >
                              <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>+</Text>
                            </Pressable>
                          </View>
                        </View>
                      );
                    })}
                  </ScrollView>

                  {/* Totals */}
                  <View style={{ paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>Subtotal</Text>
                      <Text style={{ color: theme.text, fontSize: 13 }}>${subtotal.toFixed(2)}</Text>
                    </View>
                    {discount && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ color: theme.success, fontSize: 13 }}>
                          Discount ({discount.type === 'percentage' ? `${discount.value}%` : `$${discount.value}`})
                        </Text>
                        <Text style={{ color: theme.success, fontSize: 13 }}>
                          -${discountAmount.toFixed(2)}
                        </Text>
                      </View>
                    )}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>Tax (10%)</Text>
                      <Text style={{ color: theme.text, fontSize: 13 }}>${tax.toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
                      <Text style={{ color: theme.text, fontSize: 18, fontWeight: 'bold' }}>Total</Text>
                      <Text style={{ color: theme.accent, fontSize: 18, fontWeight: 'bold' }}>${grandTotal.toFixed(2)}</Text>
                    </View>
                  </View>

                  {/* Action buttons */}
                  <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 12 }}>
                    <Pressable style={{ flex: 1, backgroundColor: theme.warning + '22', borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: theme.warning }} onPress={holdOrder}>
                      <Text style={{ color: theme.warning, fontSize: 15, fontWeight: '700' }}>Hold Order</Text>
                    </Pressable>
                    <Pressable style={{ flex: 2, backgroundColor: theme.accent, borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center' }} onPress={handlePay}>
                      <Text style={{ color: theme.text, fontSize: 16, fontWeight: 'bold' }}>Pay ${grandTotal.toFixed(2)}</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          )}
        </>
      )}

      {/* Modifier Selector Modal */}
      {modifierItem && (
        <ModifierSelector
          visible={showModifiers}
          itemName={modifierItem.name}
          groups={modifierItem.modifier_groups || []}
          onConfirm={handleModifierConfirm}
          onClose={() => {
            setShowModifiers(false);
            setModifierItem(null);
          }}
        />
      )}

      {/* Payment Sheet */}
      <PaymentSheet
        visible={showPayment}
        total={grandTotal}
        onClose={() => setShowPayment(false)}
        onPayment={handlePaymentComplete}
      />

      {/* Table Picker Modal */}
      <Modal
        visible={showTablePicker}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowTablePicker(false)}
      >
        <View style={{ flex: 1, backgroundColor: theme.background, padding: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: 'bold' }}>Select Table</Text>
            <Pressable onPress={() => setShowTablePicker(false)}>
              <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Close</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 4 }}>
            {tables.map((table) => {
              const isAvailable = table.status === 'available';
              const isOccupied = table.status === 'occupied';
              const isSelected = selectedTable?.id === table.id;
              return (
                <Pressable
                  key={table.id}
                  style={[
                    {
                      width: '22%',
                      aspectRatio: 1,
                      backgroundColor: theme.surface,
                      borderRadius: radius.lg,
                      borderWidth: 2,
                      justifyContent: 'center' as const,
                      alignItems: 'center' as const,
                      padding: 6,
                      borderColor: isSelected
                        ? theme.accent
                        : isAvailable
                        ? theme.success
                        : isOccupied
                        ? theme.error
                        : theme.border,
                    },
                    (!isAvailable && !isOccupied) && { opacity: 0.4 },
                  ]}
                  onPress={() => {
                    if (isAvailable || isOccupied) {
                      setSelectedTable(table);
                      setShowTablePicker(false);
                    }
                  }}
                  disabled={!isAvailable && !isOccupied}
                >
                  <Text style={{ color: theme.text, fontSize: 16, fontWeight: 'bold', marginBottom: 2 }}>T{table.table_number}</Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 10 }}>{table.capacity} seats</Text>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      marginTop: 4,
                      backgroundColor: isAvailable
                        ? theme.success
                        : isOccupied
                        ? theme.error
                        : theme.textSecondary,
                    }}
                  />
                </Pressable>
              );
            })}
            {tables.length === 0 && (
              <Text style={{ color: theme.textSecondary, fontSize: 14, textAlign: 'center', paddingVertical: 40, width: '100%' }}>No tables configured</Text>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Customer Search Modal */}
      <Modal
        visible={showCustomerSearch}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowCustomerSearch(false)}
      >
        <View style={{ flex: 1, backgroundColor: theme.background, padding: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: 'bold' }}>Find Customer</Text>
            <Pressable onPress={() => setShowCustomerSearch(false)}>
              <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            style={{ backgroundColor: theme.surface, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, color: theme.text, fontSize: 15, borderWidth: 1, borderColor: theme.border, marginBottom: 8 }}
            placeholder="Search by name or phone..."
            placeholderTextColor={theme.textSecondary}
            value={customerQuery}
            onChangeText={searchCustomers}
            autoFocus
          />
          {searchingCustomers && (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 16 }} />
          )}
          <FlatList
            data={customerResults}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ padding: 16 }}
            ListEmptyComponent={
              customerQuery.length >= 2 && !searchingCustomers ? (
                <Text style={{ color: theme.textSecondary, textAlign: 'center', paddingVertical: 24, fontSize: 14 }}>No customers found</Text>
              ) : null
            }
            renderItem={({ item: c }) => (
              <Pressable
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: theme.surface, borderRadius: radius.md, marginBottom: 8, borderWidth: 1, borderColor: theme.border }}
                onPress={() => {
                  setCustomer(c);
                  setShowCustomerSearch(false);
                  setCustomerQuery('');
                  setCustomerResults([]);
                }}
              >
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accentBg, justifyContent: 'center', alignItems: 'center' }}>
                  <Text style={{ color: theme.accent, fontSize: 16, fontWeight: 'bold' }}>{c.name.charAt(0)}</Text>
                </View>
                <View>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>{c.name}</Text>
                  {c.phone && <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2 }}>{c.phone}</Text>}
                </View>
                {c.loyalty_points != null && (
                  <Text style={{ color: theme.warning, fontSize: 12, fontWeight: '600', marginLeft: 'auto' }}>{c.loyalty_points} pts</Text>
                )}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// Styles moved to inline for theme support — no StyleSheet needed
