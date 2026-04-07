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

// ─── Theme ───────────────────────────────────────────────────────────────────

const T = {
  bg: '#0f0f23',
  surface: '#1a1a3e',
  card: '#1e1e42',
  accent: '#6c63ff',
  border: '#2a2a52',
  text: '#ffffff',
  textSecondary: '#b0b0cc',
  textMuted: '#8888aa',
  success: '#00c853',
  error: '#ff4757',
  warning: '#ffb300',
};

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
        style={styles.deleteBackground}
        onPress={() => onRemove(item.id)}
      >
        <Text style={styles.deleteText}>{'\uD83D\uDDD1'} Remove</Text>
      </Pressable>

      <GestureDetector gesture={swipeGesture}>
        <Animated.View style={[styles.cartItem, animatedStyle]}>
          {/* Thumbnail */}
          {item.image_url ? (
            <Image source={{ uri: item.image_url }} style={styles.cartItemImage} />
          ) : (
            <View style={styles.cartItemImagePlaceholder}>
              <Text style={styles.cartItemImageLetter}>{item.name.charAt(0)}</Text>
            </View>
          )}

          {/* Info */}
          <View style={styles.cartItemInfo}>
            <Text style={styles.cartItemName} numberOfLines={1}>{item.name}</Text>
            {modifierText ? (
              <Text style={styles.cartItemMods} numberOfLines={1}>{modifierText}</Text>
            ) : null}
            {item.special_instructions ? (
              <Text style={styles.cartItemInstructions} numberOfLines={1}>
                {'\u270D'} {item.special_instructions}
              </Text>
            ) : null}
            <Text style={styles.cartItemTotal}>
              {sym}{itemTotal.toFixed(2)}
            </Text>
          </View>

          {/* Quantity Controls */}
          <View style={styles.qtyControls}>
            <Pressable
              style={styles.qtyBtn}
              onPress={() => onUpdateQty(item.id, -1)}
            >
              <Text style={styles.qtyBtnText}>{'\u2212'}</Text>
            </Pressable>
            <Text style={styles.qtyText}>{item.quantity}</Text>
            <Pressable
              style={[styles.qtyBtn, styles.qtyBtnPlus]}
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
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Your Cart</Text>
        </View>
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>{'\uD83D\uDED2'}</Text>
          <Text style={styles.emptyTitle}>Your cart is empty</Text>
          <Text style={styles.emptySubtext}>Browse the menu and add items to get started</Text>
          <Pressable
            style={styles.browseBtn}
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
    <GestureHandlerRootView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <FlatList
          data={items}
          keyExtractor={item => String(item.id)}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.headerRow}>
                <Text style={styles.title}>Your Cart</Text>
                <Pressable onPress={() => {
                  Alert.alert('Clear Cart', 'Remove all items?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Clear', style: 'destructive', onPress: clearCart },
                  ]);
                }}>
                  <Text style={styles.clearText}>Clear All</Text>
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
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            <View style={styles.footer}>
              {/* Order Type */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Order Type</Text>
                <View style={styles.orderTypeRow}>
                  {ORDER_TYPES.map(ot => (
                    <Pressable
                      key={ot.key}
                      style={[
                        styles.orderTypeBtn,
                        orderType === ot.key && styles.orderTypeBtnActive,
                      ]}
                      onPress={() => setOrderType(ot.key)}
                    >
                      <Text style={styles.orderTypeIcon}>{ot.icon}</Text>
                      <Text
                        style={[
                          styles.orderTypeLabel,
                          orderType === ot.key && styles.orderTypeLabelActive,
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
                  <Text style={styles.sectionTitle}>Delivery Address</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Enter delivery address"
                    placeholderTextColor={T.textMuted}
                    value={deliveryAddress}
                    onChangeText={setDeliveryAddress}
                  />
                </View>
              )}

              {/* Table Number */}
              {orderType === 'dine_in' && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Table Number</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Enter table number or scan QR"
                    placeholderTextColor={T.textMuted}
                    value={tableNumber}
                    onChangeText={setTableNumber}
                    keyboardType="number-pad"
                  />
                </View>
              )}

              {/* Promo Code */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Promo Code</Text>
                <View style={styles.promoRow}>
                  <TextInput
                    style={[styles.textInput, styles.promoInput]}
                    placeholder="Enter code"
                    placeholderTextColor={T.textMuted}
                    value={promoInput}
                    onChangeText={setPromoInput}
                    autoCapitalize="characters"
                  />
                  <Pressable
                    style={[styles.promoApplyBtn, applyingPromo && styles.promoApplyBtnDisabled]}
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
                {promoError ? <Text style={styles.promoError}>{promoError}</Text> : null}
                {promoDiscount > 0 && (
                  <Text style={styles.promoSuccess}>
                    {'\u2713'} Discount applied: -{sym}{promoDiscount.toFixed(2)}
                  </Text>
                )}
              </View>

              {/* Special Instructions */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Order Instructions</Text>
                <TextInput
                  style={[styles.textInput, styles.multilineInput]}
                  placeholder="Any special requests for the entire order?"
                  placeholderTextColor={T.textMuted}
                  value={orderInstructions}
                  onChangeText={setOrderInstructions}
                  multiline
                  maxLength={300}
                />
              </View>

              {/* Tip */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Tip (Optional)</Text>
                <View style={styles.tipRow}>
                  {TIP_PRESETS.map(preset => (
                    <Pressable
                      key={preset.value}
                      style={[
                        styles.tipBtn,
                        tip.type === 'percent' && tip.value === preset.value && styles.tipBtnActive,
                      ]}
                      onPress={() => {
                        setTip({ type: 'percent', value: preset.value });
                        setShowCustomTip(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.tipBtnText,
                          tip.type === 'percent' && tip.value === preset.value && styles.tipBtnTextActive,
                        ]}
                      >
                        {preset.label}
                      </Text>
                      {preset.value > 0 && (
                        <Text style={styles.tipAmount}>
                          {sym}{(subtotal * preset.value / 100).toFixed(2)}
                        </Text>
                      )}
                    </Pressable>
                  ))}
                  <Pressable
                    style={[styles.tipBtn, showCustomTip && styles.tipBtnActive]}
                    onPress={() => setShowCustomTip(true)}
                  >
                    <Text style={[styles.tipBtnText, showCustomTip && styles.tipBtnTextActive]}>
                      Custom
                    </Text>
                  </Pressable>
                </View>
                {showCustomTip && (
                  <View style={styles.customTipRow}>
                    <Text style={styles.customTipSymbol}>{sym}</Text>
                    <TextInput
                      style={styles.customTipInput}
                      placeholder="0.00"
                      placeholderTextColor={T.textMuted}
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
              <View style={styles.summary}>
                <Text style={styles.summaryTitle}>Order Summary</Text>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Subtotal ({itemCount} items)</Text>
                  <Text style={styles.summaryValue}>{sym}{subtotal.toFixed(2)}</Text>
                </View>
                {deliveryFee > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Delivery Fee</Text>
                    <Text style={styles.summaryValue}>{sym}{deliveryFee.toFixed(2)}</Text>
                  </View>
                )}
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Tax</Text>
                  <Text style={styles.summaryValue}>{sym}{taxAmount.toFixed(2)}</Text>
                </View>
                {promoDiscount > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Discount</Text>
                    <Text style={[styles.summaryValue, { color: T.success }]}>
                      -{sym}{promoDiscount.toFixed(2)}
                    </Text>
                  </View>
                )}
                {tipAmount > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Tip</Text>
                    <Text style={styles.summaryValue}>{sym}{tipAmount.toFixed(2)}</Text>
                  </View>
                )}
                <View style={[styles.summaryRow, styles.totalRow]}>
                  <Text style={styles.totalLabel}>Total</Text>
                  <Text style={styles.totalValue}>{sym}{total.toFixed(2)}</Text>
                </View>
              </View>

              {/* Place Order */}
              <Pressable
                style={styles.placeOrderBtn}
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
  container: { flex: 1, backgroundColor: T.bg },

  // Header
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: T.text, fontSize: 26, fontWeight: '800' },
  clearText: { color: T.error, fontSize: 14, fontWeight: '600' },

  // Empty
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { color: T.text, fontSize: 22, fontWeight: '800' },
  emptySubtext: { color: T.textMuted, fontSize: 15, marginTop: 8, textAlign: 'center' },
  browseBtn: {
    backgroundColor: T.accent, paddingHorizontal: 28, paddingVertical: 14,
    borderRadius: 12, marginTop: 20,
  },
  browseBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // List
  list: { paddingHorizontal: 16, paddingBottom: 40 },

  // Swipeable Item
  swipeContainer: { marginBottom: 10, borderRadius: 14, overflow: 'hidden' },
  deleteBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: T.error,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 20,
    borderRadius: 14,
  },
  deleteText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  cartItem: {
    flexDirection: 'row',
    backgroundColor: T.card,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: T.border,
  },
  cartItemImage: { width: 60, height: 60, borderRadius: 10 },
  cartItemImagePlaceholder: {
    width: 60, height: 60, borderRadius: 10, backgroundColor: T.surface,
    justifyContent: 'center', alignItems: 'center',
  },
  cartItemImageLetter: { color: T.accent, fontSize: 24, fontWeight: '800' },
  cartItemInfo: { flex: 1, marginLeft: 12 },
  cartItemName: { color: T.text, fontSize: 15, fontWeight: '700' },
  cartItemMods: { color: T.textSecondary, fontSize: 12, marginTop: 2 },
  cartItemInstructions: { color: T.textMuted, fontSize: 11, marginTop: 2, fontStyle: 'italic' },
  cartItemTotal: { color: T.accent, fontSize: 15, fontWeight: '700', marginTop: 4 },

  // Quantity
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: T.surface, justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: T.border,
  },
  qtyBtnPlus: { backgroundColor: T.accent, borderColor: T.accent },
  qtyBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  qtyText: { color: T.text, fontSize: 16, fontWeight: '700', minWidth: 20, textAlign: 'center' },

  // Footer sections
  footer: { gap: 0 },
  section: { marginTop: 20 },
  sectionTitle: { color: T.text, fontSize: 17, fontWeight: '700', marginBottom: 10 },

  // Order Type
  orderTypeRow: { flexDirection: 'row', gap: 8 },
  orderTypeBtn: {
    flex: 1, paddingVertical: 14, backgroundColor: T.surface,
    borderRadius: 12, alignItems: 'center', borderWidth: 1.5, borderColor: T.border,
  },
  orderTypeBtnActive: { borderColor: T.accent, backgroundColor: '#1a1a4a' },
  orderTypeIcon: { fontSize: 24, marginBottom: 4 },
  orderTypeLabel: { color: T.textMuted, fontSize: 13, fontWeight: '600' },
  orderTypeLabelActive: { color: T.accent },

  // Text Inputs
  textInput: {
    backgroundColor: T.surface, borderRadius: 10, padding: 14,
    color: T.text, fontSize: 15, borderWidth: 1, borderColor: T.border,
  },
  multilineInput: { minHeight: 60, textAlignVertical: 'top' },

  // Promo
  promoRow: { flexDirection: 'row', gap: 10 },
  promoInput: { flex: 1 },
  promoApplyBtn: {
    backgroundColor: T.accent, paddingHorizontal: 20, borderRadius: 10,
    justifyContent: 'center',
  },
  promoApplyBtnDisabled: { opacity: 0.6 },
  promoApplyText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  promoError: { color: T.error, fontSize: 12, marginTop: 6 },
  promoSuccess: { color: T.success, fontSize: 13, fontWeight: '600', marginTop: 6 },

  // Tip
  tipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tipBtn: {
    paddingVertical: 10, paddingHorizontal: 14, backgroundColor: T.surface,
    borderRadius: 10, alignItems: 'center', borderWidth: 1.5, borderColor: T.border,
    minWidth: 60,
  },
  tipBtnActive: { borderColor: T.accent, backgroundColor: '#1a1a4a' },
  tipBtnText: { color: T.textMuted, fontSize: 13, fontWeight: '600' },
  tipBtnTextActive: { color: T.accent },
  tipAmount: { color: T.textMuted, fontSize: 11, marginTop: 2 },
  customTipRow: {
    flexDirection: 'row', alignItems: 'center', marginTop: 10,
    backgroundColor: T.surface, borderRadius: 10, paddingHorizontal: 14,
    borderWidth: 1, borderColor: T.border,
  },
  customTipSymbol: { color: T.text, fontSize: 18, fontWeight: '700', marginRight: 4 },
  customTipInput: { flex: 1, color: T.text, fontSize: 18, paddingVertical: 12 },

  // Summary
  summary: {
    marginTop: 24, backgroundColor: T.surface, borderRadius: 14,
    padding: 18, borderWidth: 1, borderColor: T.border,
  },
  summaryTitle: { color: T.text, fontSize: 17, fontWeight: '700', marginBottom: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  summaryLabel: { color: T.textSecondary, fontSize: 14 },
  summaryValue: { color: T.text, fontSize: 14, fontWeight: '600' },
  totalRow: {
    borderTopWidth: 1, borderTopColor: T.border, paddingTop: 10, marginTop: 4, marginBottom: 0,
  },
  totalLabel: { color: T.text, fontSize: 18, fontWeight: '800' },
  totalValue: { color: T.accent, fontSize: 20, fontWeight: '800' },

  // Place Order
  placeOrderBtn: {
    backgroundColor: T.accent, borderRadius: 14, paddingVertical: 18,
    alignItems: 'center', marginTop: 20,
    shadowColor: T.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  placeOrderText: { color: '#fff', fontSize: 17, fontWeight: '800' },
});
