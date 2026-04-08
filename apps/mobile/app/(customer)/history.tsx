import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  SafeAreaView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import axios from 'axios';
import { config } from '@/lib/config';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { useCart } from '@/contexts/CustomerCartContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Order {
  id: number;
  order_number: string;
  total_amount: number;
  status: string;
  created_at: string;
  item_count?: number;
  items?: Array<{ menu_item_id: number; item_name: string; quantity: number; price: number }>;
  order_type?: string;
  feedback_rating?: number;
}

type DateFilter = 'all' | 'week' | 'month' | '3months';

const DATE_FILTERS: Array<{ key: DateFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: '3months', label: '3 Months' },
];

// ─── Star Rating ─────────────────────────────────────────────────────────────

function StarRating({
  rating,
  onChange,
  disabled,
  theme,
}: {
  rating: number;
  onChange: (val: number) => void;
  disabled?: boolean;
  theme: ReturnType<typeof useTheme>;
}) {
  const styles = createStyles(theme);
  return (
    <View style={styles.starRow}>
      {[1, 2, 3, 4, 5].map(star => (
        <Pressable
          key={star}
          onPress={() => !disabled && onChange(star)}
          disabled={disabled}
          style={styles.starBtn}
        >
          <Text style={[styles.starText, star <= rating && styles.starTextActive]}>
            {star <= rating ? '\u2605' : '\u2606'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function OrderHistoryScreen() {
  const router = useRouter();
  const { isAuthenticated, token } = useCustomerAuth();
  const { addItem } = useCart();
  const theme = useTheme();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [expandedOrder, setExpandedOrder] = useState<number | null>(null);
  const [ratingOrder, setRatingOrder] = useState<number | null>(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [submittingRating, setSubmittingRating] = useState(false);

  const styles = createStyles(theme);

  const STATUS_COLORS: Record<string, string> = {
    pending: theme.warning,
    preparing: '#4fc3f7',
    ready: theme.success,
    completed: theme.success,
    cancelled: theme.error,
    out_for_delivery: '#ff9800',
  };

  const fetchOrders = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setLoading(false);
      return;
    }

    try {
      const res = await axios.get(`${config.apiUrl}/customer/orders`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: config.requestTimeoutMs,
      });
      const data = res.data?.orders || res.data || [];
      setOrders(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load orders');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchOrders();
  }, [fetchOrders]);

  // ─── Date Filtering ───────────────────────────────────────────────────

  const filteredOrders = orders.filter(order => {
    if (dateFilter === 'all') return true;
    const orderDate = new Date(order.created_at);
    const now = new Date();
    switch (dateFilter) {
      case 'week': {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        return orderDate >= weekAgo;
      }
      case 'month': {
        const monthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
        return orderDate >= monthAgo;
      }
      case '3months': {
        const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
        return orderDate >= threeMonthsAgo;
      }
      default:
        return true;
    }
  });

  // ─── Reorder ──────────────────────────────────────────────────────────

  const handleReorder = useCallback(
    async (order: Order) => {
      if (order.items && order.items.length > 0) {
        order.items.forEach(item => {
          addItem({
            menu_item_id: item.menu_item_id,
            name: item.item_name,
            price: item.price,
            quantity: item.quantity,
          });
        });
        router.push('/(customer)/cart');
        return;
      }

      // Fetch full order details
      try {
        const res = await axios.get(`${config.apiUrl}/customer/orders/${order.id}`, {
          headers: { Authorization: `Bearer ${token}` },
          timeout: config.requestTimeoutMs,
        });
        const items = res.data?.items || res.data?.order_items || [];
        items.forEach((item: any) => {
          addItem({
            menu_item_id: item.menu_item_id,
            name: item.item_name || item.name,
            price: parseFloat(item.price),
            quantity: item.quantity,
          });
        });
        router.push('/(customer)/cart');
      } catch {
        // silently fail
      }
    },
    [addItem, router, token]
  );

  // ─── Rating ───────────────────────────────────────────────────────────

  const submitRating = useCallback(
    async (orderId: number) => {
      if (!ratingValue) return;
      setSubmittingRating(true);
      try {
        await axios.post(
          `${config.apiUrl}/customer/orders/${orderId}/feedback`,
          { rating: ratingValue },
          { headers: { Authorization: `Bearer ${token}` }, timeout: config.requestTimeoutMs }
        );
        setOrders(prev =>
          prev.map(o => (o.id === orderId ? { ...o, feedback_rating: ratingValue } : o))
        );
        setRatingOrder(null);
        setRatingValue(0);
      } catch {
        // silent
      } finally {
        setSubmittingRating(false);
      }
    },
    [ratingValue, token]
  );

  // ─── Not Authenticated ────────────────────────────────────────────────

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Order History</Text>
        </View>
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>{'\uD83D\uDCCB'}</Text>
          <Text style={styles.emptyTitle}>Sign in to see your orders</Text>
          <Text style={styles.emptySubtext}>
            Track past orders, reorder favorites, and rate your meals
          </Text>
          <Pressable
            style={styles.signInBtn}
            onPress={() => router.push('/(customer)/login')}
          >
            <Text style={styles.signInBtnText}>Sign In</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Loading ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Order History</Text>
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────

  const sym = '$';

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Order History</Text>
      </View>

      {/* Date Filters */}
      <View style={styles.filterRow}>
        {DATE_FILTERS.map(f => (
          <Pressable
            key={f.key}
            style={[styles.filterBtn, dateFilter === f.key && styles.filterBtnActive]}
            onPress={() => setDateFilter(f.key)}
          >
            <Text style={[styles.filterText, dateFilter === f.key && styles.filterTextActive]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {error && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchOrders}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      )}

      {!error && filteredOrders.length === 0 && (
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>{'\uD83D\uDCCB'}</Text>
          <Text style={styles.emptyTitle}>No orders yet</Text>
          <Text style={styles.emptySubtext}>Your order history will appear here</Text>
        </View>
      )}

      {!error && filteredOrders.length > 0 && (
        <FlatList
          data={filteredOrders}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.accent}
            />
          }
          renderItem={({ item: order }) => {
            const statusColor = STATUS_COLORS[order.status] || theme.textMuted;
            const isExpanded = expandedOrder === order.id;
            const isRating = ratingOrder === order.id;

            return (
              <Pressable
                style={styles.orderCard}
                onPress={() => setExpandedOrder(isExpanded ? null : order.id)}
              >
                {/* Header */}
                <View style={styles.orderHeader}>
                  <View>
                    <Text style={styles.orderNumber}>#{order.order_number}</Text>
                    <Text style={styles.orderDate}>
                      {new Date(order.created_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </Text>
                  </View>
                  <View style={styles.orderHeaderRight}>
                    <View style={[styles.statusBadge, { backgroundColor: statusColor + '20' }]}>
                      <Text style={[styles.statusText, { color: statusColor }]}>
                        {order.status.replace('_', ' ')}
                      </Text>
                    </View>
                    <Text style={styles.orderTotal}>
                      {sym}{Number(order.total_amount).toFixed(2)}
                    </Text>
                  </View>
                </View>

                {/* Summary */}
                <View style={styles.orderSummary}>
                  {order.item_count && (
                    <Text style={styles.orderItemCount}>{order.item_count} items</Text>
                  )}
                  {order.order_type && (
                    <Text style={styles.orderType}>
                      {order.order_type === 'delivery' ? '\uD83D\uDE97' : order.order_type === 'dine_in' ? '\uD83C\uDF7D' : '\uD83C\uDFEA'}{' '}
                      {order.order_type.replace('_', ' ')}
                    </Text>
                  )}
                </View>

                {/* Existing Rating */}
                {order.feedback_rating && (
                  <View style={styles.existingRating}>
                    <StarRating rating={order.feedback_rating} onChange={() => {}} disabled theme={theme} />
                  </View>
                )}

                {/* Expanded Details */}
                {isExpanded && order.items && (
                  <View style={styles.expandedItems}>
                    {order.items.map((item, idx) => (
                      <View key={idx} style={styles.expandedItem}>
                        <Text style={styles.expandedItemQty}>{item.quantity}x</Text>
                        <Text style={styles.expandedItemName}>{item.item_name}</Text>
                        <Text style={styles.expandedItemPrice}>
                          {sym}{(item.price * item.quantity).toFixed(2)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Actions */}
                <View style={styles.orderActions}>
                  {/* Track */}
                  {['pending', 'preparing', 'ready', 'out_for_delivery'].includes(order.status) && (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => router.push(`/(customer)/track/${order.order_number}` as any)}
                    >
                      <Text style={styles.actionBtnText}>{'\uD83D\uDCCD'} Track</Text>
                    </Pressable>
                  )}

                  {/* Reorder */}
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() => handleReorder(order)}
                  >
                    <Text style={styles.actionBtnText}>{'\uD83D\uDD01'} Reorder</Text>
                  </Pressable>

                  {/* Rate */}
                  {order.status === 'completed' && !order.feedback_rating && (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => {
                        setRatingOrder(isRating ? null : order.id);
                        setRatingValue(0);
                      }}
                    >
                      <Text style={styles.actionBtnText}>{'\u2605'} Rate</Text>
                    </Pressable>
                  )}
                </View>

                {/* Rating Input */}
                {isRating && (
                  <View style={styles.ratingSection}>
                    <Text style={styles.ratingLabel}>How was your order?</Text>
                    <StarRating rating={ratingValue} onChange={setRatingValue} theme={theme} />
                    {ratingValue > 0 && (
                      <Pressable
                        style={[styles.submitRatingBtn, submittingRating && { opacity: 0.6 }]}
                        onPress={() => submitRating(order.id)}
                        disabled={submittingRating}
                      >
                        <Text style={styles.submitRatingText}>
                          {submittingRating ? 'Submitting...' : 'Submit Rating'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  title: { color: theme.text, fontSize: 26, fontWeight: '800' },

  // Filters
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginBottom: 8 },
  filterBtn: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
  },
  filterBtnActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  filterText: { color: theme.textMuted, fontSize: 13, fontWeight: '600' },
  filterTextActive: { color: '#fff' },

  // Error
  errorCard: { margin: 16, alignItems: 'center' },
  errorText: { color: theme.error, fontSize: 14, marginBottom: 10 },
  retryBtn: { backgroundColor: theme.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
  retryBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  // Empty
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyIcon: { fontSize: 56, marginBottom: 16 },
  emptyTitle: { color: theme.text, fontSize: 20, fontWeight: '800' },
  emptySubtext: { color: theme.textMuted, fontSize: 15, marginTop: 8, textAlign: 'center' },
  signInBtn: {
    backgroundColor: theme.accent, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 12, marginTop: 20,
  },
  signInBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // List
  list: { paddingHorizontal: 16, paddingBottom: 20, gap: 10 },

  // Order Card
  orderCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: theme.border,
  },
  orderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  orderNumber: { color: theme.text, fontSize: 16, fontWeight: '700' },
  orderDate: { color: theme.textMuted, fontSize: 12, marginTop: 2 },
  orderHeaderRight: { alignItems: 'flex-end' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  orderTotal: { color: theme.accent, fontSize: 18, fontWeight: '800', marginTop: 4 },

  orderSummary: { flexDirection: 'row', gap: 12, marginTop: 8 },
  orderItemCount: { color: theme.textSecondary, fontSize: 13 },
  orderType: { color: theme.textSecondary, fontSize: 13 },

  existingRating: { marginTop: 8 },

  // Expanded Items
  expandedItems: {
    marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border,
  },
  expandedItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  expandedItemQty: { color: theme.textMuted, fontSize: 13, fontWeight: '700', width: 30 },
  expandedItemName: { flex: 1, color: theme.textSecondary, fontSize: 13 },
  expandedItemPrice: { color: theme.text, fontSize: 13, fontWeight: '600' },

  // Actions
  orderActions: {
    flexDirection: 'row', gap: 8, marginTop: 12, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: theme.border,
  },
  actionBtn: {
    paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.surface,
    borderRadius: 10, borderWidth: 1, borderColor: theme.border,
  },
  actionBtnText: { color: theme.accent, fontSize: 13, fontWeight: '600' },

  // Rating
  ratingSection: {
    marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border,
    alignItems: 'center',
  },
  ratingLabel: { color: theme.textSecondary, fontSize: 14, fontWeight: '600', marginBottom: 8 },
  starRow: { flexDirection: 'row', gap: 4 },
  starBtn: { padding: 4 },
  starText: { fontSize: 28, color: theme.border },
  starTextActive: { color: theme.warning },
  submitRatingBtn: {
    backgroundColor: theme.accent, paddingHorizontal: 20, paddingVertical: 10,
    borderRadius: 10, marginTop: 10,
  },
  submitRatingText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
