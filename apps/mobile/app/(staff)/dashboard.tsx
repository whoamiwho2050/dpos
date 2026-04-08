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
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { GlassCard } from '@/components/ui/GlassCard';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Badge } from '@/components/ui/Badge';
import { useIsTablet } from '@/lib/useDeviceType';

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
// Helpers
// ---------------------------------------------------------------------------
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function getPercentChange(current: number, previous: number): { value: number; isUp: boolean } {
  if (previous === 0) return { value: current > 0 ? 100 : 0, isUp: current > 0 };
  const change = ((current - previous) / previous) * 100;
  return { value: Math.abs(Math.round(change)), isUp: change >= 0 };
}

function formatCurrency(amount: number): string {
  return '$' + (amount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function DashboardScreen() {
  const api = useApi();
  const router = useRouter();
  const theme = useTheme();
  const isTablet = useIsTablet();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>('today');

  const [stats, setStats] = useState<DashboardStats>({
    todayRevenue: 0, yesterdayRevenue: 0,
    orderCount: 0, yesterdayOrderCount: 0,
    avgOrderValue: 0, yesterdayAvgOrderValue: 0,
    covers: 0, yesterdayCovers: 0,
    activeOrders: 0, tablesOccupied: 0, totalTables: 0, staffOnDuty: 0,
  });

  const [topItems, setTopItems] = useState<TopItem[]>([]);
  const [hourlySales, setHourlySales] = useState<HourlySale[]>([]);
  const [dailyRevenue, setDailyRevenue] = useState<DailyRevenue[]>([]);
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);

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

      if (Array.isArray(topRes.data)) setTopItems(topRes.data.slice(0, 5));
      if (Array.isArray(hourlyRes.data)) setHourlySales(hourlyRes.data);

      if (Array.isArray(weeklyRes.data)) {
        setDailyRevenue(
          weeklyRes.data.map((d: any) => ({
            date: d.date,
            revenue: parseFloat(d.revenue) || 0,
            label: d.label || new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
          }))
        );
      } else {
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

      if (Array.isArray(stockRes.data)) setLowStockItems(stockRes.data.slice(0, 10));
    } catch {
      // Individual calls have their own catches
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchAll(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, [fetchAll]);

  const revenueChange = getPercentChange(stats.todayRevenue, stats.yesterdayRevenue);
  const ordersChange = getPercentChange(stats.orderCount, stats.yesterdayOrderCount);
  const avgChange = getPercentChange(stats.avgOrderValue, stats.yesterdayAvgOrderValue);
  const coversChange = getPercentChange(stats.covers, stats.yesterdayCovers);

  const maxDailyRevenue = Math.max(...dailyRevenue.map((d) => d.revenue), 1);
  const maxHourlyRevenue = Math.max(...hourlySales.map((h) => h.revenue), 1);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[typography.bodyMedium, { color: theme.textMuted }]}>Loading dashboard...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <OfflineBanner />
      <ScrollView
        contentContainerStyle={[styles.scrollContent, isTablet && { paddingBottom: 16 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[typography.displayMedium, { color: theme.text }]}>Dashboard</Text>
            <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </Text>
          </View>
          <SyncStatus />
        </View>

        {/* Date Range */}
        <View style={styles.dateRangeBar}>
          {(['today', 'week', 'month'] as DateRange[]).map((range) => (
            <Pressable
              key={range}
              style={[
                styles.dateRangeTab,
                { backgroundColor: theme.surface, borderColor: theme.border },
                dateRange === range && { backgroundColor: theme.accent, borderColor: theme.accent },
              ]}
              onPress={() => setDateRange(range)}
            >
              <Text style={[
                typography.labelLarge,
                { color: theme.textMuted },
                dateRange === range && { color: '#09090b' },
              ]}>
                {range === 'today' ? 'Today' : range === 'week' ? 'This Week' : 'This Month'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Revenue Hero */}
        <GlassCard intensity="high" style={{ backgroundColor: theme.accent, borderColor: 'transparent' }}>
          <Text style={[typography.headingSmall, { color: 'rgba(255,255,255,0.7)' }]}>Today's Revenue</Text>
          <Text style={[typography.displayLarge, { color: '#fff', marginTop: 4 }]}>{formatCurrency(stats.todayRevenue)}</Text>
          <View style={styles.changeRow}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: revenueChange.isUp ? '#a5d6a7' : '#ef9a9a' }}>
              {revenueChange.isUp ? '\u25B2' : '\u25BC'} {revenueChange.value}%
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>vs yesterday</Text>
          </View>
        </GlassCard>

        {/* Stats Grid */}
        <View style={[styles.statsGrid, isTablet && { flexWrap: 'wrap' }]}>
          {[
            { label: 'Orders', value: String(stats.orderCount), change: ordersChange },
            { label: 'Avg. Order', value: formatCurrency(stats.avgOrderValue), change: avgChange },
            { label: 'Covers', value: String(stats.covers), change: coversChange },
            { label: 'Active', value: String(stats.activeOrders), highlight: true },
          ].map((stat) => (
            <GlassCard
              key={stat.label}
              style={stat.highlight
                ? { ...styles.statCard, borderColor: theme.accent }
                : styles.statCard
              }
            >
              <Text style={[typography.headingMedium, { color: theme.text }]}>{stat.value}</Text>
              <Text style={[typography.caption, { color: theme.textSecondary, marginTop: 3 }]}>{stat.label}</Text>
              {stat.change && (
                <Text style={[typography.caption, { color: stat.change.isUp ? theme.success : theme.error, marginTop: 3 }]}>
                  {stat.change.isUp ? '\u25B2' : '\u25BC'} {stat.change.value}%
                </Text>
              )}
            </GlassCard>
          ))}
        </View>

        {/* Revenue Chart & Hourly Sales */}
        {isTablet ? (
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <GlassCard style={{ flex: 1 }}>
              <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.lg }]}>
                Revenue - Last 7 Days
              </Text>
              <View style={styles.chartContainer}>
                {dailyRevenue.map((day, idx) => {
                  const barHeight = maxDailyRevenue > 0 ? (day.revenue / maxDailyRevenue) * 90 : 0;
                  const isToday = idx === dailyRevenue.length - 1;
                  return (
                    <View key={day.date} style={styles.chartBarWrapper}>
                      <Text style={[typography.caption, { color: theme.textMuted }]}>
                        {day.revenue > 0 ? `$${Math.round(day.revenue)}` : ''}
                      </Text>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: Math.max(barHeight, 4),
                            backgroundColor: isToday ? theme.accent : theme.surfaceLight,
                            borderRadius: radius.sm,
                          },
                        ]}
                      />
                      <Text style={[typography.caption, { color: isToday ? theme.accent : theme.textMuted }]}>
                        {day.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </GlassCard>
            {hourlySales.length > 0 && (
              <GlassCard style={{ flex: 1 }}>
                <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.lg }]}>
                  Hourly Sales - Today
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.hourlyContainer}>
                    {hourlySales.map((h) => {
                      const barHeight = maxHourlyRevenue > 0 ? (h.revenue / maxHourlyRevenue) * 70 : 0;
                      return (
                        <View key={h.hour} style={styles.hourlyBarWrapper}>
                          <View
                            style={{
                              width: 20,
                              height: Math.max(barHeight, 2),
                              borderRadius: radius.sm,
                              backgroundColor: theme.success,
                            }}
                          />
                          <Text style={[typography.caption, { color: theme.textMuted }]}>{h.hour}:00</Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </GlassCard>
            )}
          </View>
        ) : (
          <>
            {/* Revenue Chart */}
            <GlassCard>
              <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.lg }]}>
                Revenue - Last 7 Days
              </Text>
              <View style={styles.chartContainer}>
                {dailyRevenue.map((day, idx) => {
                  const barHeight = maxDailyRevenue > 0 ? (day.revenue / maxDailyRevenue) * 90 : 0;
                  const isToday = idx === dailyRevenue.length - 1;
                  return (
                    <View key={day.date} style={styles.chartBarWrapper}>
                      <Text style={[typography.caption, { color: theme.textMuted }]}>
                        {day.revenue > 0 ? `$${Math.round(day.revenue)}` : ''}
                      </Text>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: Math.max(barHeight, 4),
                            backgroundColor: isToday ? theme.accent : theme.surfaceLight,
                            borderRadius: radius.sm,
                          },
                        ]}
                      />
                      <Text style={[typography.caption, { color: isToday ? theme.accent : theme.textMuted }]}>
                        {day.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </GlassCard>

            {/* Hourly Sales */}
            {hourlySales.length > 0 && (
              <GlassCard>
                <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.lg }]}>
                  Hourly Sales - Today
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.hourlyContainer}>
                    {hourlySales.map((h) => {
                      const barHeight = maxHourlyRevenue > 0 ? (h.revenue / maxHourlyRevenue) * 70 : 0;
                      return (
                        <View key={h.hour} style={styles.hourlyBarWrapper}>
                          <View
                            style={{
                              width: 20,
                              height: Math.max(barHeight, 2),
                              borderRadius: radius.sm,
                              backgroundColor: theme.success,
                            }}
                          />
                          <Text style={[typography.caption, { color: theme.textMuted }]}>{h.hour}:00</Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </GlassCard>
            )}
          </>
        )}

        {/* Top Selling Items + Quick Stats */}
        {isTablet ? (
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <GlassCard style={{ flex: 1 }}>
              <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.md }]}>
                Top Selling Items
              </Text>
              {topItems.length === 0 ? (
                <Text style={[typography.bodyMedium, { color: theme.textMuted, textAlign: 'center', paddingVertical: spacing.lg }]}>
                  No sales data yet
                </Text>
              ) : (
                topItems.map((item, idx) => (
                  <View
                    key={idx}
                    style={[styles.topItemRow, { borderBottomColor: theme.border }]}
                  >
                    <View style={[styles.topItemRank, { backgroundColor: theme.accentBg }]}>
                      <Text style={[typography.labelLarge, { color: theme.accent }]}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.headingSmall, { color: theme.text }]}>{item.name}</Text>
                      <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>{item.quantity} sold</Text>
                    </View>
                    <Text style={[typography.headingSmall, { color: theme.success }]}>{formatCurrency(item.revenue)}</Text>
                  </View>
                ))
              )}
            </GlassCard>
            <View style={{ gap: 14 }}>
              <GlassCard style={styles.quickStatCard}>
                <Text style={[typography.displayMedium, { color: theme.text }]}>{stats.staffOnDuty}</Text>
                <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: spacing.xs }]}>Staff on Duty</Text>
              </GlassCard>
              <GlassCard style={styles.quickStatCard}>
                <Text style={[typography.displayMedium, { color: theme.text }]}>
                  {stats.tablesOccupied}/{stats.totalTables}
                </Text>
                <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: spacing.xs }]}>Tables</Text>
              </GlassCard>
            </View>
          </View>
        ) : (
          <>
            {/* Top Selling Items */}
            <GlassCard>
              <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.md }]}>
                Top Selling Items
              </Text>
              {topItems.length === 0 ? (
                <Text style={[typography.bodyMedium, { color: theme.textMuted, textAlign: 'center', paddingVertical: spacing.lg }]}>
                  No sales data yet
                </Text>
              ) : (
                topItems.map((item, idx) => (
                  <View
                    key={idx}
                    style={[styles.topItemRow, { borderBottomColor: theme.border }]}
                  >
                    <View style={[styles.topItemRank, { backgroundColor: theme.accentBg }]}>
                      <Text style={[typography.labelLarge, { color: theme.accent }]}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.headingSmall, { color: theme.text }]}>{item.name}</Text>
                      <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>{item.quantity} sold</Text>
                    </View>
                    <Text style={[typography.headingSmall, { color: theme.success }]}>{formatCurrency(item.revenue)}</Text>
                  </View>
                ))
              )}
            </GlassCard>

            {/* Quick Stats */}
            <View style={styles.quickStatsRow}>
              <GlassCard style={styles.quickStatCard}>
                <Text style={[typography.displayMedium, { color: theme.text }]}>{stats.staffOnDuty}</Text>
                <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: spacing.xs }]}>Staff on Duty</Text>
              </GlassCard>
              <GlassCard style={styles.quickStatCard}>
                <Text style={[typography.displayMedium, { color: theme.text }]}>
                  {stats.tablesOccupied}/{stats.totalTables}
                </Text>
                <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: spacing.xs }]}>Tables</Text>
              </GlassCard>
            </View>
          </>
        )}

        {/* Low Stock Alerts */}
        {lowStockItems.length > 0 && (
          <GlassCard style={{ borderColor: theme.warning }}>
            <View style={styles.alertHeader}>
              <Text style={[typography.headingSmall, { color: theme.warning }]}>Low Stock Alerts</Text>
              <Badge label={String(lowStockItems.length)} color="warning" size="sm" />
            </View>
            {lowStockItems.map((item) => (
              <View key={item.id} style={[styles.stockRow, { borderBottomColor: theme.border }]}>
                <View>
                  <Text style={[typography.headingSmall, { color: theme.text }]}>{item.name}</Text>
                  <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>
                    Threshold: {item.threshold} {item.unit}
                  </Text>
                </View>
                <Badge label={`${item.current_quantity} ${item.unit}`} color="error" />
              </View>
            ))}
          </GlassCard>
        )}

        {/* Quick Actions */}
        <Text style={[typography.headingLarge, { color: theme.text, marginBottom: spacing.md }]}>
          Quick Actions
        </Text>
        <View style={styles.actionsGrid}>
          {([
            { label: 'New Order', icon: 'Plus' as IconName, color: theme.accent, route: '/(staff)/pos' },
            { label: 'Kitchen', icon: 'ChefHat' as IconName, color: theme.warning, route: '/(staff)/kitchen' },
            { label: 'Tables', icon: 'LayoutGrid' as IconName, color: theme.success, route: '/(staff)/tables' },
            { label: 'Orders', icon: 'ClipboardList' as IconName, color: theme.info, route: '/(staff)/orders' },
          ]).map((action) => (
            <Pressable
              key={action.label}
              style={({ pressed }) => [{ opacity: pressed ? 0.8 : 1, width: isTablet ? '23%' : '48%' }]}
              onPress={() => router.push(action.route as any)}
            >
              <GlassCard style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <View style={{
                  width: 40, height: 40, borderRadius: radius.md,
                  backgroundColor: action.color + '22',
                  justifyContent: 'center', alignItems: 'center',
                }}>
                  <Icon name={action.icon} size={20} color={action.color} />
                </View>
                <Text style={[typography.headingSmall, { color: theme.text }]}>{action.label}</Text>
              </GlassCard>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  scrollContent: { padding: 16, paddingBottom: 80, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  dateRangeBar: { flexDirection: 'row', gap: 8 },
  dateRangeTab: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', borderWidth: 1 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  statsGrid: { flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, alignItems: 'center' },
  chartContainer: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', height: 120 },
  chartBarWrapper: { alignItems: 'center', gap: 4, flex: 1 },
  chartBar: { width: 24, minHeight: 4 },
  hourlyContainer: { flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 6, paddingRight: 16 },
  hourlyBarWrapper: { alignItems: 'center', gap: 4, width: 32 },
  topItemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, gap: 12 },
  topItemRank: { width: 26, height: 26, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
  quickStatsRow: { flexDirection: 'row', gap: 10 },
  quickStatCard: { flex: 1, alignItems: 'center' },
  alertHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  stockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1 },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
