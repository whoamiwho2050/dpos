import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  FlatList,
  TextInput,
  Modal,
  StyleSheet,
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
const COLORS = {
  background: '#1a1a2e',
  card: '#16213e',
  cardLight: '#1e2a47',
  accent: '#6c63ff',
  accentLight: '#8b83ff',
  text: '#ffffff',
  textSecondary: '#8888aa',
  success: '#00c853',
  warning: '#ffa726',
  error: '#ef5350',
  border: '#2d2d44',
  dinein: '#6c63ff',
  takeaway: '#ffa726',
  delivery: '#00c853',
};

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
  const api = useApi();
  const router = useRouter();
  const { isOnline } = useSync();
  const { user } = useAuth();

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

      if (catsRes.data && Array.isArray(catsRes.data)) {
        setCategories(catsRes.data);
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
      return (
        <Pressable
          style={({ pressed }) => [
            styles.menuCard,
            isUnavailable && styles.menuCardUnavailable,
            pressed && !isUnavailable && styles.menuCardPressed,
          ]}
          onPress={() => handleItemPress(item)}
          disabled={isUnavailable}
        >
          {/* Image or placeholder */}
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={styles.menuImage} />
          ) : (
            <View style={styles.menuImagePlaceholder}>
              <Text style={styles.menuImageText}>{item.name.charAt(0).toUpperCase()}</Text>
            </View>
          )}

          {/* 86'd badge */}
          {item.is_86d && (
            <View style={styles.badge86}>
              <Text style={styles.badge86Text}>86'd</Text>
            </View>
          )}

          <Text style={styles.menuItemName} numberOfLines={2}>
            {item.name}
          </Text>

          {/* Dietary tags */}
          {item.dietary_tags && item.dietary_tags.length > 0 && (
            <View style={styles.dietaryRow}>
              {item.dietary_tags.slice(0, 3).map((tag) => (
                <View key={tag} style={styles.dietaryTag}>
                  <Text style={styles.dietaryTagText}>{tag}</Text>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.menuItemPrice}>${item.price.toFixed(2)}</Text>
        </Pressable>
      );
    },
    [handleItemPress]
  );

  // --------------------------------------------------
  // Loading / Error states
  // --------------------------------------------------
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading menu...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // --------------------------------------------------
  // Main render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      {!isOnline && <OfflineBanner />}

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>POS</Text>
        <View style={styles.headerRight}>
          {customer && (
            <View style={styles.customerChip}>
              <Text style={styles.customerChipText}>{customer.name}</Text>
              <Pressable onPress={() => setCustomer(null)}>
                <Text style={styles.customerRemove}>x</Text>
              </Pressable>
            </View>
          )}
          <Pressable style={styles.customerBtn} onPress={() => setShowCustomerSearch(true)}>
            <Text style={styles.customerBtnText}>
              {customer ? 'Change' : 'Customer'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Order Type Selector */}
      <View style={styles.orderTypeBar}>
        {([
          { key: 'dine_in' as OrderType, label: 'Dine-In', color: COLORS.dinein },
          { key: 'takeaway' as OrderType, label: 'Takeaway', color: COLORS.takeaway },
          { key: 'delivery' as OrderType, label: 'Delivery', color: COLORS.delivery },
        ]).map(({ key, label, color }) => (
          <Pressable
            key={key}
            style={[
              styles.orderTypeTab,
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
              style={[styles.orderTypeText, orderType === key && styles.orderTypeTextActive]}
            >
              {label}
            </Text>
          </Pressable>
        ))}

        {/* Table selector for dine-in */}
        {orderType === 'dine_in' && (
          <Pressable
            style={styles.tableSelector}
            onPress={() => setShowTablePicker(true)}
          >
            <Text style={styles.tableSelectorText}>
              {selectedTable ? `T${selectedTable.table_number}` : 'Select Table'}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search menu..."
          placeholderTextColor={COLORS.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <Pressable style={styles.searchClear} onPress={() => setSearchQuery('')}>
            <Text style={styles.searchClearText}>X</Text>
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
        {allCategories.map((cat) => {
          const isActive = String(selectedCategory) === String(cat.id);
          return (
            <Pressable
              key={String(cat.id)}
              style={[styles.categoryTab, isActive && styles.categoryTabActive]}
              onPress={() => setSelectedCategory(cat.id)}
            >
              <Text style={[styles.categoryText, isActive && styles.categoryTextActive]}>
                {cat.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Error banner */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchMenu}>
            <Text style={styles.errorRetry}>Retry</Text>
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
        contentContainerStyle={styles.menuGrid}
        columnWrapperStyle={styles.menuRow}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyMenu}>
            <Text style={styles.emptyMenuTitle}>No items found</Text>
            <Text style={styles.emptyMenuSub}>Try a different category or search term</Text>
          </View>
        }
      />

      {/* Cart Summary Bar (when cart hidden) */}
      {cartCount > 0 && !showCart && (
        <Pressable style={styles.cartSummaryBar} onPress={() => setShowCart(true)}>
          <View style={styles.cartBadge}>
            <Text style={styles.cartBadgeText}>{cartCount}</Text>
          </View>
          <Text style={styles.cartSummaryText}>View Order</Text>
          <Text style={styles.cartSummaryTotal}>${grandTotal.toFixed(2)}</Text>
        </Pressable>
      )}

      {/* Cart Panel (Bottom Sheet) */}
      {showCart && (
        <View style={styles.cartPanel}>
          {/* Cart header */}
          <View style={styles.cartHeader}>
            <Pressable onPress={() => setShowCart(false)}>
              <Text style={styles.cartMinimize}>Minimize</Text>
            </Pressable>
            <Text style={styles.cartTitle}>
              Current Order ({cartCount} {cartCount === 1 ? 'item' : 'items'})
            </Text>
            {cart.length > 0 && (
              <Pressable onPress={clearCart}>
                <Text style={styles.cartClearText}>Clear</Text>
              </Pressable>
            )}
          </View>

          {/* Cart items */}
          {cart.length === 0 ? (
            <View style={styles.cartEmpty}>
              <Text style={styles.cartEmptyText}>No items in order</Text>
            </View>
          ) : (
            <>
              <ScrollView style={styles.cartItemList} showsVerticalScrollIndicator={false}>
                {cart.map((item) => {
                  const modPrice = item.modifiers.reduce((s, m) => s + (m.price || 0), 0);
                  const lineTotal = (item.price + modPrice) * item.quantity;

                  return (
                    <View key={item.cartId} style={styles.cartItemRow}>
                      <View style={styles.cartItemInfo}>
                        <Text style={styles.cartItemName}>{item.name}</Text>
                        {item.modifiers.length > 0 && (
                          <Text style={styles.cartItemMods}>
                            {item.modifiers.map((m) => m.name).join(', ')}
                          </Text>
                        )}
                        {item.specialInstructions ? (
                          <Text style={styles.cartItemNotes}>{item.specialInstructions}</Text>
                        ) : null}
                        <TextInput
                          style={styles.instructionsInput}
                          placeholder="Special instructions..."
                          placeholderTextColor="#555"
                          value={item.specialInstructions}
                          onChangeText={(text) => updateSpecialInstructions(item.cartId, text)}
                        />
                        <Text style={styles.cartItemPrice}>${lineTotal.toFixed(2)}</Text>
                      </View>
                      <View style={styles.cartQtyControls}>
                        <Pressable
                          style={styles.cartQtyBtn}
                          onPress={() =>
                            item.quantity === 1
                              ? removeItem(item.cartId)
                              : decrementItem(item.cartId)
                          }
                        >
                          <Text style={styles.cartQtyBtnText}>-</Text>
                        </Pressable>
                        <Text style={styles.cartQtyText}>{item.quantity}</Text>
                        <Pressable
                          style={styles.cartQtyBtn}
                          onPress={() => incrementItem(item.cartId)}
                        >
                          <Text style={styles.cartQtyBtnText}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              {/* Totals */}
              <View style={styles.cartTotals}>
                <View style={styles.cartTotalRow}>
                  <Text style={styles.cartTotalLabel}>Subtotal</Text>
                  <Text style={styles.cartTotalValue}>${subtotal.toFixed(2)}</Text>
                </View>
                {discount && (
                  <View style={styles.cartTotalRow}>
                    <Text style={[styles.cartTotalLabel, { color: COLORS.success }]}>
                      Discount ({discount.type === 'percentage' ? `${discount.value}%` : `$${discount.value}`})
                    </Text>
                    <Text style={[styles.cartTotalValue, { color: COLORS.success }]}>
                      -${discountAmount.toFixed(2)}
                    </Text>
                  </View>
                )}
                <View style={styles.cartTotalRow}>
                  <Text style={styles.cartTotalLabel}>Tax (10%)</Text>
                  <Text style={styles.cartTotalValue}>${tax.toFixed(2)}</Text>
                </View>
                <View style={[styles.cartTotalRow, styles.cartGrandTotalRow]}>
                  <Text style={styles.cartGrandTotalLabel}>Total</Text>
                  <Text style={styles.cartGrandTotalValue}>${grandTotal.toFixed(2)}</Text>
                </View>
              </View>

              {/* Action buttons */}
              <View style={styles.cartActions}>
                <Pressable style={styles.holdButton} onPress={holdOrder}>
                  <Text style={styles.holdButtonText}>Hold Order</Text>
                </Pressable>
                <Pressable style={styles.payButton} onPress={handlePay}>
                  <Text style={styles.payButtonText}>Pay ${grandTotal.toFixed(2)}</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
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
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Table</Text>
            <Pressable onPress={() => setShowTablePicker(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.tableGrid}>
            {tables.map((table) => {
              const isAvailable = table.status === 'available';
              const isOccupied = table.status === 'occupied';
              const isSelected = selectedTable?.id === table.id;
              return (
                <Pressable
                  key={table.id}
                  style={[
                    styles.tableCell,
                    {
                      borderColor: isSelected
                        ? COLORS.accent
                        : isAvailable
                        ? COLORS.success
                        : isOccupied
                        ? COLORS.error
                        : COLORS.border,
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
                  <Text style={styles.tableCellNumber}>T{table.table_number}</Text>
                  <Text style={styles.tableCellCapacity}>{table.capacity} seats</Text>
                  <View
                    style={[
                      styles.tableCellDot,
                      {
                        backgroundColor: isAvailable
                          ? COLORS.success
                          : isOccupied
                          ? COLORS.error
                          : COLORS.textSecondary,
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
            {tables.length === 0 && (
              <Text style={styles.noTablesText}>No tables configured</Text>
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
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Find Customer</Text>
            <Pressable onPress={() => setShowCustomerSearch(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            style={styles.customerSearchInput}
            placeholder="Search by name or phone..."
            placeholderTextColor={COLORS.textSecondary}
            value={customerQuery}
            onChangeText={searchCustomers}
            autoFocus
          />
          {searchingCustomers && (
            <ActivityIndicator color={COLORS.accent} style={{ marginTop: 16 }} />
          )}
          <FlatList
            data={customerResults}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ padding: 16 }}
            ListEmptyComponent={
              customerQuery.length >= 2 && !searchingCustomers ? (
                <Text style={styles.noResultsText}>No customers found</Text>
              ) : null
            }
            renderItem={({ item: c }) => (
              <Pressable
                style={styles.customerRow}
                onPress={() => {
                  setCustomer(c);
                  setShowCustomerSearch(false);
                  setCustomerQuery('');
                  setCustomerResults([]);
                }}
              >
                <View style={styles.customerAvatar}>
                  <Text style={styles.customerAvatarText}>{c.name.charAt(0)}</Text>
                </View>
                <View>
                  <Text style={styles.customerRowName}>{c.name}</Text>
                  {c.phone && <Text style={styles.customerRowPhone}>{c.phone}</Text>}
                </View>
                {c.loyalty_points != null && (
                  <Text style={styles.customerPoints}>{c.loyalty_points} pts</Text>
                )}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: 'bold',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accent + '33',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 6,
  },
  customerChipText: {
    color: COLORS.accentLight,
    fontSize: 12,
    fontWeight: '600',
  },
  customerRemove: {
    color: COLORS.error,
    fontSize: 14,
    fontWeight: 'bold',
  },
  customerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  customerBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  // Order type
  orderTypeBar: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 8,
    alignItems: 'center',
  },
  orderTypeTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  orderTypeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  orderTypeTextActive: {
    color: COLORS.text,
  },
  tableSelector: {
    marginLeft: 'auto',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.dinein + '22',
    borderWidth: 1,
    borderColor: COLORS.dinein,
  },
  tableSelectorText: {
    color: COLORS.dinein,
    fontSize: 12,
    fontWeight: '700',
  },
  // Search
  searchBar: {
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  searchInput: {
    backgroundColor: COLORS.card,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchClear: {
    position: 'absolute',
    right: 24,
    top: 10,
    padding: 4,
  },
  searchClearText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: 'bold',
  },
  // Category bar
  categoryBar: {
    maxHeight: 46,
    marginBottom: 4,
  },
  categoryContent: {
    paddingHorizontal: 12,
    gap: 8,
  },
  categoryTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  categoryTabActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  categoryText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  categoryTextActive: {
    color: COLORS.text,
  },
  // Error
  errorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.error + '22',
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 13,
    flex: 1,
  },
  errorRetry: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 12,
  },
  // Menu grid
  menuGrid: {
    padding: 8,
    paddingBottom: 100,
  },
  menuRow: {
    gap: 8,
  },
  menuCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  menuCardUnavailable: {
    opacity: 0.35,
  },
  menuCardPressed: {
    backgroundColor: COLORS.cardLight,
    borderColor: COLORS.accent,
  },
  menuImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginBottom: 8,
    backgroundColor: COLORS.border,
  },
  menuImagePlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  menuImageText: {
    color: COLORS.accent,
    fontSize: 22,
    fontWeight: 'bold',
  },
  badge86: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: COLORS.error,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badge86Text: {
    color: COLORS.text,
    fontSize: 9,
    fontWeight: '800',
  },
  menuItemName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 4,
  },
  dietaryRow: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 4,
  },
  dietaryTag: {
    backgroundColor: COLORS.success + '22',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  dietaryTagText: {
    color: COLORS.success,
    fontSize: 9,
    fontWeight: '600',
  },
  menuItemPrice: {
    color: COLORS.accent,
    fontSize: 15,
    fontWeight: 'bold',
  },
  emptyMenu: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyMenuTitle: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptyMenuSub: {
    color: '#555',
    fontSize: 13,
    marginTop: 4,
  },
  // Cart summary bar
  cartSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accent,
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  cartBadge: {
    backgroundColor: COLORS.text,
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartBadgeText: {
    color: COLORS.accent,
    fontSize: 14,
    fontWeight: 'bold',
  },
  cartSummaryText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  cartSummaryTotal: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  // Cart Panel
  cartPanel: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '65%',
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingBottom: 16,
  },
  cartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  cartMinimize: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
  },
  cartTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: 'bold',
  },
  cartClearText: {
    color: COLORS.error,
    fontSize: 13,
    fontWeight: '600',
  },
  cartEmpty: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  cartEmptyText: {
    color: COLORS.textSecondary,
    fontSize: 15,
  },
  cartItemList: {
    maxHeight: 200,
    paddingHorizontal: 16,
  },
  cartItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  cartItemInfo: {
    flex: 1,
    marginRight: 12,
  },
  cartItemName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  cartItemMods: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  cartItemNotes: {
    color: COLORS.warning,
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
  },
  instructionsInput: {
    color: COLORS.text,
    fontSize: 11,
    backgroundColor: COLORS.background,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cartItemPrice: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  cartQtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cartQtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartQtyBtnText: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  cartQtyText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '600',
    minWidth: 20,
    textAlign: 'center',
  },
  // Totals
  cartTotals: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  cartTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  cartTotalLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  cartTotalValue: {
    color: COLORS.text,
    fontSize: 13,
  },
  cartGrandTotalRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  cartGrandTotalLabel: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  cartGrandTotalValue: {
    color: COLORS.accent,
    fontSize: 18,
    fontWeight: 'bold',
  },
  // Cart action buttons
  cartActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 12,
  },
  holdButton: {
    flex: 1,
    backgroundColor: COLORS.warning + '22',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  holdButtonText: {
    color: COLORS.warning,
    fontSize: 15,
    fontWeight: '700',
  },
  payButton: {
    flex: 2,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  payButtonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: 'bold',
  },
  // Modals
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: 'bold',
  },
  modalClose: {
    color: COLORS.accent,
    fontSize: 16,
    fontWeight: '600',
  },
  // Table picker grid
  tableGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    padding: 4,
  },
  tableCell: {
    width: '22%',
    aspectRatio: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 6,
  },
  tableCellNumber: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  tableCellCapacity: {
    color: COLORS.textSecondary,
    fontSize: 10,
  },
  tableCellDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 4,
  },
  noTablesText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 40,
    width: '100%',
  },
  // Customer search
  customerSearchInput: {
    backgroundColor: COLORS.card,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 8,
  },
  noResultsText: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: 24,
    fontSize: 14,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: COLORS.card,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  customerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent + '33',
    justifyContent: 'center',
    alignItems: 'center',
  },
  customerAvatarText: {
    color: COLORS.accent,
    fontSize: 16,
    fontWeight: 'bold',
  },
  customerRowName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '600',
  },
  customerRowPhone: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  customerPoints: {
    color: COLORS.warning,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 'auto',
  },
});
