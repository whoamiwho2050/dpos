import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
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
  modifiers?: { id: number; name: string }[];
  special_instructions?: string;
  voided_at?: string;
  course_id?: number;
}

interface Course {
  course_id: number;
  course_name: string;
  status: string;
  fired_at?: string;
  call_type?: string;
}

interface KitchenOrder {
  id: number;
  order_number: string;
  status: OrderStatus;
  order_type?: string;
  table_number?: string;
  customer_name?: string;
  created_at: string;
  items: OrderItem[];
  courses?: Course[];
  item_count?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e',
  card: '#16213e',
  cardLight: '#1e2a47',
  accent: '#6c63ff',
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

const URGENCY_THRESHOLDS = {
  green: 5,   // < 5 min
  yellow: 15, // 5-15 min
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getMinutesSince(dateStr: string): number {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
}

function formatElapsed(dateStr: string): string {
  const mins = getMinutesSince(dateStr);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function getUrgencyColor(dateStr: string): string {
  const mins = getMinutesSince(dateStr);
  if (mins < URGENCY_THRESHOLDS.green) return COLORS.success;
  if (mins < URGENCY_THRESHOLDS.yellow) return COLORS.warning;
  return COLORS.error;
}

function getOrderTypeLabel(type?: string): { label: string; color: string } {
  if (type === 'dine_in') return { label: 'Dine-In', color: COLORS.dinein };
  if (type === 'delivery') return { label: 'Delivery', color: COLORS.delivery };
  return { label: 'Takeaway', color: COLORS.takeaway };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function KitchenDisplayScreen() {
  const api = useApi();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState('all');
  const [stations, setStations] = useState<{ id: string; name: string }[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [, setTick] = useState(0);

  // Timer for updating elapsed times every 30s
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(interval);
  }, []);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchOrders = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/orders/active');
      const data = Array.isArray(res.data) ? res.data : [];

      // Enrich with course and item details
      const enriched = await Promise.all(
        data.map(async (order: any) => {
          try {
            const [detailRes, courseRes] = await Promise.all([
              api.get(`/orders/${order.id}`).catch(() => ({ data: null })),
              api.get(`/orders/${order.id}/courses`).catch(() => ({ data: [] })),
            ]);
            return {
              ...order,
              items: detailRes.data?.items || [],
              courses: courseRes.data || [],
            };
          } catch {
            return { ...order, items: [], courses: [] };
          }
        })
      );

      setOrders(enriched);
    } catch (err: any) {
      setError(err.message || 'Failed to load kitchen orders');
    } finally {
      setLoading(false);
    }
  }, [api]);

  const fetchStations = useCallback(async () => {
    try {
      const res = await api.get('/stations');
      if (res.data && Array.isArray(res.data)) {
        setStations(res.data.map((s: any) => ({ id: String(s.id), name: s.name })));
      }
    } catch {
      // Stations are optional, use defaults
      setStations([
        { id: 'grill', name: 'Grill' },
        { id: 'prep', name: 'Prep' },
        { id: 'fry', name: 'Fry' },
        { id: 'dessert', name: 'Dessert' },
      ]);
    }
  }, [api]);

  useEffect(() => {
    fetchOrders();
    fetchStations();
  }, []);

