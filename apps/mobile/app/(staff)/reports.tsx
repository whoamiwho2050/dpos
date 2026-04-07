import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, ScrollView, FlatList, StyleSheet, SafeAreaView,
  RefreshControl, ActivityIndicator, Modal, Share, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface SalesSummary {
  total_orders: number;
  total_revenue: number;
  completed_orders: number;
  cancelled_orders: number;
  avg_order_value: number;
}

interface SalesOrder {
  id: number;
  order_number: string;
  created_at: string;
  customer_name?: string;
  status: string;
  total_amount: number;
  payment_method?: string;
}

interface InventoryItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  reorder_level?: number;
  min_threshold?: number;
  cost_per_unit: number;
}

interface InventorySummary {
  total_items: number;
  low_stock_items: number;
  total_value: number;
  out_of_stock_items: number;
}

interface StaffPerformance {
  user_id: number;
  full_name: string;
  order_count: number;
  total_revenue: number;
  avg_transaction: number;
  hours_worked?: number;
  tips?: number;
}

interface CustomerStat {
  id: number;
  name: string;
  phone?: string;
  order_count: number;
  total_spent: number;
  points_balance: number;
  tier?: string;
}

interface ProfitLoss {
  revenue: number;
  cost_of_goods: number;
  gross_profit: number;
  gross_margin: number;
  refunds: number;
  discounts: number;
  net_profit: number;
  tax_collected: number;
  service_charges: number;
  tips: number;
  total_orders: number;
}

interface PaymentBreakdown {
  payment_method: string;
  total: number;
  count: number;
}

interface HourlySale {
  hour: number;
  revenue: number;
  order_count: number;
}

type ReportTab = 'sales' | 'inventory' | 'staff' | 'customers' | 'financial';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const REPORT_TABS: { id: ReportTab; label: string; icon: string }[] = [
  { id: 'sales', label: 'Sales', icon: 'S' },
  { id: 'inventory', label: 'Inventory', icon: 'I' },
  { id: 'staff', label: 'Staff', icon: 'St' },
  { id: 'customers', label: 'Customers', icon: 'C' },
  { id: 'financial', label: 'Financial', icon: 'F' },
];

const fmt = (v: number | string | undefined | null): string =>
  '$' + parseFloat(String(v || 0)).toFixed(2);

function getDefaultDates() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 30);
  return {
    startDate: start.toISOString().split('T')[0],
    endDate: end.toISOString().split('T')[0],
  };
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function StatCard({ label, value, color }: { label: string; value: string | number; color?: string }) {
  const bg = color === 'success' ? COLORS.success + '22'
    : color === 'error' ? COLORS.error + '22'
    : color === 'warning' ? COLORS.warning + '22'
    : COLORS.accent + '22';
  const fg = color === 'success' ? COLORS.success
    : color === 'error' ? COLORS.error
    : color === 'warning' ? COLORS.warning
    : COLORS.accent;

  return (
    <View style={[styles.statCard, { backgroundColor: bg, borderColor: fg + '44' }]}>
      <Text style={[styles.statLabel, { color: COLORS.textSecondary }]}>{label}</Text>
      <Text style={[styles.statValue, { color: fg }]}>{value}</Text>
    </View>
  );
}

