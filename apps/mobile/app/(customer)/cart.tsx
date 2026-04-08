import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  SafeAreaView,
  TextInput,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, runOnJS } from 'react-native-reanimated';
import axios from 'axios';
import { config } from '@/lib/config';
import { useCart, type CartItem, type OrderType, type TipSelection } from '@/contexts/CustomerCartContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { Icon } from '@/components/ui/Icon';

const ORDER_TYPES: Array<{ key: OrderType; label: string; icon: string }> = [
  { key: 'pickup', label: 'Pickup', icon: '\uD83C\uDFEA' },
  { key: 'delivery', label: 'Delivery', icon: '\uD83D\uDE97' },
  { key: 'dine_in', label: 'Dine-in', icon: '\uD83C\uDF7D' },
];

const TIP_PRESETS = [
  { label: 'No Tip', value: 0 },
  { label: '10%', value: 10 },
  { label: '15%', value: 15 },
  { label: '20%', value: 20 },
];

// ─── Swipeable Cart Item ─────────────────────────────────────────────────────

function SwipeableCartItem({
  item,
  sym,
  onUpdateQty,
  onRemove,
}: {
  item: CartItem;
  sym: string;
  onUpdateQty: (id: number, delta: number) => void;
  onRemove: (id: number) => void;
}) {
  const theme = useTheme();
  const translateX = useSharedValue(0);

  const swipeGesture = Gesture.Pan()
    .onUpdate(event => {
      if (event.translationX < 0) {
        translateX.value = Math.max(event.translationX, -120);
      }
    })
    .onEnd(event => {
      if (event.translationX < -80) {
        translateX.value = withTiming(-120);
      } else {
        translateX.value = withTiming(0);
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const modifierText = item.modifiers.map(m => m.name).join(', ');
  const modifierTotal = item.modifiers.reduce((sum, m) => sum + m.price_adjustment, 0);
  const itemTotal = (item.price + modifierTotal) * item.quantity;

  return (
    <View style={styles.swipeContainer}>
      {/* Delete background */}
      <Pressable
        style={[styles.deleteBackground, { backgroundColor: theme.error }]}
        onPress={() => onRemove(item.id)}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="Trash2" size={16} color="#fff" />
          <Text style={styles.deleteText}>Remove</Text>
        </View>
      </Pressable>

      <GestureDetector gesture={swipeGesture}>
        <Animated.View style={[styles.cartItem, { backgroundColor: theme.surface, borderColor: theme.border }, animatedStyle]}>
          {/* Thumbnail */}
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={styles.cartItemImage} />
          ) : (
            <View style={[styles.cartItemImagePlaceholder, { backgroundColor: theme.surface }]}>
              <Text style={[styles.cartItemImageLetter, { color: theme.accent }]}>{item.name.charAt(0)}</Text>
            </View>
          )}

          {/* Info */}
          <View style={styles.cartItemInfo}>
            <Text style={[styles.cartItemName, { color: theme.text }]} numberOfLines={1}>{item.name}</Text>
            {modifierText ? (
              <Text style={[styles.cartItemMods, { color: theme.textSecondary }]} numberOfLines={1}>{modifierText}</Text>
            ) : null}
            {item.special_instructions ? (
              <Text style={[styles.cartItemInstructions, { color: theme.textMuted }]} numberOfLines={1}>
                <Icon name="PenLine" size={11} color={theme.textMuted} /> {item.special_instructions}
              </Text>
            ) : null}
            <Text style={[styles.cartItemTotal, { color: theme.accent }]}>
              {sym}{itemTotal.toFixed(2)}
            </Text>
          </View>

          {/* Quantity Controls */}
          <View style={styles.qtyControls}>
            <Pressable
              style={[styles.qtyBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => onUpdateQty(item.id, -1)}
            >
              <Text style={styles.qtyBtnText}>{'\u2212'}</Text>
            </Pressable>
            <Text style={[styles.qtyText, { color: theme.text }]}>{item.quantity}</Text>
            <Pressable
              style={[styles.qtyBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
              onPress={() => onUpdateQty(item.id, 1)}
            >
              <Text style={styles.qtyBtnText}>+</Text>
            </Pressable>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export default function CustomerCartScreen() {
  const router = useRouter();
  const theme = useTheme();
  const {
    items,
    orderType,
    deliveryAddress,
    tableNumber,
    promoCode,
    promoDiscount,
    orderInstructions,
    tip,
    deliveryFee,
    subtotal,
    taxAmount,
    tipAmount,
    total,
    itemCount,
    updateQuantity,
    removeItem,
    clearCart,
    setOrderType,
    setDeliveryAddress,
    setTableNumber,
    setPromoCode,
    applyPromoDiscount,
    setOrderInstructions,
    setTip,
  } = useCart();

  const [promoInput, setPromoInput] = useState(promoCode);
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [customTipInput, setCustomTipInput] = useState('');
  const [showCustomTip, setShowCustomTip] = useState(false);

  const sym = '$';

  // ─── Promo Code ────────────────────────────────────────────────────────

  const handleApplyPromo = useCallback(async () => {
    if (!promoInput.trim()) return;
    setApplyingPromo(true);
    setPromoError('');
    try {
      const res = await axios.post(
        `${config.apiUrl}/public/promo/validate`,
        { code: promoInput.trim(), subtotal },
        { timeout: config.requestTimeoutMs }
      );
      setPromoCode(promoInput.trim());
      applyPromoDiscount(res.data.discount || 0);
    } catch (err: any) {
      setPromoError(err.response?.data?.error || 'Invalid promo code');
    } finally {
      setApplyingPromo(false);
    }
  }, [promoInput, subtotal, setPromoCode, applyPromoDiscount]);

  // ─── Empty State ───────────────────────────────────────────────────────

  if (items.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Your Cart</Text>
        </View>
        <View style={styles.emptyState}>
          <Icon name="ShoppingCart" size={64} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Your cart is empty</Text>
          <Text style={[styles.emptySubtext, { color: theme.textMuted }]}>Browse the menu and add items to get started</Text>
          <Pressable
            style={[styles.browseBtn, { backgroundColor: theme.accent }]}
            onPress={() => router.push('/(customer)/menu')}
          >
            <Text style={styles.browseBtnText}>Browse Menu</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────

  return (
    <GestureHandlerRootView style={[styles.container, { backgroundColor: theme.background }]}>
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <FlatList
          data={items}
          keyExtractor={item => String(item.id)}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.headerRow}>
                <Text style={[styles.title, { color: theme.text }]}>Your Cart</Text>
                <Pressable onPress={() => {
                  Alert.alert('Clear Cart', 'Remove all items?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Clear', style: 'destructive', onPress: clearCart },
                  ]);
                }}>
                  <Text style={[styles.clearText, { color: theme.error }]}>Clear All</Text>
                </Pressable>
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <SwipeableCartItem
              item={item}
              sym={sym}
              onUpdateQty={updateQuantity}
              onRemove={removeItem}
            />
          )}
          contentContainerStyle={[styles.list, { paddingBottom: 80 }]}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            <View style={styles.footer}>
              {/* Order Type */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Order Type</Text>
                <View style={styles.orderTypeRow}>
                  {ORDER_TYPES.map(ot => (
                    <Pressable
                      key={ot.key}
                      style={[
                        styles.orderTypeBtn,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                        orderType === ot.key && { borderColor: theme.accent, backgroundColor: theme.accentBg },
                      ]}
                      onPress={() => setOrderType(ot.key)}
                    >
                      <Text style={styles.orderTypeIcon}>{ot.icon}</Text>
                      <Text
                        style={[
                          styles.orderTypeLabel,
                          { color: theme.textMuted },
                          orderType === ot.key && { color: theme.accent },
                        ]}
                      >
                        {ot.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Delivery Address */}
              {orderType === 'delivery' && (
                <View style={styles.section}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>Delivery Address</Text>
                  <TextInput
                    style={[styles.textInput, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                    placeholder="Enter delivery address"
                    placeholderTextColor={theme.textMuted}
                    value={deliveryAddress}
                    onChangeText={setDeliveryAddress}
                  />
                </View>
              )}

              {/* Table Number */}
              {orderType === 'dine_in' && (
                <View style={styles.section}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>Table Number</Text>
                  <TextInput
                    style={[styles.textInput, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                    placeholder="Enter table number or scan QR"
                    placeholderTextColor={theme.textMuted}
                    value={tableNumber}
                    onChangeText={setTableNumber}
                    keyboardType="number-pad"
                  />
                </View>
              )}

              {/* Promo Code */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Promo Code</Text>
                <View style={styles.promoRow}>
                  <TextInput
                    style={[styles.textInput, styles.promoInput, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                    placeholder="Enter code"
                    placeholderTextColor={theme.textMuted}
                    value={promoInput}
                    onChangeText={setPromoInput}
                    autoCapitalize="characters"
                  />
                  <Pressable
                    style={[styles.promoApplyBtn, { backgroundColor: theme.accent }, applyingPromo && styles.promoApplyBtnDisabled]}
                    onPress={handleApplyPromo}
                    disabled={applyingPromo}
                  >
                    {applyingPromo ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.promoApplyText}>Apply</Text>
                    )}
                  </Pressable>
                </View>
                {promoError ? <Text style={[styles.promoError, { color: theme.error }]}>{promoError}</Text> : null}
                {promoDiscount > 0 && (
                  <Text style={[styles.promoSuccess, { color: theme.success }]}>
                    <Icon name="Check" size={13} color={theme.success} /> Discount applied: -{sym}{promoDiscount.toFixed(2)}
                  </Text>
                )}
              </View>

              {/* Special Instructions */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Order Instructions</Text>
                <TextInput
                  style={[styles.textInput, styles.multilineInput, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                  placeholder="Any special requests for the entire order?"
                  placeholderTextColor={theme.textMuted}
                  value={orderInstructions}
                  onChangeText={setOrderInstructions}
                  multiline
                  maxLength={300}
                />
              </View>

              {/* Tip */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Tip (Optional)</Text>
                <View style={styles.tipRow}>
                  {TIP_PRESETS.map(preset => (
                    <Pressable
                      key={preset.value}
                      style={[
                        styles.tipBtn,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                        tip.type === 'percent' && tip.value === preset.value && { borderColor: theme.accent, backgroundColor: theme.accentBg },
                      ]}
                      onPress={() => {
                        setTip({ type: 'percent', value: preset.value });
                        setShowCustomTip(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.tipBtnText,
                          { color: theme.textMuted },
                          tip.type === 'percent' && tip.value === preset.value && { color: theme.accent },
                        ]}
                      >
                        {preset.label}
                      </Text>
                      {preset.value > 0 && (
                        <Text style={[styles.tipAmount, { color: theme.textMuted }]}>
                          {sym}{(subtotal * preset.value / 100).toFixed(2)}
                        </Text>
                      )}
                    </Pressable>
                  ))}
                  <Pressable
                    style={[
                      styles.tipBtn,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                      showCustomTip && { borderColor: theme.accent, backgroundColor: theme.accentBg },
                    ]}
                    onPress={() => setShowCustomTip(true)}
                  >
                    <Text style={[styles.tipBtnText, { color: theme.textMuted }, showCustomTip && { color: theme.accent }]}>
                      Custom
                    </Text>
                  </Pressable>
                </View>
                {showCustomTip && (
                  <View style={[styles.customTipRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <Text style={[styles.customTipSymbol, { color: theme.text }]}>{sym}</Text>
                    <TextInput
                      style={[styles.customTipInput, { color: theme.text }]}
                      placeholder="0.00"
                      placeholderTextColor={theme.textMuted}
                      value={customTipInput}
                      onChangeText={val => {
                        setCustomTipInput(val);
                        const num = parseFloat(val) || 0;
                        setTip({ type: 'custom', value: num });
                      }}
                      keyboardType="decimal-pad"
                    />
                  </View>
                )}
              </View>

              {/* Order Summary */}
              <View style={[styles.summary, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.summaryTitle, { color: theme.text }]}>Order Summary</Text>
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Subtotal ({itemCount} items)</Text>
                  <Text style={[styles.summaryValue, { color: theme.text }]}>{sym}{subtotal.toFixed(2)}</Text>
                </View>
                {deliveryFee > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Delivery Fee</Text>
                    <Text style={[styles.summaryValue, { color: theme.text }]}>{sym}{deliveryFee.toFixed(2)}</Text>
                  </View>
                )}
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Tax</Text>
                  <Text style={[styles.summaryValue, { color: theme.text }]}>{sym}{taxAmount.toFixed(2)}</Text>
                </View>
                {promoDiscount > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Discount</Text>
                    <Text style={[styles.summaryValue, { color: theme.success }]}>
                      -{sym}{promoDiscount.toFixed(2)}
                    </Text>
                  </View>
                )}
                {tipAmount > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>Tip</Text>
                    <Text style={[styles.summaryValue, { color: theme.text }]}>{sym}{tipAmount.toFixed(2)}</Text>
                  </View>
                )}
                <View style={[styles.summaryRow, styles.totalRow, { borderTopColor: theme.border }]}>
                  <Text style={[styles.totalLabel, { color: theme.text }]}>Total</Text>
                  <Text style={[styles.totalValue, { color: theme.accent }]}>{sym}{total.toFixed(2)}</Text>
                </View>
              </View>

              {/* Place Order */}
              <Pressable
                style={[styles.placeOrderBtn, { backgroundColor: theme.accent, shadowColor: theme.accent }]}
                onPress={() => router.push('/(customer)/checkout')}
              >
                <Text style={styles.placeOrderText}>
                  Continue to Checkout {'\u2014'} {sym}{total.toFixed(2)}
                </Text>
              </Pressable>
            </View>
          }
        />
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },

  // Header
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '800' },
  clearText: { fontSize: 14, fontWeight: '600' },

  // Empty
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl },
  emptyTitle: { fontSize: 22, fontWeight: '800', marginTop: spacing.lg },
  emptySubtext: { fontSize: 15, marginTop: spacing.sm, textAlign: 'center' },
  browseBtn: {
    paddingHorizontal: 28, paddingVertical: 14,
    borderRadius: radius.md, marginTop: spacing.xl,
  },
  browseBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // List
  list: { paddingHorizontal: spacing.lg },

  // Swipeable Item
  swipeContainer: { marginBottom: spacing.md, borderRadius: radius.lg, overflow: 'hidden' },
  deleteBackground: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: spacing.xl,
    borderRadius: radius.lg,
  },
  deleteText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  cartItem: {
    flexDirection: 'row',
    borderRadius: radius.lg,
    padding: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
  },
  cartItemImage: { width: 60, height: 60, borderRadius: radius.md },
  cartItemImagePlaceholder: {
    width: 60, height: 60, borderRadius: radius.md,
    justifyContent: 'center', alignItems: 'center',
  },
  cartItemImageLetter: { fontSize: 24, fontWeight: '800' },
  cartItemInfo: { flex: 1, marginLeft: spacing.md },
  cartItemName: { fontSize: 15, fontWeight: '700' },
  cartItemMods: { fontSize: 12, marginTop: 2 },
  cartItemInstructions: { fontSize: 11, marginTop: 2, fontStyle: 'italic' },
  cartItemTotal: { fontSize: 15, fontWeight: '700', marginTop: spacing.xs },

  // Quantity
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: {
    width: 32, height: 32, borderRadius: radius.md,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1,
  },
  qtyBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  qtyText: { fontSize: 16, fontWeight: '700', minWidth: 20, textAlign: 'center' },

  // Footer sections
  footer: { gap: 0 },
  section: { marginTop: spacing.xl },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: spacing.md },

  // Order Type
  orderTypeRow: { flexDirection: 'row', gap: spacing.sm },
  orderTypeBtn: {
    flex: 1, paddingVertical: 14,
    borderRadius: radius.md, alignItems: 'center', borderWidth: 1.5,
  },
  orderTypeIcon: { fontSize: 24, marginBottom: spacing.xs },
  orderTypeLabel: { fontSize: 13, fontWeight: '600' },

  // Text Inputs
  textInput: {
    borderRadius: radius.md, padding: 14,
    fontSize: 15, borderWidth: 1,
  },
  multilineInput: { minHeight: 60, textAlignVertical: 'top' },

  // Promo
  promoRow: { flexDirection: 'row', gap: spacing.md },
  promoInput: { flex: 1 },
  promoApplyBtn: {
    paddingHorizontal: spacing.xl, borderRadius: radius.md,
    justifyContent: 'center',
  },
  promoApplyBtnDisabled: { opacity: 0.6 },
  promoApplyText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  promoError: { fontSize: 12, marginTop: 6 },
  promoSuccess: { fontSize: 13, fontWeight: '600', marginTop: 6 },

  // Tip
  tipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tipBtn: {
    paddingVertical: 10, paddingHorizontal: 14,
    borderRadius: radius.md, alignItems: 'center', borderWidth: 1.5,
    minWidth: 60,
  },
  tipBtnText: { fontSize: 13, fontWeight: '600' },
  tipAmount: { fontSize: 11, marginTop: 2 },
  customTipRow: {
    flexDirection: 'row', alignItems: 'center', marginTop: spacing.md,
    borderRadius: radius.md, paddingHorizontal: 14,
    borderWidth: 1,
  },
  customTipSymbol: { fontSize: 18, fontWeight: '700', marginRight: spacing.xs },
  customTipInput: { flex: 1, fontSize: 18, paddingVertical: spacing.md },

  // Summary
  summary: {
    marginTop: spacing.xxl, borderRadius: radius.lg,
    padding: 18, borderWidth: 1,
  },
  summaryTitle: { fontSize: 17, fontWeight: '700', marginBottom: spacing.md },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  summaryLabel: { fontSize: 14 },
  summaryValue: { fontSize: 14, fontWeight: '600' },
  totalRow: {
    borderTopWidth: 1, paddingTop: 10, marginTop: spacing.xs, marginBottom: 0,
  },
  totalLabel: { fontSize: 18, fontWeight: '800' },
  totalValue: { fontSize: 20, fontWeight: '800' },

  // Place Order
  placeOrderBtn: {
    borderRadius: radius.lg, paddingVertical: 18,
    alignItems: 'center', marginTop: spacing.xl,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  placeOrderText: { color: '#fff', fontSize: 17, fontWeight: '800' },
});
