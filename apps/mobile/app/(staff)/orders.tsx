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

const STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; color: string; bgColor: string }
> = {
  pending: { label: 'Pending', color: COLORS.warning, bgColor: COLORS.warning + '22' },
  preparing: { label: 'Preparing', color: COLORS.accent, bgColor: COLORS.accent + '22' },
  ready: { label: 'Ready', color: COLORS.success, bgColor: COLORS.success + '22' },
  completed: { label: 'Completed', color: COLORS.textSecondary, bgColor: COLORS.textSecondary + '22' },
  cancelled: { label: 'Cancelled', color: COLORS.error, bgColor: COLORS.error + '22' },
};

const TAB_CONFIG: { key: string; label: string }[] = [
  { key: 'active', label: 'Active' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
  { key: 'all', label: 'All' },
];

const ORDER_TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  dine_in: { label: 'Dine-In', color: COLORS.dinein },
  takeaway: { label: 'Takeaway', color: COLORS.takeaway },
  delivery: { label: 'Delivery', color: COLORS.delivery },
};

const ACTION_MAP: Partial<
  Record<OrderStatus, { label: string; nextStatus: OrderStatus; color: string }>
> = {
  pending: { label: 'Start Preparing', nextStatus: 'preparing', color: COLORS.accent },
  preparing: { label: 'Mark Ready', nextStatus: 'ready', color: COLORS.success },
  ready: { label: 'Complete', nextStatus: 'completed', color: COLORS.success },
};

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
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [orderDetail, setOrderDetail] = useState<Order | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);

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
      const statusCfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
      const typeCfg = ORDER_TYPE_CONFIG[order.order_type || 'takeaway'] || ORDER_TYPE_CONFIG.takeaway;
      const action = ACTION_MAP[order.status];
      const isExpanded = expandedOrderId === order.id;
      const isUpdating = updatingOrderId === order.id;

      return (
        <Pressable style={styles.orderCard} onPress={() => toggleExpand(order.id)}>
          {/* Header row */}
          <View style={styles.orderHeader}>
            <View style={styles.orderIdRow}>
              <Text style={styles.orderNumber}>#{order.order_number}</Text>
              {/* Order type badge */}
              <View style={[styles.typeBadge, { backgroundColor: typeCfg.color + '22' }]}>
                <Text style={[styles.typeBadgeText, { color: typeCfg.color }]}>
                  {typeCfg.label}
                </Text>
              </View>
              {/* Table badge */}
              {order.table_number && (
                <View style={styles.tableBadge}>
                  <Text style={styles.tableBadgeText}>T{order.table_number}</Text>
                </View>
              )}
            </View>
            {/* Status badge */}
            <View style={[styles.statusBadge, { backgroundColor: statusCfg.bgColor }]}>
              <View style={[styles.statusDot, { backgroundColor: statusCfg.color }]} />
              <Text style={[styles.statusText, { color: statusCfg.color }]}>
                {statusCfg.label}
              </Text>
            </View>
          </View>

          {/* Customer */}
          {order.customer_name && (
            <Text style={styles.customerName}>{order.customer_name}</Text>
          )}

          {/* Items summary */}
          <View style={styles.itemsList}>
            {(order.items || []).slice(0, 3).map((item, idx) => (
              <Text key={idx} style={styles.itemLine}>
                {item.quantity}x {item.menu_item_name || (item as any).name}
              </Text>
            ))}
            {(order.item_count || (order.items?.length || 0)) > 3 && (
              <Text style={styles.moreItems}>
                +{(order.item_count || order.items!.length) - 3} more items
              </Text>
            )}
          </View>

          {/* Footer: time + total */}
          <View style={styles.orderFooter}>
            <Text style={styles.orderTime}>{getTimeAgo(order.created_at)}</Text>
            <Text style={styles.orderTotal}>
              ${parseFloat(String(order.total_amount || 0)).toFixed(2)}
            </Text>
          </View>

          {/* Expanded detail */}
          {isExpanded && orderDetail && orderDetail.id === order.id && (
            <View style={styles.expandedSection}>
              <View style={styles.expandedDivider} />
              {/* Full item list */}
              {(orderDetail.items || []).map((item, idx) => (
                <View key={idx} style={styles.detailItemRow}>
                  <View style={styles.detailItemInfo}>
                    <Text
                      style={[
                        styles.detailItemName,
                        item.voided_at && styles.voidedText,
                      ]}
                    >
                      {item.quantity}x {item.menu_item_name}
                      {item.voided_at ? ' [VOID]' : ''}
                    </Text>
                    {item.modifiers && item.modifiers.length > 0 && (
                      <Text style={styles.detailItemMods}>
                        {item.modifiers.map((m) => m.name).join(', ')}
                      </Text>
                    )}
                    {item.special_instructions && (
                      <Text style={styles.detailItemNotes}>{item.special_instructions}</Text>
                    )}
                  </View>
                  <Text style={styles.detailItemPrice}>
                    ${(parseFloat(String(item.price)) * item.quantity).toFixed(2)}
                  </Text>
                </View>
              ))}

              {/* Payment status */}
              {orderDetail.payment_status && (
                <View style={styles.paymentRow}>
                  <Text style={styles.paymentLabel}>Payment</Text>
                  <Text
                    style={[
                      styles.paymentValue,
                      {
                        color:
                          orderDetail.payment_status === 'paid'
                            ? COLORS.success
                            : COLORS.warning,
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
                <View style={styles.paymentRow}>
                  <Text style={styles.paymentLabel}>Phone</Text>
                  <Text style={styles.paymentValue}>{orderDetail.customer_phone}</Text>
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
                  <ActivityIndicator color={COLORS.text} size="small" />
                ) : (
                  <Text style={styles.actionBtnText}>{action.label}</Text>
                )}
              </Pressable>
            )}

            {order.status !== 'completed' && order.status !== 'cancelled' && (
              <Pressable
                style={[styles.actionBtn, styles.cancelBtn]}
                onPress={() => cancelOrder(order)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            )}

            {order.status === 'ready' && order.order_type === 'dine_in' && (
              <Pressable
                style={[styles.actionBtn, { backgroundColor: COLORS.dinein }]}
                onPress={() => updateOrderStatus(order.id, 'completed')}
              >
                <Text style={styles.actionBtnText}>Serve</Text>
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
    ]
  );

  // --------------------------------------------------
  // Main render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      <OfflineBanner />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Orders</Text>
        <Text style={styles.orderCount}>{filteredOrders.length} orders</Text>
      </View>

      {/* Search */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search order # or customer..."
          placeholderTextColor={COLORS.textSecondary}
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
              style={[styles.tab, isActive && styles.tabActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                {tab.label}
              </Text>
              {count > 0 && (
                <View style={[styles.tabBadge, isActive && styles.tabBadgeActive]}>
                  <Text style={[styles.tabBadgeText, isActive && styles.tabBadgeTextActive]}>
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
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchOrders}>
            <Text style={styles.errorRetry}>Retry</Text>
          </Pressable>
        </View>
      )}

      {/* Loading */}
      {loading && orders.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading orders...</Text>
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
              tintColor={COLORS.accent}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📦</Text>
              <Text style={styles.emptyTitle}>No orders found</Text>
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
    backgroundColor: COLORS.background,
  },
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
  orderCount: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  // Search
  searchBar: {
    paddingHorizontal: 12,
    marginBottom: 8,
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
  // Tab bar
  tabBarScroll: {
    maxHeight: 44,
    marginBottom: 8,
  },
  tabBarContent: {
    paddingHorizontal: 12,
    gap: 6,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  tabActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  tabText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: COLORS.text,
  },
  tabBadge: {
    backgroundColor: COLORS.border,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  tabBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  tabBadgeText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: 'bold',
  },
  tabBadgeTextActive: {
    color: COLORS.text,
  },
  // Error
  errorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.error + '22',
    marginHorizontal: 12,
    marginBottom: 8,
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
  // Loading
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
  // List
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 32,
  },
  // Empty
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  emptyTitle: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptySub: {
    color: '#555',
    fontSize: 13,
    marginTop: 4,
  },
  // Order card
  orderCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  orderIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  orderNumber: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  tableBadge: {
    backgroundColor: COLORS.border,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tableBadgeText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  customerName: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginBottom: 6,
  },
  itemsList: {
    marginBottom: 10,
    gap: 2,
  },
  itemLine: {
    color: '#ccc',
    fontSize: 13,
  },
  moreItems: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontStyle: 'italic',
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
  },
  orderTime: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  orderTotal: {
    color: COLORS.accent,
    fontSize: 18,
    fontWeight: 'bold',
  },
  // Expanded detail
  expandedSection: {
    marginTop: 10,
  },
  expandedDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginBottom: 10,
  },
  detailItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 4,
  },
  detailItemInfo: {
    flex: 1,
    marginRight: 8,
  },
  detailItemName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '500',
  },
  voidedText: {
    textDecorationLine: 'line-through',
    color: COLORS.error,
  },
  detailItemMods: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  detailItemNotes: {
    color: COLORS.warning,
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
  },
  detailItemPrice: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: 6,
  },
  paymentLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  paymentValue: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  // Action buttons
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  cancelBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.error,
    flex: 0,
    paddingHorizontal: 16,
  },
  cancelBtnText: {
    color: COLORS.error,
    fontSize: 13,
    fontWeight: '700',
  },
});