function SimpleBarChart({ data }: { data: HourlySale[] }) {
  const maxRev = Math.max(...data.map(d => d.revenue), 1);
  return (
    <View style={styles.chartContainer}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.barRow}>
          {data.map((d) => {
            const height = Math.max((d.revenue / maxRev) * 100, 2);
            return (
              <View key={d.hour} style={styles.barCol}>
                <View style={[styles.bar, { height, backgroundColor: COLORS.accent }]} />
                <Text style={styles.barLabel}>{d.hour}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

function PaymentPie({ data }: { data: PaymentBreakdown[] }) {
  const total = data.reduce((s, d) => s + d.total, 0) || 1;
  const pieColors = ['#6c63ff', '#00c853', '#ffa726', '#ef5350', '#e040fb', '#26c6da'];
  return (
    <View>
      {data.map((d, i) => {
        const pct = ((d.total / total) * 100).toFixed(1);
        return (
          <View key={d.payment_method} style={styles.pieRow}>
            <View style={[styles.pieDot, { backgroundColor: pieColors[i % pieColors.length] }]} />
            <Text style={styles.pieLabel}>{d.payment_method}</Text>
            <Text style={styles.pieValue}>{fmt(d.total)} ({pct}%)</Text>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function ReportsScreen() {
  const api = useApi();
  const [activeTab, setActiveTab] = useState<ReportTab>('sales');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dates, setDates] = useState(getDefaultDates);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateField, setDateField] = useState<'start' | 'end'>('start');

  // Report data
  const [salesSummary, setSalesSummary] = useState<SalesSummary | null>(null);
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([]);
  const [paymentBreakdown, setPaymentBreakdown] = useState<PaymentBreakdown[]>([]);
  const [hourlySales, setHourlySales] = useState<HourlySale[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventorySummary, setInventorySummary] = useState<InventorySummary | null>(null);
  const [staffPerformance, setStaffPerformance] = useState<StaffPerformance[]>([]);
  const [customerStats, setCustomerStats] = useState<CustomerStat[]>([]);
  const [profitLoss, setProfitLoss] = useState<ProfitLoss | null>(null);

  // --------------------------------------------------
  // Fetch report data
  // --------------------------------------------------
  const fetchReport = useCallback(async (tab?: ReportTab) => {
    const t = tab || activeTab;
    setLoading(true);
    setError(null);
    try {
      const params = { startDate: dates.startDate, endDate: dates.endDate };

      switch (t) {
        case 'sales': {
          const [salesRes, hourlyRes, paymentsRes] = await Promise.all([
            api.get('/reports/sales', { params }),
            api.get('/reports/hourly-sales', { params }).catch(() => ({ data: [] })),
            api.get('/reports/payments', { params }).catch(() => ({ data: { payments: [] } })),
          ]);
          setSalesSummary(salesRes.data.summary || null);
          setSalesOrders(salesRes.data.orders || []);
          const rawHourly = Array.isArray(hourlyRes.data) ? hourlyRes.data : [];
          // Consolidate into 24 hourly buckets
          const hourlyMap: Record<number, HourlySale> = {};
          for (let h = 0; h < 24; h++) hourlyMap[h] = { hour: h, revenue: 0, order_count: 0 };
          rawHourly.forEach((r: any) => {
            const h = parseInt(r.hour);
            if (hourlyMap[h]) {
              hourlyMap[h].revenue += r.revenue || 0;
              hourlyMap[h].order_count += r.order_count || 0;
            }
          });
          setHourlySales(Object.values(hourlyMap));
          // Payment breakdown
          const payments = paymentsRes.data.payments || paymentsRes.data || [];
          const methodMap: Record<string, PaymentBreakdown> = {};
          (Array.isArray(payments) ? payments : []).forEach((p: any) => {
            const m = p.payment_method || 'other';
            if (!methodMap[m]) methodMap[m] = { payment_method: m, total: 0, count: 0 };
            methodMap[m].total += parseFloat(p.amount || 0);
            methodMap[m].count += 1;
          });
          setPaymentBreakdown(Object.values(methodMap));
          break;
        }
        case 'inventory': {
          const res = await api.get('/reports/inventory', { params });
          setInventoryItems(res.data.inventory || []);
          setInventorySummary(res.data.summary || null);
          break;
        }
        case 'staff': {
          const res = await api.get('/reports/customers', { params }).catch(() => ({ data: {} }));
          // Use staff-level data from multiple endpoints
          const staffRes = await api.get('/staff').catch(() => ({ data: [] }));
          const staff = Array.isArray(staffRes.data) ? staffRes.data : [];
          setStaffPerformance(staff.map((s: any) => ({
            user_id: s.id,
            full_name: s.full_name || s.username,
            order_count: s.order_count || 0,
            total_revenue: s.total_revenue || 0,
            avg_transaction: s.avg_transaction || 0,
            hours_worked: s.hours_worked || 0,
            tips: s.tips || 0,
          })));
          break;
        }
        case 'customers': {
          const res = await api.get('/reports/customers', { params });
          setCustomerStats(res.data.customers || []);
          break;
        }
        case 'financial': {
          const res = await api.get('/reports/profit-loss', { params });
          setProfitLoss(res.data || null);
          break;
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [api, activeTab, dates]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchReport();
    setRefreshing(false);
  }, [fetchReport]);

  const handleTabChange = (tab: ReportTab) => {
    setActiveTab(tab);
    fetchReport(tab);
  };

  // --------------------------------------------------
  // CSV Export via Share
  // --------------------------------------------------
  const exportCSV = useCallback(async () => {
    let csv = '';
    switch (activeTab) {
      case 'sales':
        csv = 'Order#,Date,Customer,Status,Amount\n' +
          salesOrders.map(o =>
            `${o.order_number},${o.created_at},${o.customer_name || 'Walk-in'},${o.status},${o.total_amount}`
          ).join('\n');
        break;
      case 'inventory':
        csv = 'Item,Qty,Unit,Reorder Level,Cost/Unit\n' +
          inventoryItems.map(i =>
            `${i.name},${i.quantity},${i.unit},${i.reorder_level || i.min_threshold || ''},${i.cost_per_unit}`
          ).join('\n');
        break;
      case 'staff':
        csv = 'Staff,Orders,Revenue,Avg Transaction,Hours,Tips\n' +
          staffPerformance.map(s =>
            `${s.full_name},${s.order_count},${s.total_revenue},${s.avg_transaction},${s.hours_worked || 0},${s.tips || 0}`
          ).join('\n');
        break;
      case 'customers':
        csv = 'Name,Phone,Orders,Total Spent,Points,Tier\n' +
          customerStats.map(c =>
            `${c.name},${c.phone || ''},${c.order_count},${c.total_spent},${c.points_balance},${c.tier || 'Bronze'}`
          ).join('\n');
        break;
      case 'financial':
        if (profitLoss) {
          csv = `Revenue,${profitLoss.revenue}\nCOGS,${profitLoss.cost_of_goods}\nGross Profit,${profitLoss.gross_profit}\nRefunds,${profitLoss.refunds}\nDiscounts,${profitLoss.discounts}\nNet Profit,${profitLoss.net_profit}\nTax Collected,${profitLoss.tax_collected}`;
        }
        break;
    }
    if (csv) {
      await Share.share({
        message: csv,
        title: `${activeTab}-report-${dates.startDate}-to-${dates.endDate}.csv`,
      });
    }
  }, [activeTab, salesOrders, inventoryItems, staffPerformance, customerStats, profitLoss, dates]);

  // --------------------------------------------------
  // Date quick-select
  // --------------------------------------------------
  const setQuickDate = (range: 'today' | 'week' | 'month') => {
    const end = new Date();
    const start = new Date();
    if (range === 'today') { /* same day */ }
    else if (range === 'week') start.setDate(start.getDate() - 7);
    else start.setDate(start.getDate() - 30);
    setDates({
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
    });
  };

  // --------------------------------------------------
  // Derived
  // --------------------------------------------------
  const lowStockItems = useMemo(() =>
    inventoryItems.filter(i => i.quantity <= (i.reorder_level || i.min_threshold || 0)),
    [inventoryItems]
  );

  const topItems = useMemo(() =>
    [...salesOrders]
      .sort((a, b) => b.total_amount - a.total_amount)
      .slice(0, 10),
    [salesOrders]
  );

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      {/* Tab Bar */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar}>
        {REPORT_TABS.map((tab) => (
          <Pressable
            key={tab.id}
            style={[styles.tab, activeTab === tab.id && styles.tabActive]}
            onPress={() => handleTabChange(tab.id)}
          >
            <Text style={[styles.tabText, activeTab === tab.id && styles.tabTextActive]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Date Range Controls */}
      <View style={styles.dateBar}>
        <View style={styles.dateQuickBtns}>
          {(['today', 'week', 'month'] as const).map((r) => (
            <Pressable key={r} style={styles.dateQuickBtn} onPress={() => setQuickDate(r)}>
              <Text style={styles.dateQuickText}>
                {r === 'today' ? 'Today' : r === 'week' ? '7 Days' : '30 Days'}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.dateRange}>{dates.startDate} - {dates.endDate}</Text>
        <View style={styles.dateActions}>
          <Pressable style={styles.generateBtn} onPress={() => fetchReport()}>
            <Text style={styles.generateBtnText}>Generate</Text>
          </Pressable>
          <Pressable style={styles.exportBtn} onPress={exportCSV}>
            <Text style={styles.exportBtnText}>Export</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentInner}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
      >
        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.loadingText}>Generating report...</Text>
          </View>
        )}

        {error && (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => fetchReport()}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        )}

        {!loading && !error && (
          <>
            {/* ============ SALES REPORT ============ */}
            {activeTab === 'sales' && (
              <>
                {salesSummary && (
                  <View style={styles.statGrid}>
                    <StatCard label="Revenue" value={fmt(salesSummary.total_revenue)} color="success" />
                    <StatCard label="Orders" value={salesSummary.total_orders} />
                    <StatCard label="Avg Order" value={fmt(salesSummary.avg_order_value || (salesSummary.total_revenue / (salesSummary.total_orders || 1)))} />
                    <StatCard label="Completed" value={salesSummary.completed_orders} color="success" />
                  </View>
                )}

                {/* Payment Breakdown */}
                {paymentBreakdown.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Payment Methods</Text>
                    <View style={styles.card}>
                      {paymentBreakdown.map((p) => (
                        <View key={p.payment_method} style={styles.rowBetween}>
                          <Text style={styles.rowLabel}>{p.payment_method}</Text>
                          <Text style={styles.rowValue}>{fmt(p.total)} ({p.count})</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {/* Hourly Sales Chart */}
                {hourlySales.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Hourly Sales</Text>
                    <View style={styles.card}>
                      <SimpleBarChart data={hourlySales} />
                    </View>
                  </View>
                )}

                {/* Top Items */}
                {topItems.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Top Orders</Text>
                    <View style={styles.card}>
                      {topItems.map((o) => (
                        <View key={o.id} style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rowLabel}>#{o.order_number}</Text>
                            <Text style={styles.rowSub}>{o.customer_name || 'Walk-in'} - {o.status}</Text>
                          </View>
                          <Text style={styles.rowValue}>{fmt(o.total_amount)}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {!salesSummary && !loading && (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyIcon}>S</Text>
                    <Text style={styles.emptyTitle}>No Sales Data</Text>
                    <Text style={styles.emptySubtitle}>Select a date range and tap Generate</Text>
                  </View>
                )}
              </>
            )}

            {/* ============ INVENTORY REPORT ============ */}
            {activeTab === 'inventory' && (
              <>
                {inventorySummary && (
                  <View style={styles.statGrid}>
                    <StatCard label="Total Items" value={inventorySummary.total_items} />
                    <StatCard label="Stock Value" value={fmt(inventorySummary.total_value)} color="success" />
                    <StatCard label="Low Stock" value={inventorySummary.low_stock_items} color="warning" />
                    <StatCard label="Out of Stock" value={inventorySummary.out_of_stock_items || 0} color="error" />
                  </View>
                )}

                {lowStockItems.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Low Stock Items</Text>
                    <View style={styles.card}>
                      {lowStockItems.map((item) => (
                        <View key={item.id} style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rowLabel}>{item.name}</Text>
                            <Text style={styles.rowSub}>{item.quantity} {item.unit} (min: {item.reorder_level || item.min_threshold})</Text>
                          </View>
                          <View style={[styles.badge, { backgroundColor: COLORS.error + '22' }]}>
                            <Text style={[styles.badgeText, { color: COLORS.error }]}>Low</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {inventoryItems.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>All Stock ({inventoryItems.length})</Text>
                    <View style={styles.card}>
                      {inventoryItems.slice(0, 50).map((item) => {
                        const isLow = item.quantity <= (item.reorder_level || item.min_threshold || 0);
                        return (
                          <View key={item.id} style={styles.rowBetween}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rowLabel}>{item.name}</Text>
                              <Text style={styles.rowSub}>{item.quantity} {item.unit} @ {fmt(item.cost_per_unit)}/unit</Text>
                            </View>
                            <View style={[styles.badge, { backgroundColor: isLow ? COLORS.error + '22' : COLORS.success + '22' }]}>
                              <Text style={[styles.badgeText, { color: isLow ? COLORS.error : COLORS.success }]}>
                                {isLow ? 'Low' : 'OK'}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                {!inventorySummary && !loading && (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyIcon}>I</Text>
                    <Text style={styles.emptyTitle}>No Inventory Data</Text>
                    <Text style={styles.emptySubtitle}>Tap Generate to load inventory report</Text>
                  </View>
                )}
              </>
            )}

            {/* ============ STAFF REPORT ============ */}
            {activeTab === 'staff' && (
              <>
                {staffPerformance.length > 0 ? (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Staff Performance</Text>
                    <View style={styles.card}>
                      {staffPerformance.map((s) => (
                        <View key={s.user_id} style={styles.staffRow}>
                          <View style={styles.staffAvatar}>
                            <Text style={styles.staffAvatarText}>
                              {s.full_name?.charAt(0) || '?'}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rowLabel}>{s.full_name}</Text>
                            <Text style={styles.rowSub}>
                              {s.order_count} orders | {fmt(s.total_revenue)} rev | Avg {fmt(s.avg_transaction)}
                            </Text>
                            {(s.hours_worked || s.tips) ? (
                              <Text style={styles.rowSub}>
                                {s.hours_worked ? `${s.hours_worked}h worked` : ''}{s.tips ? ` | Tips: ${fmt(s.tips)}` : ''}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : !loading ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyIcon}>St</Text>
                    <Text style={styles.emptyTitle}>No Staff Data</Text>
                    <Text style={styles.emptySubtitle}>Tap Generate to load staff report</Text>
                  </View>
                ) : null}
              </>
            )}

            {/* ============ CUSTOMERS REPORT ============ */}
            {activeTab === 'customers' && (
              <>
                {customerStats.length > 0 ? (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Top Customers</Text>
                    <View style={styles.card}>
                      {customerStats.map((c) => (
                        <View key={c.id} style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rowLabel}>{c.name}</Text>
                            <Text style={styles.rowSub}>
                              {c.order_count || 0} orders | {c.points_balance || 0} pts | {c.tier || 'Bronze'}
                            </Text>
                          </View>
                          <Text style={styles.rowValue}>{fmt(c.total_spent)}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : !loading ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyIcon}>C</Text>
                    <Text style={styles.emptyTitle}>No Customer Data</Text>
                    <Text style={styles.emptySubtitle}>Tap Generate to load customer report</Text>
                  </View>
                ) : null}
              </>
            )}

            {/* ============ FINANCIAL REPORT ============ */}
            {activeTab === 'financial' && (
              <>
                {profitLoss ? (
                  <>
                    <View style={styles.section}>
                      <Text style={styles.sectionTitle}>Profit & Loss</Text>
                      <View style={styles.card}>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Revenue</Text>
                          <Text style={[styles.plValue, { color: COLORS.success }]}>{fmt(profitLoss.revenue)}</Text>
                        </View>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Cost of Goods</Text>
                          <Text style={[styles.plValue, { color: COLORS.error }]}>-{fmt(profitLoss.cost_of_goods)}</Text>
                        </View>
                        <View style={[styles.plRow, styles.plDivider]}>
                          <Text style={[styles.plLabel, { fontWeight: '700' }]}>Gross Profit</Text>
                          <Text style={[styles.plValue, { fontWeight: '700', color: COLORS.accent }]}>
                            {fmt(profitLoss.gross_profit)} ({profitLoss.gross_margin}%)
                          </Text>
                        </View>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Refunds</Text>
                          <Text style={[styles.plValue, { color: COLORS.error }]}>-{fmt(profitLoss.refunds)}</Text>
                        </View>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Discounts</Text>
                          <Text style={[styles.plValue, { color: COLORS.error }]}>-{fmt(profitLoss.discounts)}</Text>
                        </View>
                        <View style={[styles.plRow, styles.plDividerBold]}>
                          <Text style={[styles.plLabel, { fontWeight: '700', fontSize: 16 }]}>Net Profit</Text>
                          <Text style={[styles.plValue, {
                            fontWeight: '700', fontSize: 16,
                            color: profitLoss.net_profit >= 0 ? COLORS.success : COLORS.error,
                          }]}>
                            {fmt(profitLoss.net_profit)}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.section}>
                      <Text style={styles.sectionTitle}>Additional Details</Text>
                      <View style={styles.card}>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Tax Collected</Text>
                          <Text style={styles.plValue}>{fmt(profitLoss.tax_collected)}</Text>
                        </View>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Service Charges</Text>
                          <Text style={styles.plValue}>{fmt(profitLoss.service_charges)}</Text>
                        </View>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Tips</Text>
                          <Text style={styles.plValue}>{fmt(profitLoss.tips)}</Text>
                        </View>
                        <View style={styles.plRow}>
                          <Text style={styles.plLabel}>Total Orders</Text>
                          <Text style={styles.plValue}>{profitLoss.total_orders}</Text>
                        </View>
                      </View>
                    </View>

                    {/* Payment methods pie chart */}
                    {paymentBreakdown.length > 0 && (
                      <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Payment Methods</Text>
                        <View style={styles.card}>
                          <PaymentPie data={paymentBreakdown} />
                        </View>
                      </View>
                    )}
                  </>
                ) : !loading ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyIcon}>F</Text>
                    <Text style={styles.emptyTitle}>No Financial Data</Text>
                    <Text style={styles.emptySubtitle}>Tap Generate to load financial report</Text>
                  </View>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  tabBar: { maxHeight: 50, paddingHorizontal: 12, paddingVertical: 8 },
  tab: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20,
    backgroundColor: COLORS.card, marginRight: 8, borderWidth: 1, borderColor: COLORS.border,
  },
  tabActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  tabText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  dateBar: {
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: COLORS.card, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  dateQuickBtns: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  dateQuickBtn: {
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12,
    backgroundColor: COLORS.border,
  },
  dateQuickText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  dateRange: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 8 },
  dateActions: { flexDirection: 'row', gap: 8 },
  generateBtn: {
    backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 8,
    borderRadius: 8,
  },
  generateBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  exportBtn: {
    backgroundColor: COLORS.border, paddingHorizontal: 20, paddingVertical: 8,
    borderRadius: 8,
  },
  exportBtnText: { color: COLORS.textSecondary, fontWeight: '600', fontSize: 13 },
  content: { flex: 1 },
  contentInner: { padding: 16, paddingBottom: 40 },
  loadingContainer: { alignItems: 'center', paddingVertical: 60 },
  loadingText: { color: COLORS.textSecondary, marginTop: 12, fontSize: 14 },
  errorContainer: {
    backgroundColor: COLORS.error + '22', borderRadius: 12, padding: 16,
    alignItems: 'center',
  },
  errorText: { color: COLORS.error, fontSize: 14, marginBottom: 12 },
  retryBtn: {
    backgroundColor: COLORS.error, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 8,
  },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  statGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16,
  },
  statCard: {
    width: '47%', borderRadius: 12, padding: 14, borderWidth: 1,
  },
  statLabel: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  statValue: { fontSize: 20, fontWeight: '700' },
  section: { marginBottom: 16 },
  sectionTitle: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8,
  },
  card: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: COLORS.border,
  },
  rowBetween: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  rowLabel: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  rowSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  rowValue: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  staffRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  staffAvatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.accent + '33',
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  staffAvatarText: { color: COLORS.accent, fontWeight: '700', fontSize: 14 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 32, fontWeight: '700', color: COLORS.accent,
    backgroundColor: COLORS.accent + '22', width: 64, height: 64,
    borderRadius: 32, textAlign: 'center', lineHeight: 64, marginBottom: 12,
  },
  emptyTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4 },
  chartContainer: { height: 140, marginVertical: 8 },
  barRow: { flexDirection: 'row', alignItems: 'flex-end', height: 120, paddingHorizontal: 4 },
  barCol: { alignItems: 'center', marginHorizontal: 3, width: 20 },
  bar: { width: 16, borderRadius: 4 },
  barLabel: { color: COLORS.textSecondary, fontSize: 9, marginTop: 4 },
  pieRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  pieDot: { width: 12, height: 12, borderRadius: 6, marginRight: 10 },
  pieLabel: { color: COLORS.text, fontSize: 14, flex: 1, textTransform: 'capitalize' },
  pieValue: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  plRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 8,
  },
  plLabel: { color: COLORS.textSecondary, fontSize: 14 },
  plValue: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  plDivider: { borderTopWidth: 1, borderTopColor: COLORS.border, marginTop: 4, paddingTop: 12 },
  plDividerBold: { borderTopWidth: 2, borderTopColor: COLORS.text, marginTop: 4, paddingTop: 12 },
});
