import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import axios from 'axios';
import { config } from '@/lib/config';
import { useCart } from '@/contexts/CustomerCartContext';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

type PaymentMethod = 'card' | 'cash';

interface SavedCard {
  id: string;
  last4: string;
  brand: string;
  exp_month: number;
  exp_year: number;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function CheckoutScreen() {
  const router = useRouter();
  const {
    items,
    orderType,
    deliveryAddress,
    tableNumber,
    promoCode,
    promoDiscount,
    orderInstructions,
    subtotal,
    taxAmount,
    tipAmount,
    deliveryFee,
    total,
    itemCount,
    clearCart,
  } = useCart();
  const { isAuthenticated, customer, token } = useCustomerAuth();
  const theme = useTheme();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [savedCards] = useState<SavedCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [estimatedTime, setEstimatedTime] = useState('');

  // Guest info
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');

  const sym = '$';

  const styles = createStyles(theme);

  const placeOrder = useCallback(async () => {
    setProcessing(true);
    setError(null);

    try {
      const orderData = {
        items: items.map(item => ({
          menu_item_id: item.menu_item_id,
          quantity: item.quantity,
          price: item.price,
          modifiers: item.modifiers.map(m => m.id),
          special_instructions: item.special_instructions,
        })),
        order_type: orderType,
        delivery_address: orderType === 'delivery' ? deliveryAddress : undefined,
        table_number: orderType === 'dine_in' ? tableNumber : undefined,
        promo_code: promoCode || undefined,
        special_instructions: orderInstructions || undefined,
        payment_method: paymentMethod,
        tip_amount: tipAmount,
        // Guest info
        customer_name: isAuthenticated ? customer?.name : guestName,
        customer_phone: isAuthenticated ? customer?.phone : guestPhone,
        customer_email: isAuthenticated ? customer?.email : guestEmail,
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAuthenticated && token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await axios.post(
        `${config.apiUrl}/public/orders`,
        orderData,
        { headers, timeout: config.requestTimeoutMs }
      );

      const result = res.data;
      setOrderNumber(result.order_number || result.order?.order_number || '');
      setEstimatedTime(result.estimated_time || result.order?.estimated_time || '15-20 min');
      setOrderPlaced(true);
      clearCart();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to place order. Please try again.');
    } finally {
      setProcessing(false);
    }
  }, [
    items, orderType, deliveryAddress, tableNumber, promoCode, orderInstructions,
    paymentMethod, tipAmount, isAuthenticated, customer, token, guestName,
    guestPhone, guestEmail, clearCart,
  ]);

  // ─── Success Screen ───────────────────────────────────────────────────

  if (orderPlaced) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.successContainer}>
          <View style={styles.successIcon}>
            <Text style={styles.successIconText}>{'\u2713'}</Text>
          </View>
          <Text style={styles.successTitle}>Order Placed!</Text>
          <Text style={styles.successSubtitle}>
            Your order #{orderNumber} has been confirmed
          </Text>
          {estimatedTime && (
            <View style={styles.timeCard}>
              <Text style={styles.timeLabel}>Estimated Time</Text>
              <Text style={styles.timeValue}>{estimatedTime}</Text>
            </View>
          )}
          <Pressable
            style={styles.trackBtn}
            onPress={() => router.push(`/(customer)/track/${orderNumber}` as any)}
          >
            <Text style={styles.trackBtnText}>Track Order</Text>
          </Pressable>
          <Pressable
            style={styles.backMenuBtn}
            onPress={() => router.push('/(customer)/menu')}
          >
            <Text style={styles.backMenuBtnText}>Back to Menu</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Empty Cart Guard ─────────────────────────────────────────────────

  if (items.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>No items in cart</Text>
          <Pressable
            style={styles.backMenuBtn}
            onPress={() => router.push('/(customer)/menu')}
          >
            <Text style={styles.backMenuBtnText}>Browse Menu</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Checkout Form ────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backArrow}>{'\u2190'}</Text>
          </Pressable>
          <Text style={styles.title}>Checkout</Text>
          <View style={{ width: 28 }} />
        </View>

        {/* Order Summary */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Order Summary</Text>
          <View style={styles.summaryCard}>
            {items.map(item => {
              const modTotal = item.modifiers.reduce((s, m) => s + m.price_adjustment, 0);
              return (
                <View key={item.id} style={styles.summaryItem}>
                  <View style={styles.summaryItemLeft}>
                    <View style={styles.qtyBadge}>
                      <Text style={styles.qtyBadgeText}>{item.quantity}</Text>
                    </View>
                    <View>
                      <Text style={styles.summaryItemName}>{item.name}</Text>
                      {item.modifiers.length > 0 && (
                        <Text style={styles.summaryItemMods}>
                          {item.modifiers.map(m => m.name).join(', ')}
                        </Text>
                      )}
                    </View>
                  </View>
                  <Text style={styles.summaryItemPrice}>
                    {sym}{((item.price + modTotal) * item.quantity).toFixed(2)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Guest Info (if not logged in) */}
        {!isAuthenticated && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your Details</Text>
            <View style={styles.formCard}>
              <TextInput
                style={styles.input}
                placeholder="Name *"
                placeholderTextColor={theme.textMuted}
                value={guestName}
                onChangeText={setGuestName}
              />
              <TextInput
                style={styles.input}
                placeholder="Phone *"
                placeholderTextColor={theme.textMuted}
                value={guestPhone}
                onChangeText={setGuestPhone}
                keyboardType="phone-pad"
              />
              <TextInput
                style={styles.input}
                placeholder="Email (for receipt)"
                placeholderTextColor={theme.textMuted}
                value={guestEmail}
                onChangeText={setGuestEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>
        )}

        {/* Payment Method */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Method</Text>
          <View style={styles.paymentOptions}>
            <Pressable
              style={[styles.paymentOption, paymentMethod === 'card' && styles.paymentOptionActive]}
              onPress={() => setPaymentMethod('card')}
            >
              <Text style={styles.paymentIcon}>{'\uD83D\uDCB3'}</Text>
              <Text style={[styles.paymentLabel, paymentMethod === 'card' && styles.paymentLabelActive]}>
                Card
              </Text>
            </Pressable>
            <Pressable
              style={[styles.paymentOption, paymentMethod === 'cash' && styles.paymentOptionActive]}
              onPress={() => setPaymentMethod('cash')}
            >
              <Text style={styles.paymentIcon}>{'\uD83D\uDCB5'}</Text>
              <Text style={[styles.paymentLabel, paymentMethod === 'cash' && styles.paymentLabelActive]}>
                Cash on {orderType === 'delivery' ? 'Delivery' : 'Pickup'}
              </Text>
            </Pressable>
          </View>

          {/* Saved Cards */}
          {paymentMethod === 'card' && savedCards.length > 0 && (
            <View style={styles.savedCards}>
              <Text style={styles.savedCardsTitle}>Saved Cards</Text>
              {savedCards.map(card => (
                <Pressable
                  key={card.id}
                  style={[styles.savedCard, selectedCardId === card.id && styles.savedCardActive]}
                  onPress={() => setSelectedCardId(card.id)}
                >
                  <Text style={styles.savedCardBrand}>{card.brand.toUpperCase()}</Text>
                  <Text style={styles.savedCardNumber}>{'\u2022\u2022\u2022\u2022'} {card.last4}</Text>
                  <Text style={styles.savedCardExp}>{card.exp_month}/{card.exp_year}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {/* Add Card Placeholder */}
          {paymentMethod === 'card' && (
            <View style={styles.addCardPlaceholder}>
              <Text style={styles.addCardIcon}>{'\uD83D\uDD12'}</Text>
              <Text style={styles.addCardText}>
                Card payment powered by Stripe{'\n'}
                Secure checkout will be completed on confirmation
              </Text>
            </View>
          )}
        </View>

        {/* Price Breakdown */}
        <View style={styles.priceBreakdown}>
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Subtotal</Text>
            <Text style={styles.priceValue}>{sym}{subtotal.toFixed(2)}</Text>
          </View>
          {deliveryFee > 0 && (
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Delivery</Text>
              <Text style={styles.priceValue}>{sym}{deliveryFee.toFixed(2)}</Text>
            </View>
          )}
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Tax</Text>
            <Text style={styles.priceValue}>{sym}{taxAmount.toFixed(2)}</Text>
          </View>
          {promoDiscount > 0 && (
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Discount</Text>
              <Text style={[styles.priceValue, { color: theme.success }]}>-{sym}{promoDiscount.toFixed(2)}</Text>
            </View>
          )}
          {tipAmount > 0 && (
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Tip</Text>
              <Text style={styles.priceValue}>{sym}{tipAmount.toFixed(2)}</Text>
            </View>
          )}
          <View style={[styles.priceRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{sym}{total.toFixed(2)}</Text>
          </View>
        </View>

        {/* Error */}
        {error && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Place Order */}
        <Pressable
          style={[styles.placeOrderBtn, processing && styles.placeOrderBtnDisabled]}
          onPress={placeOrder}
          disabled={processing || (!isAuthenticated && !guestName.trim())}
        >
          {processing ? (
            <View style={styles.processingRow}>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.placeOrderText}>Processing...</Text>
            </View>
          ) : (
            <Text style={styles.placeOrderText}>
              Place Order {'\u2014'} {sym}{total.toFixed(2)}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingBottom: 40 },

  // Header
  headerRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 20,
  },
  backArrow: { color: theme.accent, fontSize: 28, fontWeight: '700' },
  title: { color: theme.text, fontSize: 22, fontWeight: '800' },

  // Sections
  section: { marginBottom: 24 },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '700', marginBottom: 12 },

  // Order Summary
  summaryCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: theme.border,
  },
  summaryItem: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  summaryItemLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 },
  qtyBadge: {
    width: 28, height: 28, borderRadius: 8, backgroundColor: theme.accent,
    justifyContent: 'center', alignItems: 'center',
  },
  qtyBadgeText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  summaryItemName: { color: theme.text, fontSize: 14, fontWeight: '600' },
  summaryItemMods: { color: theme.textMuted, fontSize: 12, marginTop: 2 },
  summaryItemPrice: { color: theme.text, fontSize: 14, fontWeight: '700' },

  // Guest Form
  formCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 14, gap: 10,
    borderWidth: 1, borderColor: theme.border,
  },
  input: {
    backgroundColor: theme.surface, borderRadius: 10, padding: 14,
    color: theme.text, fontSize: 15, borderWidth: 1, borderColor: theme.border,
  },

  // Payment
  paymentOptions: { flexDirection: 'row', gap: 10 },
  paymentOption: {
    flex: 1, paddingVertical: 16, backgroundColor: theme.surface,
    borderRadius: 12, alignItems: 'center', borderWidth: 1.5, borderColor: theme.border,
  },
  paymentOptionActive: { borderColor: theme.accent, backgroundColor: theme.accentBg },
  paymentIcon: { fontSize: 28, marginBottom: 6 },
  paymentLabel: { color: theme.textMuted, fontSize: 13, fontWeight: '600' },
  paymentLabelActive: { color: theme.accent },

  savedCards: { marginTop: 14 },
  savedCardsTitle: { color: theme.textSecondary, fontSize: 14, fontWeight: '600', marginBottom: 8 },
  savedCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: theme.surface, borderRadius: 10, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: theme.border,
  },
  savedCardActive: { borderColor: theme.accent },
  savedCardBrand: { color: theme.text, fontSize: 12, fontWeight: '800' },
  savedCardNumber: { color: theme.textSecondary, fontSize: 14, flex: 1 },
  savedCardExp: { color: theme.textMuted, fontSize: 12 },

  addCardPlaceholder: {
    marginTop: 14, backgroundColor: theme.surface, borderRadius: 12, padding: 18,
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1, borderColor: theme.border, borderStyle: 'dashed',
  },
  addCardIcon: { fontSize: 24 },
  addCardText: { color: theme.textSecondary, fontSize: 13, flex: 1, lineHeight: 18 },

  // Price Breakdown
  priceBreakdown: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 18, marginBottom: 20,
    borderWidth: 1, borderColor: theme.border,
  },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  priceLabel: { color: theme.textSecondary, fontSize: 14 },
  priceValue: { color: theme.text, fontSize: 14, fontWeight: '600' },
  totalRow: {
    borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10, marginTop: 4, marginBottom: 0,
  },
  totalLabel: { color: theme.text, fontSize: 18, fontWeight: '800' },
  totalValue: { color: theme.accent, fontSize: 20, fontWeight: '800' },

  // Error
  errorCard: {
    backgroundColor: theme.errorBg, borderRadius: 10, padding: 14, marginBottom: 16,
    borderWidth: 1, borderColor: theme.error + '40',
  },
  errorText: { color: theme.error, fontSize: 14, textAlign: 'center' },

  // Place Order
  placeOrderBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 18,
    alignItems: 'center',
    shadowColor: theme.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  placeOrderBtnDisabled: { opacity: 0.6 },
  placeOrderText: { color: '#fff', fontSize: 17, fontWeight: '800' },
  processingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  // Success
  successContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  successIcon: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: theme.success,
    justifyContent: 'center', alignItems: 'center', marginBottom: 20,
  },
  successIconText: { color: '#fff', fontSize: 40, fontWeight: '800' },
  successTitle: { color: theme.text, fontSize: 28, fontWeight: '800' },
  successSubtitle: { color: theme.textSecondary, fontSize: 16, textAlign: 'center', marginTop: 8 },
  timeCard: {
    backgroundColor: theme.surface, borderRadius: 14, padding: 18,
    alignItems: 'center', marginTop: 20, borderWidth: 1, borderColor: theme.border,
  },
  timeLabel: { color: theme.textMuted, fontSize: 13, fontWeight: '600' },
  timeValue: { color: theme.accent, fontSize: 24, fontWeight: '800', marginTop: 4 },
  trackBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 16,
    paddingHorizontal: 40, marginTop: 24,
  },
  trackBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  backMenuBtn: {
    paddingVertical: 12, paddingHorizontal: 28, marginTop: 12,
  },
  backMenuBtnText: { color: theme.accent, fontSize: 15, fontWeight: '600' },

  // Empty
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyTitle: { color: theme.text, fontSize: 18, fontWeight: '700', marginBottom: 16 },
});
