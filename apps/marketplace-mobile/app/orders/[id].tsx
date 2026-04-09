import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as api from '@/lib/api';

const STATUS_STEPS = [
  { key: 'pending', label: 'Pending', icon: '📋' },
  { key: 'confirmed', label: 'Confirmed', icon: '✅' },
  { key: 'preparing', label: 'Preparing', icon: '👨‍🍳' },
  { key: 'ready', label: 'Ready', icon: '🔔' },
  { key: 'collected', label: 'Collected', icon: '🎉' },
];

function getStatusIndex(status: string): number {
  const idx = STATUS_STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function formatCurrency(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function OrderTrackingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrder = useCallback(async () => {
    if (!id) return;
    try {
      const result = await api.getOrder(parseInt(id, 10));
      setOrder(result.order);
    } catch {
      Alert.alert('Error', 'Could not load order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  // Auto-refresh for real-time status
  useEffect(() => {
    if (!order || order.status === 'collected' || order.status === 'cancelled') return;

    const interval = setInterval(fetchOrder, 15000); // poll every 15s
    return () => clearInterval(interval);
  }, [order?.status, fetchOrder]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>Order not found</Text>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const statusIndex = getStatusIndex(order.status);
  const isCancelled = order.status === 'cancelled';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {/* Order Header */}
      <View style={styles.header}>
        <Text style={styles.orderNumber}>Order #{order.id}</Text>
        <Text style={styles.venueName}>{order.venue_name}</Text>
        <Text style={styles.orderDate}>{formatDate(order.created_at)}</Text>
      </View>

      {/* Status Tracker */}
      {isCancelled ? (
        <View style={styles.cancelledCard}>
          <Text style={styles.cancelledEmoji}>{'❌'}</Text>
          <Text style={styles.cancelledTitle}>Order Cancelled</Text>
          <Text style={styles.cancelledSubtext}>This order was cancelled.</Text>
        </View>
      ) : (
        <View style={styles.tracker}>
          <Text style={styles.trackerTitle}>Order Status</Text>
          {STATUS_STEPS.map((step, index) => {
            const isComplete = index <= statusIndex;
            const isCurrent = index === statusIndex;
            return (
              <View key={step.key} style={styles.stepRow}>
                <View style={styles.stepIndicator}>
                  <View
                    style={[
                      styles.stepDot,
                      isComplete && styles.stepDotComplete,
                      isCurrent && styles.stepDotCurrent,
                    ]}
                  >
                    <Text style={styles.stepIcon}>{step.icon}</Text>
                  </View>
                  {index < STATUS_STEPS.length - 1 && (
                    <View
                      style={[
                        styles.stepLine,
                        isComplete && index < statusIndex && styles.stepLineComplete,
                      ]}
                    />
                  )}
                </View>
                <View style={styles.stepContent}>
                  <Text
                    style={[
                      styles.stepLabel,
                      isComplete && styles.stepLabelComplete,
                      isCurrent && styles.stepLabelCurrent,
                    ]}
                  >
                    {step.label}
                  </Text>
                  {isCurrent && (
                    <Text style={styles.stepHint}>Current status</Text>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Pickup Time */}
      {order.pickup_time && (
        <View style={styles.pickupCard}>
          <Text style={styles.pickupLabel}>Estimated Pickup</Text>
          <Text style={styles.pickupTime}>{formatDate(order.pickup_time)}</Text>
        </View>
      )}

      {/* Order Items */}
      <View style={styles.itemsSection}>
        <Text style={styles.itemsTitle}>Order Items</Text>
        {(order.items || []).map((item: any) => (
          <View key={item.id} style={styles.itemRow}>
            <Text style={styles.itemQty}>{item.quantity}x</Text>
            <Text style={styles.itemName}>{item.name}</Text>
            <Text style={styles.itemPrice}>
              {formatCurrency(item.unit_price_cents * item.quantity)}
            </Text>
          </View>
        ))}

        {order.special_instructions && (
          <View style={styles.notesRow}>
            <Text style={styles.notesLabel}>Notes:</Text>
            <Text style={styles.notesText}>{order.special_instructions}</Text>
          </View>
        )}
      </View>

      {/* Order Total */}
      <View style={styles.totalSection}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Subtotal</Text>
          <Text style={styles.totalValue}>{formatCurrency(order.subtotal_cents)}</Text>
        </View>
        {order.discount_cents > 0 && (
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Discount</Text>
            <Text style={[styles.totalValue, styles.discountValue]}>
              -{formatCurrency(order.discount_cents)}
            </Text>
          </View>
        )}
        <View style={[styles.totalRow, styles.grandTotal]}>
          <Text style={styles.grandTotalLabel}>Total</Text>
          <Text style={styles.grandTotalValue}>{formatCurrency(order.total_cents)}</Text>
        </View>
        <Text style={styles.paymentMethodText}>
          Paid via {order.payment_method === 'wallet' ? 'Wallet' : 'Card'}
        </Text>
      </View>

      {/* Back Button */}
      <Pressable style={styles.ordersButton} onPress={() => router.push('/orders')}>
        <Text style={styles.ordersButtonText}>View All Orders</Text>
      </Pressable>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8fa',
  },
  scrollContent: {
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f8fa',
  },
  errorText: {
    fontSize: 16,
    color: '#888',
    marginBottom: 16,
  },
  backButton: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  orderNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1a1a2e',
  },
  venueName: {
    fontSize: 15,
    color: '#888',
    marginTop: 2,
  },
  orderDate: {
    fontSize: 13,
    color: '#bbb',
    marginTop: 2,
  },
  // Cancelled
  cancelledCard: {
    alignItems: 'center',
    paddingVertical: 32,
    backgroundColor: '#fff',
    borderRadius: 14,
    marginBottom: 16,
  },
  cancelledEmoji: {
    fontSize: 40,
    marginBottom: 12,
  },
  cancelledTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#e74c3c',
  },
  cancelledSubtext: {
    fontSize: 14,
    color: '#888',
    marginTop: 4,
  },
  // Tracker
  tracker: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
    marginBottom: 16,
  },
  trackerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 16,
  },
  stepRow: {
    flexDirection: 'row',
    minHeight: 52,
  },
  stepIndicator: {
    width: 40,
    alignItems: 'center',
  },
  stepDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotComplete: {
    backgroundColor: '#e8f5e9',
  },
  stepDotCurrent: {
    backgroundColor: '#FFF0E8',
    borderWidth: 2,
    borderColor: '#FF6B35',
  },
  stepIcon: {
    fontSize: 16,
  },
  stepLine: {
    width: 2,
    flex: 1,
    backgroundColor: '#eee',
    marginVertical: 2,
  },
  stepLineComplete: {
    backgroundColor: '#27ae60',
  },
  stepContent: {
    flex: 1,
    marginLeft: 12,
    paddingTop: 6,
  },
  stepLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#bbb',
  },
  stepLabelComplete: {
    color: '#27ae60',
    fontWeight: '600',
  },
  stepLabelCurrent: {
    color: '#FF6B35',
    fontWeight: '700',
  },
  stepHint: {
    fontSize: 12,
    color: '#FF6B35',
    marginTop: 1,
  },
  // Pickup
  pickupCard: {
    backgroundColor: '#FFF0E8',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  pickupLabel: {
    fontSize: 13,
    color: '#888',
  },
  pickupTime: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FF6B35',
    marginTop: 2,
  },
  // Items
  itemsSection: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  itemsTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  itemQty: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FF6B35',
    width: 30,
  },
  itemName: {
    flex: 1,
    fontSize: 14,
    color: '#1a1a2e',
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  notesRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  notesLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#888',
  },
  notesText: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  // Total
  totalSection: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  totalLabel: {
    fontSize: 14,
    color: '#888',
  },
  totalValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  discountValue: {
    color: '#27ae60',
  },
  grandTotal: {
    borderTopWidth: 2,
    borderTopColor: '#1a1a2e',
    marginTop: 6,
    paddingTop: 10,
  },
  grandTotalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  grandTotalValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FF6B35',
  },
  paymentMethodText: {
    fontSize: 12,
    color: '#bbb',
    marginTop: 6,
  },
  ordersButton: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ordersButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
