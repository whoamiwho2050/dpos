import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as api from '@/lib/api';

type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'collected' | 'cancelled';

interface OrderItem {
  name: string;
  quantity: number;
  unit_price_cents: number;
  notes?: string;
}

interface Order {
  id: number;
  consumer_name: string;
  status: OrderStatus;
  total_cents: number;
  pickup_time?: string;
  special_instructions?: string;
  items: OrderItem[];
  created_at: string;
}

const STATUS_COLORS: Record<OrderStatus, string> = {
  pending: '#f59e0b',
  confirmed: '#3b82f6',
  preparing: '#8b5cf6',
  ready: '#22c55e',
  collected: '#6b7280',
  cancelled: '#ef4444',
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  collected: 'Collected',
  cancelled: 'Cancelled',
};

const NEXT_STATUS: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  pending: { status: 'confirmed', label: 'Accept' },
  confirmed: { status: 'preparing', label: 'Start Preparing' },
  preparing: { status: 'ready', label: 'Mark Ready' },
  ready: { status: 'collected', label: 'Mark Collected' },
};

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<'active' | 'all'>('active');

  const fetchOrders = useCallback(async () => {
    try {
      const data = await api.getVendorOrders();
      setOrders(data);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to load orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchOrders();
  }, [fetchOrders]);

  const handleAdvanceStatus = useCallback(
    async (order: Order, nextStatus: OrderStatus) => {
      setUpdatingId(order.id);
      try {
        await api.updateOrderStatus(order.id, nextStatus);
        setOrders(prev =>
          prev.map(o => (o.id === order.id ? { ...o, status: nextStatus } : o))
        );
      } catch (err: any) {
        Alert.alert('Error', err.response?.data?.error || 'Failed to update order.');
      } finally {
        setUpdatingId(null);
      }
    },
    []
  );

  const handleReject = useCallback(
    async (order: Order) => {
      Alert.alert(
        'Cancel Order',
        'Are you sure you want to cancel this order?',
        [
          { text: 'No', style: 'cancel' },
          {
            text: 'Cancel Order',
            style: 'destructive',
            onPress: async () => {
              setUpdatingId(order.id);
              try {
                await api.updateOrderStatus(order.id, 'cancelled');
                setOrders(prev =>
                  prev.map(o => (o.id === order.id ? { ...o, status: 'cancelled' } : o))
                );
              } catch (err: any) {
                Alert.alert('Error', err.response?.data?.error || 'Failed to cancel order.');
              } finally {
                setUpdatingId(null);
              }
            },
          },
        ]
      );
    },
    []
  );

  const filteredOrders = orders.filter(o => {
    if (filter === 'active') {
      return !['collected', 'cancelled'].includes(o.status);
    }
    return true;
  });

  const renderOrder = ({ item: order }: { item: Order }) => {
    const next = NEXT_STATUS[order.status];
    const isUpdating = updatingId === order.id;

    return (
      <View style={styles.orderCard}>
        {/* Header */}
        <View style={styles.orderHeader}>
          <View>
            <Text style={styles.orderCustomer}>{order.consumer_name}</Text>
            <Text style={styles.orderTime}>{formatTime(order.created_at)}</Text>
          </View>
          <View style={styles.statusBadgeWrapper}>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: STATUS_COLORS[order.status] + '22' },
              ]}
            >
              <Text
                style={[styles.statusText, { color: STATUS_COLORS[order.status] }]}
              >
                {STATUS_LABELS[order.status]}
              </Text>
            </View>
          </View>
        </View>

        {/* Items */}
        <View style={styles.itemsSection}>
          {order.items.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <Text style={styles.itemQty}>{item.quantity}x</Text>
              <Text style={styles.itemName} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.itemPrice}>{formatCents(item.unit_price_cents * item.quantity)}</Text>
            </View>
          ))}
        </View>

        {/* Total + pickup */}
        <View style={styles.orderFooter}>
          <Text style={styles.totalText}>Total: {formatCents(order.total_cents)}</Text>
          {order.pickup_time ? (
            <Text style={styles.pickupText}>
              <Ionicons name="time-outline" size={12} /> Pickup:{' '}
              {formatTime(order.pickup_time)}
            </Text>
          ) : null}
        </View>

        {order.special_instructions ? (
          <View style={styles.instructionsBox}>
            <Ionicons name="chatbubble-outline" size={13} color="#777" />
            <Text style={styles.instructionsText}> {order.special_instructions}</Text>
          </View>
        ) : null}

        {/* Actions */}
        {(next || order.status === 'pending') && (
          <View style={styles.actions}>
            {order.status === 'pending' && (
              <TouchableOpacity
                style={[styles.rejectBtn, isUpdating && styles.btnDisabled]}
                onPress={() => handleReject(order)}
                disabled={isUpdating}
              >
                <Text style={styles.rejectBtnText}>Reject</Text>
              </TouchableOpacity>
            )}
            {next && (
              <TouchableOpacity
                style={[styles.advanceBtn, isUpdating && styles.btnDisabled]}
                onPress={() => handleAdvanceStatus(order, next.status)}
                disabled={isUpdating}
              >
                {isUpdating ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.advanceBtnText}>{next.label}</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Filter tabs */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'active' && styles.filterTabActive]}
          onPress={() => setFilter('active')}
        >
          <Text
            style={[styles.filterTabText, filter === 'active' && styles.filterTabTextActive]}
          >
            Active
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'all' && styles.filterTabActive]}
          onPress={() => setFilter('all')}
        >
          <Text
            style={[styles.filterTabText, filter === 'all' && styles.filterTabTextActive]}
          >
            All
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredOrders}
        keyExtractor={item => String(item.id)}
        renderItem={renderOrder}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={48} color="#ddd" />
            <Text style={styles.emptyText}>No orders to show</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f7',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  filterTab: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
  },
  filterTabActive: {
    backgroundColor: '#FF6B35',
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#777',
  },
  filterTabTextActive: {
    color: '#fff',
  },
  list: {
    padding: 12,
    paddingBottom: 28,
  },
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  orderCustomer: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  orderTime: {
    fontSize: 12,
    color: '#aaa',
    marginTop: 2,
  },
  statusBadgeWrapper: {},
  statusBadge: {
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  itemsSection: {
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingTop: 10,
    marginBottom: 10,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  itemQty: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FF6B35',
    width: 28,
  },
  itemName: {
    flex: 1,
    fontSize: 13,
    color: '#333',
  },
  itemPrice: {
    fontSize: 13,
    fontWeight: '600',
    color: '#555',
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingTop: 10,
  },
  totalText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  pickupText: {
    fontSize: 12,
    color: '#888',
  },
  instructionsBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
  },
  instructionsText: {
    fontSize: 12,
    color: '#777',
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  rejectBtn: {
    flex: 0,
    borderWidth: 1.5,
    borderColor: '#ef4444',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  rejectBtnText: {
    color: '#ef4444',
    fontWeight: '700',
    fontSize: 14,
  },
  advanceBtn: {
    flex: 1,
    backgroundColor: '#FF6B35',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  advanceBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  emptyBox: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyText: {
    color: '#ccc',
    fontSize: 15,
    marginTop: 12,
  },
});
