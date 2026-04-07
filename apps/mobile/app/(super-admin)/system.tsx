import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, SafeAreaView, Pressable,
  RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { useApi } from '@/hooks/useApi';
import {
  SA_COLORS, SA_STATUS_COLORS, formatDateTime,
} from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface SystemMetrics {
  cpu_usage_pct: number;
  memory_used_mb: number;
  memory_total_mb: number;
  disk_used_gb: number;
  disk_total_gb: number;
  db_size_mb: number;
  connection_pool_active: number;
  connection_pool_max: number;
  redis_status: string;
  socket_connections: number;
  uptime_seconds: number;
}

interface TenantHealth {
  id: number;
  name: string;
  slug: string;
  health_score: number;
  health_tier: string;
  issues: string[];
}

interface SystemAlert {
  id: number;
  severity: 'critical' | 'warning' | 'info';
  message: string;
  source: string;
  resolved: boolean;
  created_at: string;
  acknowledged_at: string | null;
}

interface ErrorEntry {
  id: number;
  message: string;
  stack?: string;
  created_at: string;
  count: number;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function SystemHealthScreen() {
  const api = useApi();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [tenantHealth, setTenantHealth] = useState<TenantHealth[]>([]);
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [errors, setErrors] = useState<ErrorEntry[]>([]);

  const fetchAll = useCallback(async () => {
    try {
      const [metricsRes, healthRes, alertsRes, errorsRes] = await Promise.all([
        api.get('/saas/health/metrics').catch(() => ({ data: null })),
        api.get('/saas/health/tenants').catch(() => ({ data: [] })),
        api.get('/saas/health/alerts').catch(() => ({ data: [] })),
        api.get('/saas/health/errors', { params: { limit: 20 } }).catch(() => ({ data: [] })),
      ]);
      setMetrics(metricsRes.data);
      // Sort by worst health first
      const sorted = (healthRes.data || []).sort(
        (a: TenantHealth, b: TenantHealth) => (a.health_score || 0) - (b.health_score || 0)
      );
      setTenantHealth(sorted);
      setAlerts(alertsRes.data || []);
      setErrors(errorsRes.data || []);
    } catch {
      // Individual catches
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

  const acknowledgeAlert = useCallback(async (alertId: number) => {
    try {
      await api.post(`/saas/health/alerts/${alertId}/acknowledge`);
      setAlerts(prev => prev.map(a => a.id === alertId ? { ...a, acknowledged_at: new Date().toISOString() } : a));
    } catch {
      Alert.alert('Error', 'Failed to acknowledge alert');
    }
  }, [api]);

  const resolveAlert = useCallback(async (alertId: number) => {
    try {
      await api.post(`/saas/health/alerts/${alertId}/resolve`);
      setAlerts(prev => prev.filter(a => a.id !== alertId));
    } catch {
      Alert.alert('Error', 'Failed to resolve alert');
    }
  }, [api]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={SA_COLORS.accent} />
          <Text style={styles.loadingText}>Loading system health...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const formatUptime = (seconds: number): string => {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  };

  const getUsagePct = (used: number, total: number): number =>
    total > 0 ? Math.round((used / total) * 100) : 0;

  const getUsageColor = (pct: number): string =>
    pct > 90 ? SA_COLORS.error : pct > 70 ? SA_COLORS.warning : SA_COLORS.success;

  const unresolvedAlerts = alerts.filter(a => !a.resolved);
  const criticalCount = unresolvedAlerts.filter(a => a.severity === 'critical').length;
  const warningCount = unresolvedAlerts.filter(a => a.severity === 'warning').length;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
      >
        <Text style={styles.screenTitle}>System Health</Text>
        <Text style={styles.screenSub}>Infrastructure metrics and monitoring</Text>

        {/* Uptime Banner */}
        {metrics && (
          <View style={styles.uptimeBanner}>
            <View style={[styles.uptimeDot, {
              backgroundColor: criticalCount > 0 ? SA_COLORS.error : SA_COLORS.success,
            }]} />
            <Text style={styles.uptimeText}>
              {criticalCount > 0 ? 'Issues Detected' : 'All Systems Operational'}
            </Text>
            <Text style={styles.uptimeDuration}>Uptime: {formatUptime(metrics.uptime_seconds)}</Text>
          </View>
        )}

        {/* System Metrics */}
        {metrics && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>System Metrics</Text>
            <View style={styles.metricsGrid}>
              <MetricGauge
                label="CPU"
                value={`${metrics.cpu_usage_pct}%`}
                pct={metrics.cpu_usage_pct}
                color={getUsageColor(metrics.cpu_usage_pct)}
              />
              <MetricGauge
                label="Memory"
                value={`${metrics.memory_used_mb}MB`}
                subValue={`/ ${metrics.memory_total_mb}MB`}
                pct={getUsagePct(metrics.memory_used_mb, metrics.memory_total_mb)}
                color={getUsageColor(getUsagePct(metrics.memory_used_mb, metrics.memory_total_mb))}
              />
              <MetricGauge
                label="Disk"
                value={`${metrics.disk_used_gb}GB`}
                subValue={`/ ${metrics.disk_total_gb}GB`}
                pct={getUsagePct(metrics.disk_used_gb, metrics.disk_total_gb)}
                color={getUsageColor(getUsagePct(metrics.disk_used_gb, metrics.disk_total_gb))}
              />
              <MetricGauge
                label="Database"
                value={`${metrics.db_size_mb}MB`}
                pct={0}
                color={SA_COLORS.accent}
                hideBar
              />
            </View>

            <View style={styles.inlineMetricsRow}>
              <InlineMetric label="Connections" value={`${metrics.connection_pool_active}/${metrics.connection_pool_max}`} />
              <InlineMetric label="Redis" value={metrics.redis_status} valueColor={metrics.redis_status === 'connected' ? SA_COLORS.success : SA_COLORS.error} />
              <InlineMetric label="Sockets" value={String(metrics.socket_connections)} />
            </View>
          </View>
        )}

        {/* Active Alerts */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Active Alerts</Text>
            <View style={styles.alertCounts}>
              {criticalCount > 0 && (
                <View style={[styles.alertCountBadge, { backgroundColor: SA_COLORS.errorMuted }]}>
                  <Text style={[styles.alertCountText, { color: SA_COLORS.error }]}>{criticalCount} critical</Text>
                </View>
              )}
              {warningCount > 0 && (
                <View style={[styles.alertCountBadge, { backgroundColor: SA_COLORS.warningMuted }]}>
                  <Text style={[styles.alertCountText, { color: SA_COLORS.warning }]}>{warningCount} warning</Text>
                </View>
              )}
            </View>
          </View>

          {unresolvedAlerts.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>OK</Text>
              <Text style={styles.emptyText}>No active alerts</Text>
            </View>
          ) : (
            unresolvedAlerts.map(alert => (
              <View key={alert.id} style={styles.alertRow}>
                <View style={[styles.severityIndicator, {
                  backgroundColor: alert.severity === 'critical' ? SA_COLORS.error
                    : alert.severity === 'warning' ? SA_COLORS.warning : SA_COLORS.info,
                }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.alertHeader}>
                    <View style={[styles.severityBadge, {
                      backgroundColor: alert.severity === 'critical' ? SA_COLORS.errorMuted
                        : alert.severity === 'warning' ? SA_COLORS.warningMuted : SA_COLORS.infoMuted,
                    }]}>
                      <Text style={[styles.severityText, {
                        color: alert.severity === 'critical' ? SA_COLORS.error
                          : alert.severity === 'warning' ? SA_COLORS.warning : SA_COLORS.info,
                      }]}>{alert.severity}</Text>
                    </View>
                    <Text style={styles.alertSource}>{alert.source}</Text>
                  </View>
                  <Text style={styles.alertMessage}>{alert.message}</Text>
                  <Text style={styles.alertDate}>{formatDateTime(alert.created_at)}</Text>
                  <View style={styles.alertActions}>
                    {!alert.acknowledged_at && (
                      <Pressable
                        style={[styles.alertBtn, { backgroundColor: SA_COLORS.warningMuted }]}
                        onPress={() => acknowledgeAlert(alert.id)}
                      >
                        <Text style={[styles.alertBtnText, { color: SA_COLORS.warning }]}>Acknowledge</Text>
                      </Pressable>
                    )}
                    <Pressable
                      style={[styles.alertBtn, { backgroundColor: SA_COLORS.successMuted }]}
                      onPress={() => resolveAlert(alert.id)}
                    >
                      <Text style={[styles.alertBtnText, { color: SA_COLORS.success }]}>Resolve</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Per-Tenant Health */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tenant Health (worst first)</Text>
          {tenantHealth.length === 0 ? (
            <Text style={styles.emptyText}>No tenant health data</Text>
          ) : (
            tenantHealth.slice(0, 20).map(t => {
              const tierColor = t.health_tier === 'healthy' ? SA_COLORS.success
                : t.health_tier === 'watch' ? SA_COLORS.warning : SA_COLORS.error;
              return (
                <View key={t.id} style={styles.tenantHealthRow}>
                  <View style={[styles.healthScoreBadge, { borderColor: tierColor }]}>
                    <Text style={[styles.healthScoreText, { color: tierColor }]}>
                      {t.health_score ?? '—'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tenantHealthName}>{t.name}</Text>
                    <Text style={styles.tenantHealthSlug}>{t.slug}</Text>
                    {t.issues && t.issues.length > 0 && (
                      <Text style={[styles.tenantHealthIssue, { color: tierColor }]}>
                        {t.issues.join(', ')}
                      </Text>
                    )}
                  </View>
                  <View style={[styles.tierBadge, { backgroundColor: tierColor + '22' }]}>
                    <Text style={[styles.tierText, { color: tierColor }]}>{t.health_tier}</Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Recent Errors */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Errors</Text>
          {errors.length === 0 ? (
            <Text style={styles.emptyText}>No recent errors</Text>
          ) : (
            errors.slice(0, 10).map((e, idx) => (
              <View key={e.id || idx} style={styles.errorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.errorMessage} numberOfLines={2}>{e.message}</Text>
                  <Text style={styles.errorDate}>{formatDateTime(e.created_at)}</Text>
                </View>
                {e.count > 1 && (
                  <View style={styles.errorCountBadge}>
                    <Text style={styles.errorCountText}>x{e.count}</Text>
                  </View>
                )}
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
function MetricGauge({ label, value, subValue, pct, color, hideBar }: {
  label: string; value: string; subValue?: string; pct: number; color: string; hideBar?: boolean;
}) {
  return (
    <View style={styles.metricGauge}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      {subValue && <Text style={styles.metricSub}>{subValue}</Text>}
      {!hideBar && (
        <View style={styles.metricBarBg}>
          <View style={[styles.metricBarFill, { width: `${Math.min(pct, 100)}%`, backgroundColor: color }]} />
        </View>
      )}
    </View>
  );
}

function InlineMetric({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={styles.inlineMetric}>
      <Text style={styles.inlineLabel}>{label}</Text>
      <Text style={[styles.inlineValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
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

  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2, marginBottom: 16 },

  uptimeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: SA_COLORS.card, borderRadius: 10, padding: 14, marginBottom: 14,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  uptimeDot: { width: 10, height: 10, borderRadius: 5 },
  uptimeText: { color: SA_COLORS.text, fontSize: 14, fontWeight: '600', flex: 1 },
  uptimeDuration: { color: SA_COLORS.textSecondary, fontSize: 12 },

  card: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  cardTitle: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },

  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricGauge: {
    width: '47%', backgroundColor: SA_COLORS.background, borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  metricLabel: { color: SA_COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
  metricValue: { fontSize: 20, fontWeight: 'bold', marginTop: 4 },
  metricSub: { color: SA_COLORS.textSecondary, fontSize: 10 },
  metricBarBg: { height: 4, backgroundColor: SA_COLORS.border, borderRadius: 2, marginTop: 8, overflow: 'hidden' },
  metricBarFill: { height: 4, borderRadius: 2 },

  inlineMetricsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  inlineMetric: {
    flex: 1, backgroundColor: SA_COLORS.background, borderRadius: 8, padding: 10, alignItems: 'center',
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  inlineLabel: { color: SA_COLORS.textSecondary, fontSize: 10, fontWeight: '600' },
  inlineValue: { color: SA_COLORS.text, fontSize: 14, fontWeight: 'bold', marginTop: 2 },

  alertCounts: { flexDirection: 'row', gap: 6 },
  alertCountBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  alertCountText: { fontSize: 10, fontWeight: '700' },

  emptyState: { alignItems: 'center', paddingVertical: 20 },
  emptyIcon: { color: SA_COLORS.success, fontSize: 28, fontWeight: 'bold', marginBottom: 4 },
  emptyText: { color: SA_COLORS.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 8 },

  alertRow: {
    flexDirection: 'row', gap: 10, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  severityIndicator: { width: 4, borderRadius: 2 },
  alertHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  severityBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  severityText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  alertSource: { color: SA_COLORS.textSecondary, fontSize: 11 },
  alertMessage: { color: SA_COLORS.text, fontSize: 13 },
  alertDate: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 4 },
  alertActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  alertBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  alertBtnText: { fontSize: 12, fontWeight: '700' },

  tenantHealthRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  healthScoreBadge: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 2,
    justifyContent: 'center', alignItems: 'center',
  },
  healthScoreText: { fontSize: 12, fontWeight: 'bold' },
  tenantHealthName: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600' },
  tenantHealthSlug: { color: SA_COLORS.textSecondary, fontSize: 11 },
  tenantHealthIssue: { fontSize: 10, marginTop: 2 },
  tierBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  tierText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },

  errorRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  errorMessage: { color: SA_COLORS.text, fontSize: 12 },
  errorDate: { color: SA_COLORS.textSecondary, fontSize: 10, marginTop: 2 },
  errorCountBadge: {
    backgroundColor: SA_COLORS.errorMuted, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
  },
  errorCountText: { color: SA_COLORS.error, fontSize: 11, fontWeight: '700' },
});
