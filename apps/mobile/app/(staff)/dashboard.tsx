import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { SyncStatus } from '@/components/common/SyncStatus';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface DashboardStats {
  todayRevenue: number;
  yesterdayRevenue: number;
  orderCount: number;
  yesterdayOrderCount: number;
  avgOrderValue: number;
  yesterdayAvgOrderValue: number;
  covers: number;
  yesterdayCovers: number;
  activeOrders: number;
  tablesOccupied: number;
  totalTables: number;
  staffOnDuty: number;
}

interface TopItem {
  name: string;
  quantity: number;
  revenue: number;
}

interface HourlySale {
  hour: number;
  revenue: number;
  orders: number;
}

interface DailyRevenue {
  date: string;
  revenue: number;
  label: string;
}

interface LowStockItem {
  id: number;
  name: string;
  current_quantity: number;
  threshold: number;
  unit: string;
}

type DateRange = 'today' | 'week' | 'month';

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
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getPercentChange(current: number, previous: number): { value: number; isUp: boolean } {
  if (previous === 0) return { value: current > 0 ? 100 : 0, isUp: current > 0 };
  const change = ((current - previous) / previous) * 100;
  return { value: Math.abs(Math.round(change)), isUp: change >= 0 };
}

function formatCurrency(amount: number): string {
  return '$' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function DashboardScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>('today');

  const [stats, setStats] = useState<DashboardStats>({
    todayRevenue: 0,
    yesterdayRevenue: 0,
    orderCount: 0,
    yesterdayOrderCount: 0,
    avgOrderValue: 0,
    yesterdayAvgOrderValue: 0,
    covers: 0,
    yesterdayCovers: 0,
    activeOrders: 0,
    tablesOccupied: 0,
    totalTables: 0,
    staffOnDuty: 0,
  });

  const [topItems, setTopItems] = useState<TopItem[]>([]);
  const [hourlySales, setHourlySales] = useState<HourlySale[]>([]);
  const [dailyRevenue, setDailyRevenue] = useState<DailyRevenue[]>([]);
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);

  // --------------------------------------------------
  // Fetching
  // --------------------------------------------------
  const fetchAll = useCallback(async () => {
    try {
      const [statsRes, topRes, hourlyRes, weeklyRes, stockRes] = await Promise.all([
        api.get('/dashboard/stats').catch(() => ({ data: null })),
        api.get('/dashboard/top-items').catch(() => ({ data: [] })),
        api.get('/dashboard/hourly-sales').catch(() => ({ data: [] })),
        api.get('/dashboard/weekly-revenue').catch(() => ({ data: [] })),
        api.get('/stock-items?below_threshold=true').catch(() => ({ data: [] })),
      ]);

      if (statsRes.data) {
        setStats({
          todayRevenue: parseFloat(statsRes.data.today_revenue) || 0,
          yesterdayRevenue: parseFloat(statsRes.data.yesterday_revenue) || 0,
          orderCount: statsRes.data.order_count || 0,
          yesterdayOrderCount: statsRes.data.yesterday_order_count || 0,
          avgOrderValue: parseFloat(statsRes.data.avg_order_value) || 0,
          yesterdayAvgOrderValue: parseFloat(statsRes.data.yesterday_avg_order_value) || 0,
          covers: statsRes.data.covers || 0,
          yesterdayCovers: statsRes.data.yesterday_covers || 0,
          activeOrders: statsRes.data.active_orders || 0,
          tablesOccupied: statsRes.data.tables_occupied || 0,
          totalTables: statsRes.data.total_tables || 0,
          staffOnDuty: statsRes.data.staff_on_duty || 0,
        });
      }

      if (Array.isArray(topRes.data)) {
        setTopItems(topRes.data.slice(0, 5));
      }

      if (Array.isArray(hourlyRes.data)) {
        setHourlySales(hourlyRes.data);
      }

      if (Array.isArray(weeklyRes.data)) {
        setDailyRevenue(
          weeklyRes.data.map((d: any) => ({
            date: d.date,
            revenue: parseFloat(d.revenue) || 0,
            label: d.label || new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
          }))
        );
      } else {
        // Fallback: generate placeholder weekly data
        const days: DailyRevenue[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          days.push({
            date: d.toISOString().slice(0, 10),
            revenue: 0,
            label: DAY_LABELS[d.getDay() === 0 ? 6 : d.getDay() - 1],
          });
        }
        setDailyRevenue(days);
      }

      if (Array.isArray(stockRes.data)) {
        setLowStockItems(stockRes.data.slice(0, 10));
      }
    } catch {
      // Individual calls have their own catches
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchAll();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, [fetchAll]);

  // --------------------------------------------------
  // Computed
  // --------------------------------------------------
  const revenueChange = getPercentChange(stats.todayRevenue, stats.yesterdayRevenue);
  const ordersChange = getPercentChange(stats.orderCount, stats.yesterdayOrderCount);
  const avgChange = getPercentChange(stats.avgOrderValue, stats.yesterdayAvgOrderValue);
  const coversChange = getPercentChange(stats.covers, stats.yesterdayCovers);

  // Chart: max values for scaling
  const maxDailyRevenue = Math.max(...dailyRevenue.map((d) => d.revenue), 1);
  const maxHourlyRevenue = Math.max(...hourlySales.map((h) => h.revenue), 1);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading dashboard...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <OfflineBanner />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Dashboard</Text>
            <Text style={styles.headerDate}>
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </Text>
          </View>
          <SyncStatus />
        </View>

        {/* Date Range Selector */}
        <View style={styles.dateRangeBar}>
          {(['today', 'week', 'month'] as DateRange[]).map((range) => (
            <Pressable
              key={range}
              style={[styles.dateRangeTab, dateRange === range && styles.dateRangeTabActive]}
              onPress={() => setDateRange(range)}
            >
              <Text
                style={[styles.dateRangeText, dateRange === range && styles.dateRangeTextActive]}
              >
                {range === 'today' ? 'Today' : range === 'week' ? 'This Week' : 'This Month'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Revenue Hero Card */}
        <View style={styles.revenueCard}>
          <Text style={styles.revenueLabel}>Today's Revenue</Text>
          <Text style={styles.revenueAmount}>{formatCurrency(stats.todayRevenue)}</Text>
          <View style={styles.changeRow}>
            <Text style={[styles.changeText, { color: revenueChange.isUp ? '#a5d6a7' : '#ef9a9a' }]}>
              {revenueChange.isUp ? '▲' : '▼'} {revenueChange.value}%
            </Text>
            <Text style={styles.changeVsText}>vs yesterday</Text>
          </View>
        </View>

        {/* Stats Grid */}
        <View style={styles.statsGrid}>
          <StatCard
            label="Orders"
            value={String(stats.orderCount)}
            change={ordersChange}
          />
          <StatCard
            label="Avg. Order"
            value={formatCurrency(stats.avgOrderValue)}
            change={avgChange}
          />
          <StatCard
            label="Covers"
            value={String(stats.covers)}
            change={coversChange}
          />
          <StatCard
            label="Active"
            value={String(stats.activeOrders)}
            highlight
          />
        </View>

        {/* Revenue Chart (7 days) */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>Revenue - Last 7 Days</Text>
          <View style={styles.chartContainer}>
            {dailyRevenue.map((day, idx) => {
              const barHeight = maxDailyRevenue > 0 ? (day.revenue / maxDailyRevenue) * 90 : 0;
              const isToday = idx === dailyRevenue.length - 1;
              return (
                <View key={day.date} style={styles.chartBarWrapper}>
                  <Text style={styles.chartBarValue}>
                    {day.revenue > 0 ? `$${Math.round(day.revenue)}` : ''}
                  </Text>
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height: Math.max(barHeight, 4),
                        backgroundColor: isToday ? COLORS.accent : COLORS.border,
                      },
                    ]}
                  />
                  <Text style={[styles.chartLabel, isToday && { color: COLORS.accent }]}>
                    {day.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Hourly Sales Chart */}
        {hourlySales.length > 0 && (
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Hourly Sales - Today</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.hourlyContainer}>
                {hourlySales.map((h) => {
                  const barHeight =
                    maxHourlyRevenue > 0 ? (h.revenue / maxHourlyRevenue) * 70 : 0;
                  return (
                    <View key={h.hour} style={styles.hourlyBarWrapper}>
                      <View
                        style={[
                          styles.hourlyBar,
                          {
                            height: Math.max(barHeight, 2),
                            backgroundColor: COLORS.success,
                          },
                        ]}
                      />
                      <Text style={styles.hourlyLabel}>{h.hour}:00</Text>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}

        {/* Top Selling Items */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionCardTitle}>Top Selling Items</Text>
          {topItems.length === 0 ? (
            <Text style={styles.emptySection}>No sales data yet</Text>
          ) : (
            topItems.map((item, idx) => (
              <View key={idx} style={styles.topItemRow}>
                <View style={styles.topItemRank}>
                  <Text style={styles.topItemRankText}>{idx + 1}</Text>
                </View>
                <View style={styles.topItemInfo}>
                  <Text style={styles.topItemName}>{item.name}</Text>
                  <Text style={styles.topItemQty}>{item.quantity} sold</Text>
                </View>
                <Text style={styles.topItemRevenue}>{formatCurrency(item.revenue)}</Text>
              </View>
            ))
          )}
        </View>

        {/* Quick Stats Row */}
        <View style={styles.quickStatsRow}>
          <View style={styles.quickStatCard}>
            <Text style={styles.quickStatValue}>{stats.staffOnDuty}</Text>
            <Text style={styles.quickStatLabel}>Staff on Duty</Text>
          </View>
          <View style={styles.quickStatCard}>
            <Text style={styles.quickStatValue}>
              {stats.tablesOccupied}/{stats.totalTables}
            </Text>
            <Text style={styles.quickStatLabel}>Tables</Text>
          </View>
        </View>

        {/* Low Stock Alerts */}
        {lowStockItems.length > 0 && (
          <View style={[styles.sectionCard, { borderColor: COLORS.warning, borderWidth: 1 }]}>
            <View style={styles.alertHeader}>
              <Text style={[styles.sectionCardTitle, { color: COLORS.warning }]}>
                Low Stock Alerts
              </Text>
              <View style={styles.alertBadge}>
                <Text style={styles.alertBadgeText}>{lowStockItems.length}</Text>
              </View>
            </View>
            {lowStockItems.map((item) => (
              <View key={item.id} style={styles.stockRow}>
                <View>
                  <Text style={styles.stockName}>{item.name}</Text>
                  <Text style={styles.stockThreshold}>
                    Threshold: {item.threshold} {item.unit}
                  </Text>
                </View>
                <View style={styles.stockQtyBadge}>
                  <Text style={styles.stockQtyText}>
                    {item.current_quantity} {item.unit}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionsGrid}>
          {[
            { label: 'New Order', icon: '+', color: COLORS.accent, route: '/(staff)/pos' },
            { label: 'Kitchen', icon: 'K', color: COLORS.warning, route: '/(staff)/kitchen' },
            { label: 'Tables', icon: 'T', color: COLORS.success, route: '/(staff)/tables' },
            { label: 'Orders', icon: 'O', color: '#42a5f5', route: '/(staff)/orders' },
          ].map((action) => (
            <Pressable
              key={action.label}
              style={({ pressed }) => [
                styles.actionCard,
                pressed && styles.actionCardPressed,
              ]}
              onPress={() => router.push(action.route as any)}
            >
              <View style={[styles.actionIcon, { backgroundColor: action.color + '22' }]}>
                <Text style={[styles.actionIconText, { color: action.color }]}>
                  {action.icon}
                </Text>
              </View>
              <Text style={styles.actionLabel}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// StatCard sub-component
// ---------------------------------------------------------------------------
function StatCard({
  label,
  value,
  change,
  highlight,
}: {
  label: string;
  value: string;
  change?: { value: number; isUp: boolean };
  highlight?: boolean;
}) {
  return (
    <View style={[statStyles.card, highlight && { borderColor: COLORS.accent }]}>
      <Text style={statStyles.value}>{value}</Text>
      <Text style={statStyles.label}>{label}</Text>
      {change && (
        <Text
          style={[
            statStyles.change,
            { color: change.isUp ? COLORS.success : COLORS.error },
          ]}
        >
          {change.isUp ? '▲' : '▼'} {change.value}%
        </Text>
      )}
    </View>
  );
}

const statStyles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  value: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 3,
  },
  change: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 3,
  },
});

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
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: 'bold',
  },
  headerDate: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  // Date range
  dateRangeBar: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  dateRangeTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dateRangeTabActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  dateRangeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  dateRangeTextActive: {
    color: COLORS.text,
  },
  // Revenue card
  revenueCard: {
    backgroundColor: COLORS.accent,
    borderRadius: 16,
    padding: 24,
    marginBottom: 14,
  },
  revenueLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 14,
    fontWeight: '600',
  },
  revenueAmount: {
    color: COLORS.text,
    fontSize: 36,
    fontWeight: 'bold',
    marginTop: 4,
  },
  changeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  changeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  changeVsText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
  },
  // Stats grid
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  // Chart card
  chartCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chartTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 14,
  },
  chartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    height: 120,
  },
  chartBarWrapper: {
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  chartBarValue: {
    color: COLORS.textSecondary,
    fontSize: 8,
  },
  chartBar: {
    width: 24,
    borderRadius: 4,
    minHeight: 4,
  },
  chartLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  // Hourly chart
  hourlyContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 90,
    gap: 6,
    paddingRight: 16,
  },
  hourlyBarWrapper: {
    alignItems: 'center',
    gap: 4,
    width: 32,
  },
  hourlyBar: {
    width: 20,
    borderRadius: 4,
    minHeight: 2,
  },
  hourlyLabel: {
    color: COLORS.textSecondary,
    fontSize: 8,
  },
  // Section card
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionCardTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  emptySection: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 16,
  },
  // Top items
  topItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },
  topItemRank: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.accent + '22',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topItemRankText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: 'bold',
  },
  topItemInfo: {
    flex: 1,
  },
  topItemName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  topItemQty: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  topItemRevenue: {
    color: COLORS.success,
    fontSize: 14,
    fontWeight: '700',
  },
  // Quick stats
  quickStatsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  quickStatCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickStatValue: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: 'bold',
  },
  quickStatLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  // Low stock alerts
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  alertBadge: {
    backgroundColor: COLORS.warning,
    borderRadius: 10,
    minWidth: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  alertBadgeText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: 'bold',
  },
  stockRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  stockName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  stockThreshold: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  stockQtyBadge: {
    backgroundColor: COLORS.error + '22',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stockQtyText: {
    color: COLORS.error,
    fontSize: 12,
    fontWeight: '700',
  },
  // Quick actions
  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionCard: {
    width: '48%',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actionCardPressed: {
    opacity: 0.8,
  },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionIconText: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  actionLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
});