  // Auto-refresh every 15s
  useEffect(() => {
    const interval = setInterval(fetchOrders, 15000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  }, [fetchOrders]);

  // Socket events
  useSocketEvent('orders:updated', useCallback(() => fetchOrders(), [fetchOrders]));
  useSocketEvent('order:status-updated', useCallback(() => fetchOrders(), [fetchOrders]));
  useSocketEvent('order-courses:updated', useCallback(() => fetchOrders(), [fetchOrders]));
  useSocketEvent('course:fired', useCallback(() => fetchOrders(), [fetchOrders]));

  // --------------------------------------------------
  // Actions
  // --------------------------------------------------
  const updateOrderStatus = useCallback(
    async (orderId: number, status: string) => {
      try {
        await api.put(`/orders/${orderId}/status`, { status });
        fetchOrders();
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Failed to update order');
      }
    },
    [api, fetchOrders]
  );

  const updateCourseStatus = useCallback(
    async (orderId: number, courseId: number, status: string) => {
      try {
        await api.put(`/orders/${orderId}/courses/${courseId}/status`, { status });
        fetchOrders();
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Failed to update course');
      }
    },
    [api, fetchOrders]
  );

  const fireCourse = useCallback(
    async (orderId: number, courseId: number) => {
      try {
        await api.post(`/orders/${orderId}/courses/${courseId}/fire`);
        fetchOrders();
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Failed to fire course');
      }
    },
    [api, fetchOrders]
  );

  // Bump = mark order/item as done for this station
  const bumpOrder = useCallback(
    (order: KitchenOrder) => {
      if (order.status === 'pending') {
        updateOrderStatus(order.id, 'preparing');
      } else if (order.status === 'preparing') {
        updateOrderStatus(order.id, 'ready');
      } else if (order.status === 'ready') {
        updateOrderStatus(order.id, 'completed');
      }
    },
    [updateOrderStatus]
  );

  // --------------------------------------------------
  // Station tabs
  // --------------------------------------------------
  const allStations = useMemo(() => {
    return [{ id: 'all', name: 'All' }, ...stations];
  }, [stations]);

  // --------------------------------------------------
  // Kanban columns
  // --------------------------------------------------
  const ordersByStatus = useMemo(() => {
    return {
      pending: orders.filter((o) => o.status === 'pending'),
      preparing: orders.filter((o) => o.status === 'preparing'),
      ready: orders.filter((o) => o.status === 'ready'),
    };
  }, [orders]);

  // --------------------------------------------------
  // Render order card
  // --------------------------------------------------
  const renderKitchenCard = useCallback(
    (order: KitchenOrder) => {
      const urgencyColor = getUrgencyColor(order.created_at);
      const typeInfo = getOrderTypeLabel(order.order_type);
      const hasCourses = order.courses && order.courses.length > 0;

      return (
        <View
          key={order.id}
          style={[styles.kitchenCard, { borderLeftColor: urgencyColor, borderLeftWidth: 4 }]}
        >
          {/* Card header */}
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <Text style={styles.cardOrderNum}>#{order.order_number}</Text>
              <View style={[styles.typePill, { backgroundColor: typeInfo.color + '22' }]}>
                <Text style={[styles.typePillText, { color: typeInfo.color }]}>
                  {typeInfo.label}
                </Text>
              </View>
              {order.table_number && (
                <View style={styles.tablePill}>
                  <Text style={styles.tablePillText}>T{order.table_number}</Text>
                </View>
              )}
            </View>
            <View style={styles.cardHeaderRight}>
              <View style={[styles.timePill, { backgroundColor: urgencyColor + '22' }]}>
                <Text style={[styles.timePillText, { color: urgencyColor }]}>
                  {formatElapsed(order.created_at)}
                </Text>
              </View>
            </View>
          </View>

          {/* Customer */}
          {order.customer_name && (
            <Text style={styles.cardCustomer}>{order.customer_name}</Text>
          )}

          {/* Courses */}
          {hasCourses ? (
            <View style={styles.courseSection}>
              {order.courses!.map((course) => {
                const courseItems = order.items.filter((i) => i.course_id === course.course_id);
                const courseStatusColor =
                  course.status === 'fired'
                    ? COLORS.warning
                    : course.status === 'preparing'
                    ? COLORS.accent
                    : course.status === 'ready'
                    ? COLORS.success
                    : course.status === 'served'
                    ? COLORS.textSecondary
                    : '#555';

                return (
                  <View
                    key={course.course_id}
                    style={[styles.courseBlock, { borderColor: courseStatusColor }]}
                  >
                    <View style={styles.courseHeader}>
                      <Text style={[styles.courseName, { color: courseStatusColor }]}>
                        {course.course_name}
                      </Text>
                      <View style={[styles.courseStatusPill, { backgroundColor: courseStatusColor + '22' }]}>
                        <Text style={[styles.courseStatusText, { color: courseStatusColor }]}>
                          {course.status}
                        </Text>
                      </View>
                    </View>

                    {course.fired_at && course.status !== 'served' && (
                      <Text style={styles.firedTime}>
                        Fired {formatElapsed(course.fired_at)} ago
                      </Text>
                    )}

                    {/* Course items */}
                    {courseItems.map((item, idx) => (
                      <View key={idx} style={styles.kitchenItemRow}>
                        <Text
                          style={[
                            styles.kitchenItemText,
                            item.voided_at && styles.voidedItem,
                          ]}
                        >
                          {item.quantity}x {item.menu_item_name}
                          {item.voided_at ? ' [VOID]' : ''}
                        </Text>
                        {item.modifiers && item.modifiers.length > 0 && (
                          <Text style={styles.modifierText}>
                            + {item.modifiers.map((m) => m.name).join(', ')}
                          </Text>
                        )}
                        {item.special_instructions && (
                          <Text style={styles.instructionText}>
                            ** {item.special_instructions}
                          </Text>
                        )}
                      </View>
                    ))}

                    {/* Course action buttons */}
                    <View style={styles.courseActions}>
                      {course.status === 'waiting' && (
                        <Pressable
                          style={[styles.courseActionBtn, { backgroundColor: COLORS.warning }]}
                          onPress={() => fireCourse(order.id, course.course_id)}
                        >
                          <Text style={styles.courseActionText}>FIRE</Text>
                        </Pressable>
                      )}
                      {course.status === 'fired' && (
                        <Pressable
                          style={[styles.courseActionBtn, { backgroundColor: COLORS.accent }]}
                          onPress={() => updateCourseStatus(order.id, course.course_id, 'preparing')}
                        >
                          <Text style={styles.courseActionText}>Start Prep</Text>
                        </Pressable>
                      )}
                      {course.status === 'preparing' && (
                        <Pressable
                          style={[styles.courseActionBtn, { backgroundColor: COLORS.success }]}
                          onPress={() => updateCourseStatus(order.id, course.course_id, 'ready')}
                        >
                          <Text style={styles.courseActionText}>Ready</Text>
                        </Pressable>
                      )}
                      {course.status === 'ready' && (
                        <Pressable
                          style={[styles.courseActionBtn, { backgroundColor: COLORS.textSecondary }]}
                          onPress={() => updateCourseStatus(order.id, course.course_id, 'served')}
                        >
                          <Text style={styles.courseActionText}>Served</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            /* Items without courses */
            <View style={styles.itemsSection}>
              {order.items.map((item, idx) => (
                <View key={idx} style={styles.kitchenItemRow}>
                  <Text
                    style={[
                      styles.kitchenItemText,
                      item.voided_at && styles.voidedItem,
                    ]}
                  >
                    {item.quantity}x {item.menu_item_name}
                    {item.voided_at ? ' [VOID]' : ''}
                  </Text>
                  {item.modifiers && item.modifiers.length > 0 && (
                    <Text style={styles.modifierText}>
                      + {item.modifiers.map((m) => m.name).join(', ')}
                    </Text>
                  )}
                  {item.special_instructions && (
                    <Text style={styles.instructionText}>
                      ** {item.special_instructions}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}

          {/* Bump / Action buttons */}
          <View style={styles.bumpRow}>
            {order.status === 'pending' && (
              <Pressable
                style={[styles.bumpBtn, { backgroundColor: COLORS.accent }]}
                onPress={() => bumpOrder(order)}
              >
                <Text style={styles.bumpBtnText}>Start Preparing</Text>
              </Pressable>
            )}
            {order.status === 'preparing' && (
              <Pressable
                style={[styles.bumpBtn, { backgroundColor: COLORS.success }]}
                onPress={() => bumpOrder(order)}
              >
                <Text style={styles.bumpBtnText}>BUMP (Ready)</Text>
              </Pressable>
            )}
            {order.status === 'ready' && (
              <Pressable
                style={[styles.bumpBtn, { backgroundColor: COLORS.textSecondary }]}
                onPress={() => bumpOrder(order)}
              >
                <Text style={styles.bumpBtnText}>Complete</Text>
              </Pressable>
            )}
          </View>
        </View>
      );
    },
    [bumpOrder, fireCourse, updateCourseStatus]
  );

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading && orders.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading kitchen display...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {!fullscreen && <OfflineBanner />}

      {/* Header */}
      {!fullscreen && (
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerTitle}>Kitchen Display</Text>
            {orders.length > 0 && (
              <View style={styles.activeCountBadge}>
                <Text style={styles.activeCountText}>{orders.length} active</Text>
              </View>
            )}
          </View>
          <Pressable
            style={styles.fullscreenBtn}
            onPress={() => setFullscreen(true)}
          >
            <Text style={styles.fullscreenBtnText}>Fullscreen</Text>
          </Pressable>
        </View>
      )}

      {/* Fullscreen exit button */}
      {fullscreen && (
        <Pressable style={styles.exitFullscreen} onPress={() => setFullscreen(false)}>
          <Text style={styles.exitFullscreenText}>Exit Fullscreen</Text>
        </Pressable>
      )}

      {/* Station filter tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.stationBar}
        contentContainerStyle={styles.stationContent}
      >
        {allStations.map((station) => (
          <Pressable
            key={station.id}
            style={[
              styles.stationTab,
              selectedStation === station.id && styles.stationTabActive,
            ]}
            onPress={() => setSelectedStation(station.id)}
          >
            <Text
              style={[
                styles.stationTabText,
                selectedStation === station.id && styles.stationTabTextActive,
              ]}
            >
              {station.name}
            </Text>
          </Pressable>
        ))}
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

      {/* Kanban columns */}
      <ScrollView
        style={styles.kanbanContainer}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
      >
        {/* Pending */}
        <View style={styles.kanbanColumn}>
          <View style={styles.columnHeader}>
            <View style={[styles.columnDot, { backgroundColor: COLORS.warning }]} />
            <Text style={styles.columnTitle}>
              Pending ({ordersByStatus.pending.length})
            </Text>
          </View>
          {ordersByStatus.pending.length === 0 ? (
            <View style={styles.emptyColumn}>
              <Text style={styles.emptyColumnText}>No pending orders</Text>
            </View>
          ) : (
            ordersByStatus.pending.map(renderKitchenCard)
          )}
        </View>

        {/* Preparing */}
        <View style={styles.kanbanColumn}>
          <View style={styles.columnHeader}>
            <View style={[styles.columnDot, { backgroundColor: COLORS.accent }]} />
            <Text style={styles.columnTitle}>
              Preparing ({ordersByStatus.preparing.length})
            </Text>
          </View>
          {ordersByStatus.preparing.length === 0 ? (
            <View style={styles.emptyColumn}>
              <Text style={styles.emptyColumnText}>No orders being prepared</Text>
            </View>
          ) : (
            ordersByStatus.preparing.map(renderKitchenCard)
          )}
        </View>

        {/* Ready */}
        <View style={styles.kanbanColumn}>
          <View style={styles.columnHeader}>
            <View style={[styles.columnDot, { backgroundColor: COLORS.success }]} />
            <Text style={styles.columnTitle}>
              Ready ({ordersByStatus.ready.length})
            </Text>
          </View>
          {ordersByStatus.ready.length === 0 ? (
            <View style={styles.emptyColumn}>
              <Text style={styles.emptyColumnText}>No orders ready</Text>
            </View>
          ) : (
            ordersByStatus.ready.map(renderKitchenCard)
          )}
        </View>
      </ScrollView>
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
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: 'bold',
  },
  activeCountBadge: {
    backgroundColor: COLORS.error + '22',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  activeCountText: {
    color: COLORS.error,
    fontSize: 12,
    fontWeight: '700',
  },
  fullscreenBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  fullscreenBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  exitFullscreen: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    alignSelf: 'flex-end',
    margin: 10,
  },
  exitFullscreenText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  // Station tabs
  stationBar: {
    maxHeight: 44,
    marginBottom: 8,
  },
  stationContent: {
    paddingHorizontal: 12,
    gap: 8,
  },
  stationTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stationTabActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  stationTabText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  stationTabTextActive: {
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
  // Kanban
  kanbanContainer: {
    flex: 1,
    paddingHorizontal: 12,
  },
  kanbanColumn: {
    marginBottom: 16,
  },
  columnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  columnDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  columnTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyColumn: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    paddingVertical: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
  },
  emptyColumnText: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  // Kitchen card
  kitchenCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardOrderNum: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: 'bold',
  },
  typePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  tablePill: {
    backgroundColor: COLORS.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tablePillText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  timePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  timePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardCustomer: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 6,
  },
  // Course sections
  courseSection: {
    gap: 8,
    marginBottom: 8,
  },
  courseBlock: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  courseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  courseName: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  courseStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  courseStatusText: {
    fontSize: 10,
    fontWeight: '600',
  },
  firedTime: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginBottom: 4,
  },
  courseActions: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  courseActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  courseActionText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
  },
  // Items
  itemsSection: {
    marginBottom: 8,
  },
  kitchenItemRow: {
    marginBottom: 4,
  },
  kitchenItemText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '500',
  },
  voidedItem: {
    textDecorationLine: 'line-through',
    color: COLORS.error,
    opacity: 0.6,
  },
  modifierText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    paddingLeft: 16,
  },
  instructionText: {
    color: COLORS.warning,
    fontSize: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    paddingLeft: 16,
    marginTop: 2,
  },
  // Bump
  bumpRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  bumpBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  bumpBtnText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: 'bold',
  },
});
