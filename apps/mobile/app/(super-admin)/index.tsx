import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, SafeAreaView, Pressable,
  RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import {
  SA_COLORS, formatCurrency, formatDate, daysUntil,
} from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface PlatformStats {
  totalTenants: number;
  activeTenants: number;
  trialTenants: number;
  suspendedTenants: number;
  mrr: number;
  arr: number;
  totalOrders: number;
  openTickets: number;
  criticalAlerts: number;
}

interface HealthSummary {
  healthy: number;
  warning: number;
  critical: number;
}

interface TenantRow {
  id: number;
  name: string;
  slug: string;
  plan: string;
  subscription_status: string;
  trial_ends_at: string | null;
  created_at: string;
  health_tier?: string;
}

interface AuditEntry {
  action: string;
  resource_type: string;
  admin_name?: string;
  created_at: string;
}

interface SystemAlert {
  id: number;
  severity: string;
  message: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function PlatformDashboardScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [stats, setStats] = useState<PlatformStats>({
    totalTenants: 0, activeTenants: 0, trialTenants: 0, suspendedTenants: 0,
    mrr: 0, arr: 0, totalOrders: 0, openTickets: 0, criticalAlerts: 0,
  });
  const [health, setHealth] = useState<HealthSummary>({ healthy: 0, warning: 0, critical: 0 });
  const [recentSignups, setRecentSignups] = useState<TenantRow[]>([]);
  const [expiringTrials, setExpiringTrials] = useState<TenantRow[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditEntry[]>([]);
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [mrrHistory, setMrrHistory] = useState<{ month: string; mrr: number }[]>([]);

  const fetchAll = useCallback(async () => {
    try {
      const [tenantsRes, ticketsRes, alertsRes, revenueRes, activityRes] = await Promise.all([
        api.get('/saas/tenants').catch(() => ({ data: [] })),
        api.get('/saas/support/tickets/stats').catch(() => ({ data: {} })),
        api.get('/saas/health/alerts', { params: { severity: 'critical', resolved: false } }).catch(() => ({ data: [] })),
        api.get('/saas/analytics/revenue').catch(() => ({ data: { mrr: 0, arr: 0 } })),
        api.get('/saas/audit-logs', { params: { limit: 10 } }).catch(() => ({ data: [] })),
      ]);

      const tenants: TenantRow[] = tenantsRes.data || [];
      const ticketStats = ticketsRes.data || {};
      const alertsList: SystemAlert[] = alertsRes.data || [];
      const revenue = revenueRes.data || {};

      const now = new Date();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const signups = tenants
        .filter(t => new Date(t.created_at) >= sevenDaysAgo)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      const expiring = tenants
        .filter(t => t.subscription_status === 'trial' && t.trial_ends_at && daysUntil(t.trial_ends_at) <= 7 && daysUntil(t.trial_ends_at) >= 0)
        .sort((a, b) => daysUntil(a.trial_ends_at!) - daysUntil(b.trial_ends_at!));

      const healthCounts = { healthy: 0, warning: 0, critical: 0 };
      tenants.forEach(t => {
        if (t.health_tier === 'at_risk') healthCounts.critical++;
        else if (t.health_tier === 'watch') healthCounts.warning++;
        else healthCounts.healthy++;
      });

      setStats({
        totalTenants: tenants.length,
        activeTenants: tenants.filter(t => t.subscription_status === 'active').length,
        trialTenants: tenants.filter(t => t.subscription_status === 'trial').length,
        suspendedTenants: tenants.filter(t => t.subscription_status === 'suspended').length,
        mrr: revenue.mrr || 0,
        arr: revenue.arr || 0,
        totalOrders: revenue.total_orders || 0,
        openTickets: ticketStats.open || 0,
        criticalAlerts: alertsList.length,
      });
      setHealth(healthCounts);
      setRecentSignups(signups.slice(0, 5));
      setExpiringTrials(expiring.slice(0, 5));
      setRecentActivity(activityRes.data || []);
      setAlerts(alertsList.slice(0, 5));

      // MRR history — generate from revenue endpoint or fallback
      if (revenue.mrr_history && Array.isArray(revenue.mrr_history)) {
        setMrrHistory(revenue.mrr_history.slice(-6));
      } else {
        // Generate placeholder
        const months: { month: string; mrr: number }[] = [];
        for (let i = 5; i >= 0; i--) {
          const d = new Date();
          d.setMonth(d.getMonth() - i);
          months.push({
            month: d.toLocaleString('en-US', { month: 'short' }),
            mrr: i === 0 ? (revenue.mrr || 0) : 0,
          });
        }
        setMrrHistory(months);
      }
    } catch {
      // Individual catches handle errors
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

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={SA_COLORS.accent} />
          <Text style={styles.loadingText}>Loading platform data...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const maxMrr = Math.max(...mrrHistory.map(m => m.mrr), 1);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Platform Dashboard</Text>
            <Text style={styles.headerSub}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </Text>
          </View>
          <View style={styles.adminBadge}>
            <Text style={styles.adminBadgeText}>Platform Admin</Text>
          </View>
        </View>

        {/* KPI Cards */}
        <View style={styles.kpiRow}>
          <KpiCard label="Total Tenants" value={String(stats.totalTenants)} color={SA_COLORS.accent} />
          <KpiCard label="Active" value={String(stats.activeTenants)} color={SA_COLORS.success} />
        </View>
        <View style={styles.kpiRow}>
          <KpiCard label="MRR" value={formatCurrency(stats.mrr)} color={SA_COLORS.accent} />
          <KpiCard label="Total Orders" value={stats.totalOrders.toLocaleString()} color={SA_COLORS.success} />
        </View>

        {/* Tenant Health Summary */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tenant Health</Text>
          <View style={styles.healthRow}>
            <HealthBadge label="Healthy" count={health.healthy} color={SA_COLORS.success} />
            <HealthBadge label="Warning" count={health.warning} color={SA_COLORS.warning} />
            <HealthBadge label="Critical" count={health.critical} color={SA_COLORS.error} />
          </View>
        </View>

        {/* MRR Chart */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>MRR - Last 6 Months</Text>
          <View style={styles.chartContainer}>
            {mrrHistory.map((m, idx) => {
              const barHeight = maxMrr > 0 ? (m.mrr / maxMrr) * 80 : 0;
              const isLast = idx === mrrHistory.length - 1;
              return (
                <View key={m.month + idx} style={styles.chartBarWrapper}>
                  <Text style={styles.chartBarValue}>
                    {m.mrr > 0 ? `$${Math.round(m.mrr)}` : ''}
                  </Text>
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height: Math.max(barHeight, 4),
                        backgroundColor: isLast ? SA_COLORS.accent : SA_COLORS.border,
                      },
                    ]}
                  />
                  <Text style={[styles.chartLabel, isLast && { color: SA_COLORS.accent }]}>
                    {m.month}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Recent Signups */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Signups (7 days)</Text>
          {recentSignups.length === 0 ? (
            <Text style={styles.emptyText}>No new signups</Text>
          ) : (
            recentSignups.map(t => (
              <Pressable
                key={t.id}
                style={styles.listRow}
                onPress={() => router.push('/(super-admin)/tenants' as any)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.listRowTitle}>{t.name}</Text>
                  <Text style={styles.listRowSub}>{t.slug} - {t.plan}</Text>
                </View>
                <Text style={styles.listRowDate}>{formatDate(t.created_at)}</Text>
              </Pressable>
            ))
          )}
        </View>

        {/* Expiring Trials */}
        {expiringTrials.length > 0 && (
          <View style={[styles.card, { borderColor: SA_COLORS.warning, borderWidth: 1 }]}>
            <Text style={[styles.cardTitle, { color: SA_COLORS.warning }]}>Expiring Trials</Text>
            {expiringTrials.map(t => (
              <View key={t.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listRowTitle}>{t.name}</Text>
                  <Text style={styles.listRowSub}>{t.slug}</Text>
                </View>
                <View style={[styles.badge, { backgroundColor: SA_COLORS.warningMuted }]}>
                  <Text style={[styles.badgeText, { color: SA_COLORS.warning }]}>
                    {daysUntil(t.trial_ends_at!)}d left
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* System Alerts */}
        {alerts.length > 0 && (
          <View style={[styles.card, { borderColor: SA_COLORS.error, borderWidth: 1 }]}>
            <Text style={[styles.cardTitle, { color: SA_COLORS.error }]}>System Alerts</Text>
            {alerts.map(a => (
              <View key={a.id} style={styles.listRow}>
                <View style={[styles.severityDot, { backgroundColor: SA_COLORS.error }]} />
                <Text style={[styles.listRowTitle, { flex: 1 }]}>{a.message}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionsGrid}>
          <QuickActionBtn label="Create Tenant" icon="+" color={SA_COLORS.accent} onPress={() => router.push('/(super-admin)/tenants' as any)} />
          <QuickActionBtn label="Announcements" icon="A" color={SA_COLORS.warning} onPress={() => router.push('/(super-admin)/announcements' as any)} />
          <QuickActionBtn label="View Alerts" icon="!" color={SA_COLORS.error} onPress={() => router.push('/(super-admin)/system' as any)} />
          <QuickActionBtn label="Support" icon="S" color={SA_COLORS.success} onPress={() => router.push('/(super-admin)/support' as any)} />
        </View>

        {/* Recent Activity */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Recent Activity</Text>
            <Pressable onPress={() => router.push('/(super-admin)/audit' as any)}>
              <Text style={styles.linkText}>View all</Text>
            </Pressable>
          </View>
          {recentActivity.length === 0 ? (
            <Text style={styles.emptyText}>No recent activity</Text>
          ) : (
            recentActivity.map((a, idx) => (
              <View key={idx} style={styles.listRow}>
                <View style={styles.activityDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.listRowTitle}>{a.action}</Text>
                  <Text style={styles.listRowSub}>
                    {a.resource_type ? `${a.resource_type} - ` : ''}{formatDate(a.created_at)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function KpiCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.kpiCard}>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
      <View style={[styles.kpiAccent, { backgroundColor: color }]} />
    </View>
  );
}

function HealthBadge({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <View style={[styles.healthBadge, { borderColor: color + '44' }]}>
      <View style={[styles.healthDot, { backgroundColor: color }]} />
      <Text style={[styles.healthCount, { color }]}>{count}</Text>
      <Text style={styles.healthLabel}>{label}</Text>
    </View>
  );
}

function QuickActionBtn({ label, icon, color, onPress }: { label: string; icon: string; color: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.actionCard, pressed && { opacity: 0.7 }]} onPress={onPress}>
      <View style={[styles.actionIcon, { backgroundColor: color + '22' }]}>
        <Text style={[styles.actionIconText, { color }]}>{icon}</Text>
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: SA_COLORS.textSecondary, fontSize: 14 },
  scrollContent: { padding: 16, paddingBottom: 40 },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  headerTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  headerSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  adminBadge: {
    backgroundColor: SA_COLORS.accentMuted,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6,
    borderWidth: 1, borderColor: SA_COLORS.accent + '44',
  },
  adminBadgeText: { color: SA_COLORS.accent, fontSize: 11, fontWeight: '700' },

  kpiRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  kpiCard: {
    flex: 1, backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 16,
    borderWidth: 1, borderColor: SA_COLORS.border, overflow: 'hidden',
  },
  kpiValue: { color: SA_COLORS.text, fontSize: 22, fontWeight: 'bold' },
  kpiLabel: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 4 },
  kpiAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },

  card: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  cardTitle: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },

  healthRow: { flexDirection: 'row', gap: 8 },
  healthBadge: {
    flex: 1, alignItems: 'center', padding: 12, borderRadius: 8,
    backgroundColor: SA_COLORS.background, borderWidth: 1,
  },
  healthDot: { width: 8, height: 8, borderRadius: 4, marginBottom: 6 },
  healthCount: { fontSize: 20, fontWeight: 'bold' },
  healthLabel: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  chartContainer: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', height: 110 },
  chartBarWrapper: { alignItems: 'center', gap: 4, flex: 1 },
  chartBarValue: { color: SA_COLORS.textSecondary, fontSize: 8 },
  chartBar: { width: 28, borderRadius: 4, minHeight: 4 },
  chartLabel: { color: SA_COLORS.textSecondary, fontSize: 11 },

  listRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border, gap: 10,
  },
  listRowTitle: { color: SA_COLORS.text, fontSize: 14, fontWeight: '600' },
  listRowSub: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  listRowDate: { color: SA_COLORS.textSecondary, fontSize: 12 },

  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  severityDot: { width: 8, height: 8, borderRadius: 4, marginRight: 4 },

  emptyText: { color: SA_COLORS.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 20 },

  sectionTitle: { color: SA_COLORS.text, fontSize: 18, fontWeight: 'bold', marginBottom: 12, marginTop: 4 },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  actionCard: {
    width: '48%', backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  actionIcon: { width: 36, height: 36, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  actionIconText: { fontSize: 16, fontWeight: 'bold' },
  actionLabel: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600', flex: 1 },

  linkText: { color: SA_COLORS.accent, fontSize: 12, fontWeight: '600' },
  activityDot: {
    width: 8, height: 8, borderRadius: 4, backgroundColor: SA_COLORS.accent,
  },
});
