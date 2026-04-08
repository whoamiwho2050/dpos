import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  Modal,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useApi } from '@/hooks/useApi';
import { useSocketEvent } from '@/hooks/useSocket';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { Icon } from '@/components/ui/Icon';
import { StatusChip } from '@/components/ui/StatusChip';
import { GlassCard } from '@/components/ui/GlassCard';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

interface OrderItem {
  id: number;
  menu_item_name: string;
  quantity: number;
  price: number;
  modifiers?: { id: number; name: string; price: number }[];
  special_instructions?: string;
  voided_at?: string;
}

interface Order {
  id: number;
  order_number: string;
  status: OrderStatus;
  order_type?: string;
  items?: OrderItem[];
  item_count?: number;
  total_amount: number;
  created_at: string;
  table_number?: string;
  customer_name?: string;
  customer_phone?: string;
  payment_status?: string;
  covers?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const TAB_CONFIG: { key: string; label: string }[] = [
  { key: 'active', label: 'Active' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
  { key: 'all', label: 'All' },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function OrdersScreen() {
  const api = useApi();
  const theme = useTheme();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [orderDetail, setOrderDetail] = useState<Order | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);

  const ORDER_TYPE_CONFIG: Record<string, { label: string; color: string }> = {
    dine_in: { label: 'Dine-In', color: theme.orderDineIn },
    takeaway: { label: 'Takeaway', color: theme.orderTakeaway },
    delivery: { label: 'Delivery', color: theme.orderDelivery },
  };

  const ACTION_MAP: Partial<
    Record<OrderStatus, { label: string; nextStatus: OrderStatus; color: string }>
  > = {
    pending: { label: 'Start Preparing', nextStatus: 'preparing', color: theme.accent },
    preparing: { label: 'Mark Ready', nextStatus: 'ready', color: theme.success },
    ready: { label: 'Complete', nextStatus: 'completed', color: theme.success },
  };

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchOrders = useCallback(async () => {
    try {
      setError(null);
      let res;
      if (activeTab === 'active') {
        res = await api.get('/orders/active');
      } else if (activeTab === 'all') {
        res = await api.get('/orders');
      } else {
        res = await api.get(`/orders?status=${activeTab}`);
      }
      const data = Array.isArray(res.data) ? res.data : [];
      setOrders(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load orders');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [api, activeTab]);

  useEffect(() => {
    setLoading(true);
    fetchOrders();
  }, [activeTab]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  }, [fetchOrders]);

  // Socket: real-time updates
  useSocketEvent(
    'orders:updated',
    useCallback(() => {
      fetchOrders();
    }, [fetchOrders])
  );

  useSocketEvent(
    'order:status-updated',
    useCallback(
      (data: any) => {
        if (data?.id) {
          setOrders((prev) => prev.map((o) => (o.id === data.id ? { ...o, ...data } : o)));
        }
      },
      []
    )
  );

  // --------------------------------------------------
  // Tab badge counts
  // --------------------------------------------------
  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    orders.forEach((o) => {
      counts[o.status] = (counts[o.status] || 0) + 1;
    });
    counts.active = (counts.pending || 0) + (counts.preparing || 0) + (counts.ready || 0);
    counts.all = orders.length;
    return counts;
  }, [orders]);

  // --------------------------------------------------
  // Filtered & searched orders
  // --------------------------------------------------
  const filteredOrders = useMemo(() => {
    let result = orders;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (o) =>
          o.order_number?.toLowerCase().includes(q) ||
          o.customer_name?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [orders, searchQuery]);

  // --------------------------------------------------
  // Actions
  // --------------------------------------------------
  const updateOrderStatus = useCallback(
    async (orderId: number, newStatus: OrderStatus) => {
      setUpdatingOrderId(orderId);
      try {
        await api.put(`/orders/${orderId}/status`, { status: newStatus });
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
        );
      } catch (err: any) {
        if (err.response?.status === 409) {
          Alert.alert('Conflict', 'Order is being modified on another terminal. Refreshing...');
          fetchOrders();
        } else {
          Alert.alert('Error', err.response?.data?.error || err.message || 'Failed to update');
        }
      } finally {
        setUpdatingOrderId(null);
      }
    },
    [api, fetchOrders]
  );

  const cancelOrder = useCallback(
    (order: Order) => {
      Alert.alert('Cancel Order', `Cancel order #${order.order_number}?`, [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: () => updateOrderStatus(order.id, 'cancelled'),
        },
      ]);
    },
    [updateOrderStatus]
  );

  const loadOrderDetail = useCallback(
    async (orderId: number) => {
      try {
        const res = await api.get(`/orders/${orderId}`);
        setOrderDetail(res.data);
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Failed to load order details');
      }
    },
    [api]
  );

  const toggleExpand = useCallback(
    (orderId: number) => {
      if (expandedOrderId === orderId) {
        setExpandedOrderId(null);
        return;
      }
      setExpandedOrderId(orderId);
      loadOrderDetail(orderId);
    },
    [expandedOrderId, loadOrderDetail]
  );

  // --------------------------------------------------
  // Render order card
  // --------------------------------------------------
  const renderOrder = useCallback(
    ({ item: order }: { item: Order }) => {
      const typeCfg = ORDER_TYPE_CONFIG[order.order_type || 'takeaway'] || ORDER_TYPE_CONFIG.takeaway;
      const action = ACTION_MAP[order.status];
      const isExpanded = expandedOrderId === order.id;
      const isUpdating = updatingOrderId === order.id;

      return (
        <Pressable
          style={[styles.orderCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={() => toggleExpand(order.id)}
        >
          {/* Header row */}
          <View style={styles.orderHeader}>
            <View style={styles.orderIdRow}>
              <Text style={[styles.orderNumber, { color: theme.text }]}>#{order.order_number}</Text>
              {/* Order type badge */}
              <View style={[styles.typeBadge, { backgroundColor: typeCfg.color + '22' }]}>
                <Text style={[styles.typeBadgeText, { color: typeCfg.color }]}>
                  {typeCfg.label}
                </Text>
              </View>
              {/* Table badge */}
              {order.table_number && (
                <View style={[styles.tableBadge, { backgroundColor: theme.border }]}>
                  <Text style={[styles.tableBadgeText, { color: theme.textSecondary }]}>T{order.table_number}</Text>
                </View>
              )}
            </View>
            {/* Status badge */}
            <StatusChip status={order.status} />
          </View>

          {/* Customer */}
          {order.customer_name && (
            <Text style={[styles.customerName, { color: theme.textSecondary }]}>{order.customer_name}</Text>
          )}

          {/* Items summary */}
          <View style={styles.itemsList}>
            {Array.isArray(order.items) && order.items.slice(0, 3).map((item, idx) => (
              <Text key={idx} style={[styles.itemLine, { color: theme.textSecondary }]}>
                {item.quantity}x {item.menu_item_name || (item as any).name}
              </Text>
            ))}
            {(order.item_count || (Array.isArray(order.items) ? order.items.length : 0)) > 3 && (
              <Text style={[styles.moreItems, { color: theme.textSecondary }]}>
                +{(order.item_count || (Array.isArray(order.items) ? order.items.length : 0)) - 3} more items
              </Text>
            )}
          </View>

          {/* Footer: time + total */}
          <View style={[styles.orderFooter, { borderTopColor: theme.border }]}>
            <Text style={[styles.orderTime, { color: theme.textSecondary }]}>{getTimeAgo(order.created_at)}</Text>
            <Text style={[styles.orderTotal, { color: theme.accent }]}>
              ${parseFloat(String(order.total_amount || 0)).toFixed(2)}
            </Text>
          </View>

          {/* Expanded detail */}
          {isExpanded && orderDetail && orderDetail.id === order.id && (
            <View style={styles.expandedSection}>
              <View style={[styles.expandedDivider, { backgroundColor: theme.border }]} />
              {/* Full item list */}
              {(orderDetail.items || []).map((item, idx) => (
                <View key={idx} style={styles.detailItemRow}>
                  <View style={styles.detailItemInfo}>
                    <Text
                      style={[
                        styles.detailItemName,
                        { color: theme.text },
                        item.voided_at && { textDecorationLine: 'line-through' as const, color: theme.error },
                      ]}
                    >
                      {item.quantity}x {item.menu_item_name}
                      {item.voided_at ? ' [VOID]' : ''}
                    </Text>
                    {item.modifiers && item.modifiers.length > 0 && (
                      <Text style={[styles.detailItemMods, { color: theme.textSecondary }]}>
                        {item.modifiers.map((m) => m.name).join(', ')}
                      </Text>
                    )}
                    {item.special_instructions && (
                      <Text style={[styles.detailItemNotes, { color: theme.warning }]}>{item.special_instructions}</Text>
                    )}
                  </View>
                  <Text style={[styles.detailItemPrice, { color: theme.text }]}>
                    ${(parseFloat(String(item.price)) * item.quantity).toFixed(2)}
                  </Text>
                </View>
              ))}

              {/* Payment status */}
              {orderDetail.payment_status && (
                <View style={[styles.paymentRow, { borderTopColor: theme.border }]}>
                  <Text style={[styles.paymentLabel, { color: theme.textSecondary }]}>Payment</Text>
                  <Text
                    style={[
                      styles.paymentValue,
                      {
                        color:
                          orderDetail.payment_status === 'paid'
                            ? theme.success
                            : theme.warning,
                      },
                    ]}
                  >
                    {orderDetail.payment_status.charAt(0).toUpperCase() +
                      orderDetail.payment_status.slice(1)}
                  </Text>
                </View>
              )}

              {/* Customer info */}
              {orderDetail.customer_phone && (
                <View style={[styles.paymentRow, { borderTopColor: theme.border }]}>
                  <Text style={[styles.paymentLabel, { color: theme.textSecondary }]}>Phone</Text>
                  <Text style={[styles.paymentValue, { color: theme.text }]}>{orderDetail.customer_phone}</Text>
                </View>
              )}
            </View>
          )}

          {/* Action buttons */}
          <View style={styles.actionRow}>
            {action && (
              <Pressable
                style={[styles.actionBtn, { backgroundColor: action.color }]}
                onPress={() => updateOrderStatus(order.id, action.nextStatus)}
                disabled={isUpdating}
              >
                {isUpdating ? (
                  <ActivityIndicator color={theme.text} size="small" />
                ) : (
                  <Text style={[styles.actionBtnText, { color: theme.text }]}>{action.label}</Text>
                )}
              </Pressable>
            )}

            {order.status !== 'completed' && order.status !== 'cancelled' && (
              <Pressable
                style={[styles.actionBtn, styles.cancelBtn, { borderColor: theme.error }]}
                onPress={() => cancelOrder(order)}
              >
                <Text style={[styles.cancelBtnText, { color: theme.error }]}>Cancel</Text>
              </Pressable>
            )}

            {order.status === 'ready' && order.order_type === 'dine_in' && (
              <Pressable
                style={[styles.actionBtn, { backgroundColor: theme.orderDineIn }]}
                onPress={() => updateOrderStatus(order.id, 'completed')}
              >
                <Text style={[styles.actionBtnText, { color: theme.text }]}>Serve</Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      );
    },
    [
      expandedOrderId,
      orderDetail,
      updatingOrderId,
      toggleExpand,
      updateOrderStatus,
      cancelOrder,
      theme,
    ]
  );

  // --------------------------------------------------
  // Main render
  // --------------------------------------------------
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <OfflineBanner />

      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Orders</Text>
        <Text style={[styles.orderCount, { color: theme.textSecondary }]}>{filteredOrders.length} orders</Text>
      </View>

      {/* Search */}
      <View style={styles.searchBar}>
        <TextInput
          style={[styles.searchInput, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
          placeholder="Search order # or customer..."
          placeholderTextColor={theme.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
        />
      </View>

      {/* Tab bar with badge counts */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBarScroll}
        contentContainerStyle={styles.tabBarContent}
      >
        {TAB_CONFIG.map((tab) => {
          const count = tabCounts[tab.key] || 0;
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={[
                styles.tab,
                { backgroundColor: theme.surface, borderColor: theme.border },
                isActive && { backgroundColor: theme.accent, borderColor: theme.accent },
              ]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: theme.textSecondary },
                  isActive && { color: theme.text },
                ]}
              >
                {tab.label}
              </Text>
              {count > 0 && (
                <View
                  style={[
                    styles.tabBadge,
                    { backgroundColor: theme.border },
                    isActive && styles.tabBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBadgeText,
                      { color: theme.textSecondary },
                      isActive && { color: theme.text },
                    ]}
                  >
                    {count}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Error */}
      {error && (
        <View style={[styles.errorBanner, { backgroundColor: theme.error + '22' }]}>
          <Text style={[styles.errorText, { color: theme.error }]}>{error}</Text>
          <Pressable onPress={fetchOrders}>
            <Text style={[styles.errorRetry, { color: theme.accent }]}>Retry</Text>
          </Pressable>
        </View>
      )}

      {/* Loading */}
      {loading && orders.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>Loading orders...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderOrder}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.accent}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📦</Text>
              <Text style={[styles.emptyTitle, { color: theme.textSecondary }]}>No orders found</Text>
              <Text style={styles.emptySub}>
                {searchQuery ? 'Try a different search' : 'Orders will appear here once placed'}
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  headerTitle: {
    fontSize: typography.displayMedium.fontSize,
    fontWeight: typography.displayMedium.fontWeight,
  },
  orderCount: {
    fontSize: typography.bodyMedium.fontSize,
  },
  // Search
  searchBar: {
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  searchInput: {
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: typography.bodyMedium.fontSize,
    borderWidth: 1,
  },
  // Tab bar
  tabBarScroll: {
    maxHeight: 44,
    marginBottom: spacing.sm,
  },
  tabBarContent: {
    paddingHorizontal: spacing.md,
    gap: spacing.xs + 2,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    gap: spacing.xs + 2,
  },
  tabText: {
    fontSize: typography.labelLarge.fontSize,
    fontWeight: typography.labelLarge.fontWeight,
  },
  tabBadge: {
    borderRadius: radius.md,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xs + 2,
  },
  tabBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  tabBadgeText: {
    fontSize: typography.labelSmall.fontSize,
    fontWeight: 'bold',
  },
  // Error
  errorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm + 2,
  },
  errorText: {
    fontSize: typography.labelLarge.fontSize,
    flex: 1,
  },
  errorRetry: {
    fontSize: typography.labelLarge.fontSize,
    fontWeight: '700',
    marginLeft: spacing.md,
  },
  // Loading
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  loadingText: {
    fontSize: typography.bodyMedium.fontSize,
  },
  // List
  listContent: {
    padding: spacing.md,
    gap: spacing.md - 2,
    paddingBottom: 80,
  },
  // Empty
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: typography.bodyLarge.fontSize,
    fontWeight: '600',
  },
  emptySub: {
    color: '#555',
    fontSize: typography.labelLarge.fontSize,
    marginTop: spacing.xs,
  },
  // Order card
  orderCard: {
    borderRadius: radius.lg - 2,
    padding: spacing.lg,
    borderWidth: 1,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  orderIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  orderNumber: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  typeBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  typeBadgeText: {
    fontSize: typography.labelSmall.fontSize,
    fontWeight: '700',
  },
  tableBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  tableBadgeText: {
    fontSize: typography.labelSmall.fontSize,
    fontWeight: '600',
  },
  customerName: {
    fontSize: typography.labelLarge.fontSize,
    marginBottom: spacing.xs + 2,
  },
  itemsList: {
    marginBottom: spacing.md - 2,
    gap: 2,
  },
  itemLine: {
    fontSize: typography.labelLarge.fontSize,
  },
  moreItems: {
    fontSize: typography.bodySmall.fontSize,
    fontStyle: 'italic',
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: spacing.md - 2,
  },
  orderTime: {
    fontSize: typography.bodySmall.fontSize,
  },
  orderTotal: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  // Expanded detail
  expandedSection: {
    marginTop: spacing.md - 2,
  },
  expandedDivider: {
    height: 1,
    marginBottom: spacing.md - 2,
  },
  detailItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: spacing.xs,
  },
  detailItemInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  detailItemName: {
    fontSize: typography.labelLarge.fontSize,
    fontWeight: '500',
  },
  detailItemMods: {
    fontSize: typography.labelSmall.fontSize,
    marginTop: 2,
  },
  detailItemNotes: {
    fontSize: typography.labelSmall.fontSize,
    fontStyle: 'italic',
    marginTop: 2,
  },
  detailItemPrice: {
    fontSize: typography.labelLarge.fontSize,
    fontWeight: '600',
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs + 2,
    borderTopWidth: 1,
    marginTop: spacing.xs + 2,
  },
  paymentLabel: {
    fontSize: typography.bodySmall.fontSize,
  },
  paymentValue: {
    fontSize: typography.bodySmall.fontSize,
    fontWeight: '600',
  },
  // Action buttons
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md - 2,
  },
  actionBtn: {
    flex: 1,
    borderRadius: radius.sm + 2,
    paddingVertical: spacing.md - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: typography.labelLarge.fontSize,
    fontWeight: '700',
  },
  cancelBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    flex: 0,
    paddingHorizontal: spacing.lg,
  },
  cancelBtnText: {
    fontSize: typography.labelLarge.fontSize,
    fontWeight: '700',
  },
});
