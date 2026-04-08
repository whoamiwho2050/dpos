import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Animated,
  Linking,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import axios from 'axios';
import { io, type Socket } from 'socket.io-client';
import { config } from '@/lib/config';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ─── Types ───────────────────────────────────────────────────────────────────

interface OrderData {
  order: {
    id: number;
    order_number: string;
    status: string;
    total_amount: number;
    estimated_time?: string;
    created_at: string;
    customer_name?: string;
    customer_phone?: string;
    order_type?: string;
    tip_amount?: number;
    delivery_address?: string;
    table_number?: string;
  };
  items: Array<{
    id: number;
    item_name: string;
    quantity: number;
    price: number;
    menu_item_id: number;
  }>;
  restaurant?: {
    name: string;
    phone?: string;
  };
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function OrderTrackingScreen() {
  const { orderNumber } = useLocalSearchParams<{ orderNumber: string }>();
  const router = useRouter();
  const socketRef = useRef<Socket | null>(null);
  const theme = useTheme();

  const STATUS_STEPS = [
    { key: 'pending', label: 'Confirmed', icon: '\u23F0', color: theme.warning },
    { key: 'preparing', label: 'Preparing', icon: '\uD83D\uDC68\u200D\uD83C\uDF73', color: '#4fc3f7' },
    { key: 'ready', label: 'Ready', icon: '\uD83D\uDCE6', color: theme.success },
    { key: 'out_for_delivery', label: 'On the Way', icon: '\uD83D\uDE97', color: '#ff9800' },
    { key: 'completed', label: 'Delivered', icon: '\u2713', color: theme.success },
  ];

  const PICKUP_STEPS = [
    { key: 'pending', label: 'Confirmed', icon: '\u23F0', color: theme.warning },
    { key: 'preparing', label: 'Preparing', icon: '\uD83D\uDC68\u200D\uD83C\uDF73', color: '#4fc3f7' },
    { key: 'ready', label: 'Pickup Ready', icon: '\uD83D\uDCE6', color: theme.success },
    { key: 'completed', label: 'Complete', icon: '\u2713', color: theme.success },
  ];

  const [data, setData] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  const styles = createStyles(theme);

  // Pulse animation for current step
  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.3, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [pulseAnim]);

  // ─── Fetch Order ───────────────────────────────────────────────────────

  const fetchOrder = useCallback(async () => {
    try {
      const res = await axios.get(
        `${config.apiUrl}/public/orders/${orderNumber}/track`,
        { timeout: config.requestTimeoutMs }
      );
      setData(res.data);
      setLoading(false);
    } catch {
      setError('Order not found');
      setLoading(false);
    }
  }, [orderNumber]);

  useEffect(() => {
    fetchOrder();
    const interval = setInterval(fetchOrder, 15000);

    // Socket connection for real-time updates
    const socket = io(config.socketUrl, {
      transports: ['websocket'],
      reconnection: true,
    });
    socketRef.current = socket;
    socket.emit('join:order', orderNumber);
    socket.on(`order:${orderNumber}:updated`, fetchOrder);
    socket.on('orders:updated', fetchOrder);

    return () => {
      clearInterval(interval);
      socket.emit('leave:order', orderNumber);
      socket.disconnect();
    };
  }, [orderNumber, fetchOrder]);

  // ─── Countdown Timer ──────────────────────────────────────────────────

  useEffect(() => {
    if (!data?.order) return;
    const order = data.order;
    if (order.status === 'completed' || order.status === 'cancelled') {
      setCountdown(null);
      return;
    }

    const createdAt = new Date(order.created_at).getTime();
    const estMinutes = parseInt(order.estimated_time || '') || 20;
    const targetTime = createdAt + estMinutes * 60 * 1000;

    const tick = () => {
      const remaining = Math.max(0, Math.round((targetTime - Date.now()) / 1000));
      setCountdown(remaining);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data?.order?.created_at, data?.order?.estimated_time, data?.order?.status]);

  // ─── Cancel Order ─────────────────────────────────────────────────────

  const handleCancel = useCallback(() => {
    Alert.alert(
      'Cancel Order',
      'Are you sure you want to cancel this order?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              await axios.put(
                `${config.apiUrl}/public/orders/${orderNumber}/cancel`,
                {},
                { timeout: config.requestTimeoutMs }
              );
              fetchOrder();
            } catch {
              Alert.alert('Error', 'Could not cancel order. It may have already been prepared.');
            }
          },
        },
      ]
    );
  }, [orderNumber, fetchOrder]);

  // ─── Loading ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={styles.loadingText}>Loading order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.errorIcon}>{'\uD83D\uDE1F'}</Text>
          <Text style={styles.errorText}>{error || 'Order not found'}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchOrder}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/(customer)/menu')}>
            <Text style={styles.backLink}>Back to Menu</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────

  const order = data.order;
  const items = data.items || [];
  const sym = '$';
  const isDelivery = order.order_type === 'delivery';
  const steps = isDelivery ? STATUS_STEPS : PICKUP_STEPS;
  const currentStepIdx = steps.findIndex(s => s.key === order.status);
  const isCancelled = order.status === 'cancelled';
  const canCancel = order.status === 'pending';

  const minutes = countdown !== null ? Math.floor(countdown / 60) : 0;
  const seconds = countdown !== null ? countdown % 60 : 0;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backArrow}>{'\u2190'}</Text>
          </Pressable>
          <Text style={styles.title}>Order Tracking</Text>
          <View style={{ width: 28 }} />
        </View>

        {/* Order Number Card */}
        <View style={styles.orderCard}>
          <Text style={styles.orderLabel}>ORDER</Text>
          <Text style={styles.orderNumber}>#{order.order_number}</Text>
          {order.customer_name && (
            <Text style={styles.customerName}>Hi, {order.customer_name}!</Text>
          )}
          <Text style={styles.orderDate}>
            {new Date(order.created_at).toLocaleString()}
          </Text>
        </View>

        {/* Countdown */}
        {countdown !== null && !isCancelled && order.status !== 'completed' && (
          <View style={styles.countdownCard}>
            <Text style={styles.countdownLabel}>Estimated Time Remaining</Text>
            <Text style={styles.countdownTime}>
              {minutes}:{seconds.toString().padStart(2, '0')}
            </Text>
            {countdown <= 0 && (
              <Text style={styles.overdueText}>Taking a bit longer than expected...</Text>
            )}
          </View>
        )}

        {/* Cancelled State */}
        {isCancelled && (
          <View style={styles.cancelledCard}>
            <Text style={styles.cancelledIcon}>{'\u2715'}</Text>
            <Text style={styles.cancelledText}>Order Cancelled</Text>
          </View>
        )}

        {/* Status Stepper */}
        {!isCancelled && (
          <View style={styles.stepper}>
            {steps.map((step, idx) => {
              const isActive = idx <= currentStepIdx;
              const isCurrent = idx === currentStepIdx;
              const isLast = idx === steps.length - 1;

              return (
                <View key={step.key} style={styles.stepRow}>
                  {/* Indicator */}
                  <View style={styles.stepIndicator}>
                    {isCurrent ? (
                      <Animated.View
                        style={[
                          styles.stepDot,
                          styles.stepDotCurrent,
                          { backgroundColor: step.color, transform: [{ scale: pulseAnim }] },
                        ]}
                      >
                        <Text style={styles.stepDotIcon}>{step.icon}</Text>
                      </Animated.View>
                    ) : (
                      <View
                        style={[
                          styles.stepDot,
                          isActive && { backgroundColor: step.color },
                        ]}
                      >
                        {isActive ? (
                          <Text style={styles.stepDotIcon}>{step.icon}</Text>
                        ) : (
                          <Text style={styles.stepDotInactive}>{idx + 1}</Text>
                        )}
                      </View>
                    )}
                    {!isLast && (
                      <View
                        style={[
                          styles.stepLine,
                          idx < currentStepIdx && { backgroundColor: step.color },
                        ]}
                      />
                    )}
                  </View>

                  {/* Label */}
                  <View style={styles.stepContent}>
                    <Text
                      style={[
                        styles.stepLabel,
                        isActive && styles.stepLabelActive,
                        isCurrent && { color: step.color },
                      ]}
                    >
                      {step.label}
                    </Text>
                    {isCurrent && (
                      <Text style={styles.stepDescription}>
                        {step.key === 'pending' && 'Your order has been received'}
                        {step.key === 'preparing' && 'The kitchen is preparing your food'}
                        {step.key === 'ready' && (isDelivery ? 'Waiting for driver' : 'Come pick it up!')}
                        {step.key === 'out_for_delivery' && 'Driver is on the way'}
                        {step.key === 'completed' && 'Enjoy your meal!'}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Delivery Info Placeholder */}
        {isDelivery && order.status === 'out_for_delivery' && (
          <View style={styles.deliveryCard}>
            <Text style={styles.deliveryTitle}>{'\uD83D\uDE97'} Delivery</Text>
            <Text style={styles.deliveryText}>
              {order.delivery_address || 'Address on file'}
            </Text>
            <View style={styles.mapPlaceholder}>
              <Text style={styles.mapPlaceholderText}>{'\uD83D\uDDFA'} Map View</Text>
              <Text style={styles.mapPlaceholderSubtext}>Live tracking coming soon</Text>
            </View>
          </View>
        )}

        {/* Order Items */}
        <View style={styles.itemsCard}>
          <Text style={styles.itemsTitle}>Order Details</Text>
          {items.map((item, i) => (
            <View key={i} style={styles.itemRow}>
              <View style={styles.itemQty}>
                <Text style={styles.itemQtyText}>{item.quantity}</Text>
              </View>
              <Text style={styles.itemName}>{item.item_name}</Text>
              <Text style={styles.itemPrice}>
                {sym}{(item.price * item.quantity).toFixed(2)}
              </Text>
            </View>
          ))}
          {order.tip_amount && Number(order.tip_amount) > 0 && (
            <View style={styles.itemRow}>
              <View style={{ width: 28 }} />
              <Text style={styles.itemName}>Tip</Text>
              <Text style={styles.itemPrice}>{sym}{Number(order.tip_amount).toFixed(2)}</Text>
            </View>
          )}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>
              {sym}{Number(order.total_amount).toFixed(2)}
            </Text>
          </View>
        </View>

        {/* Restaurant Info */}
        {data.restaurant && (
          <View style={styles.restaurantCard}>
            <Text style={styles.restaurantName}>{data.restaurant.name}</Text>
            {data.restaurant.phone && (
              <Pressable
                style={styles.callBtn}
                onPress={() => Linking.openURL(`tel:${data.restaurant.phone}`)}
              >
                <Text style={styles.callBtnText}>
                  {'\uD83D\uDCDE'} Call Restaurant
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Cancel Button */}
        {canCancel && (
          <Pressable style={styles.cancelBtn} onPress={handleCancel}>
            <Text style={styles.cancelBtnText}>Cancel Order</Text>
          </Pressable>
        )}

        {/* Completed: Reorder */}
        {order.status === 'completed' && (
          <Pressable
            style={styles.reorderBtn}
            onPress={() => router.push('/(customer)/menu')}
          >
            <Text style={styles.reorderBtnText}>{'\uD83D\uDD01'} Order Again</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { color: theme.textMuted, fontSize: 15, marginTop: 12 },

  // Error
  errorIcon: { fontSize: 48, marginBottom: 12 },
  errorText: { color: theme.textSecondary, fontSize: 16, marginBottom: 16 },
  retryBtn: {
    backgroundColor: theme.accent, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10,
  },
  retryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  backLink: { color: theme.accent, fontSize: 14, fontWeight: '600', marginTop: 16 },

  // Header
  headerRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 16,
  },
  backArrow: { color: theme.accent, fontSize: 28, fontWeight: '700' },
  title: { color: theme.text, fontSize: 20, fontWeight: '800' },

  // Order Card
  orderCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 16, padding: 20,
    alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: theme.border,
  },
  orderLabel: { color: theme.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  orderNumber: { color: theme.text, fontSize: 28, fontWeight: '800', marginTop: 4 },
  customerName: { color: theme.textSecondary, fontSize: 15, marginTop: 6 },
  orderDate: { color: theme.textMuted, fontSize: 12, marginTop: 4 },

  // Countdown
  countdownCard: {
    backgroundColor: theme.surface, borderRadius: 16, padding: 20,
    alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: theme.border,
  },
  countdownLabel: { color: theme.textMuted, fontSize: 13, fontWeight: '600' },
  countdownTime: { color: theme.accent, fontSize: 42, fontWeight: '800', marginTop: 4 },
  overdueText: { color: theme.warning, fontSize: 13, fontWeight: '600', marginTop: 6 },

  // Cancelled
  cancelledCard: {
    backgroundColor: theme.errorBg, borderRadius: 16, padding: 20,
    alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: theme.error + '40',
  },
  cancelledIcon: { color: theme.error, fontSize: 32, fontWeight: '800' },
  cancelledText: { color: theme.error, fontSize: 18, fontWeight: '700', marginTop: 8 },

  // Stepper
  stepper: { marginBottom: 20 },
  stepRow: { flexDirection: 'row', minHeight: 72 },
  stepIndicator: { alignItems: 'center', width: 44 },
  stepDot: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: theme.surface,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: theme.border,
  },
  stepDotCurrent: {
    borderWidth: 0,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3, shadowRadius: 6, elevation: 4,
  },
  stepDotIcon: { fontSize: 18 },
  stepDotInactive: { color: theme.textMuted, fontSize: 14, fontWeight: '700' },
  stepLine: {
    width: 2, flex: 1, backgroundColor: theme.border, marginVertical: 4,
  },
  stepContent: { flex: 1, paddingLeft: 14, paddingTop: 8 },
  stepLabel: { color: theme.textMuted, fontSize: 16, fontWeight: '600' },
  stepLabelActive: { color: theme.text },
  stepDescription: { color: theme.textSecondary, fontSize: 13, marginTop: 4 },

  // Delivery
  deliveryCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.border,
  },
  deliveryTitle: { color: theme.text, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  deliveryText: { color: theme.textSecondary, fontSize: 14, marginBottom: 12 },
  mapPlaceholder: {
    backgroundColor: theme.surface, borderRadius: 12, padding: 32,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border, borderStyle: 'dashed',
  },
  mapPlaceholderText: { color: theme.textMuted, fontSize: 18 },
  mapPlaceholderSubtext: { color: theme.textMuted, fontSize: 12, marginTop: 4 },

  // Items
  itemsCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.border,
  },
  itemsTitle: { color: theme.text, fontSize: 16, fontWeight: '700', marginBottom: 12 },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  itemQty: {
    width: 28, height: 28, borderRadius: 8, backgroundColor: theme.surface,
    justifyContent: 'center', alignItems: 'center', marginRight: 10,
  },
  itemQtyText: { color: theme.text, fontSize: 13, fontWeight: '800' },
  itemName: { flex: 1, color: theme.textSecondary, fontSize: 14 },
  itemPrice: { color: theme.text, fontSize: 14, fontWeight: '600' },
  totalRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12, marginTop: 4,
  },
  totalLabel: { color: theme.text, fontSize: 17, fontWeight: '800' },
  totalValue: { color: theme.accent, fontSize: 18, fontWeight: '800' },

  // Restaurant
  restaurantCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.border,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  restaurantName: { color: theme.text, fontSize: 15, fontWeight: '700', flex: 1 },
  callBtn: {
    backgroundColor: theme.surface, paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 10, borderWidth: 1, borderColor: theme.border,
  },
  callBtnText: { color: theme.accent, fontSize: 13, fontWeight: '600' },

  // Cancel
  cancelBtn: {
    backgroundColor: 'transparent', borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', borderWidth: 1.5, borderColor: theme.error,
  },
  cancelBtnText: { color: theme.error, fontSize: 15, fontWeight: '700' },

  // Reorder
  reorderBtn: {
    backgroundColor: theme.surface, borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border,
  },
  reorderBtnText: { color: theme.text, fontSize: 15, fontWeight: '600' },
});
