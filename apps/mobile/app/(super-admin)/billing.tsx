import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, SafeAreaView, Pressable,
  RefreshControl, ActivityIndicator, FlatList, Alert,
} from 'react-native';
import { useApi } from '@/hooks/useApi';
import {
  SA_COLORS, SA_PLAN_COLORS, SA_STATUS_COLORS, formatCurrency, formatDate,
} from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface BillingOverview {
  mrr_estimate: number;
  arr_estimate: number;
  subscription_rows: number;
  stripe_configured: boolean;
  tenants_by_status: Record<string, number>;
  tenants_by_plan: Record<string, number>;
  past_due_tenants: PastDueTenant[];
  trial_expiring_soon: TrialTenant[];
  recent_payments: Payment[];
  cancelled_this_month: number;
}

interface PastDueTenant {
  id: number;
  name: string;
  slug: string;
  plan: string;
  subscription_status: string;
  sub_status: string;
  amount: number | null;
}

interface TrialTenant {
  id: number;
  name: string;
  slug: string;
  plan: string;
  trial_ends_at: string;
}

interface Payment {
  id: string;
  tenant_name: string;
  amount: number;
  status: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function BillingScreen() {
  const api = useApi();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<BillingOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/saas/billing/overview');
      setData(res.data);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load billing data');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchData(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  const sendReminder = useCallback(async (tenantId: number) => {
    try {
      await api.post(`/saas/tenants/${tenantId}/send-reminder`);
      Alert.alert('Sent', 'Payment reminder sent');
    } catch {
      Alert.alert('Error', 'Failed to send reminder');
    }
  }, [api]);

  const suspendTenant = useCallback(async (tenantId: number, name: string) => {
    Alert.alert('Suspend', `Suspend "${name}" for non-payment?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Suspend', style: 'destructive',
        onPress: async () => {
          try {
            await api.post(`/saas/tenants/${tenantId}/suspend`, { reason: 'Past due payment' });
            fetchData();
          } catch {
            Alert.alert('Error', 'Failed to suspend tenant');
          }
        },
      },
    ]);
  }, [api, fetchData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={SA_COLORS.accent} />
          <Text style={styles.loadingText}>Loading billing data...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error || 'No data available'}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchData}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const mrr = Number(data.mrr_estimate || 0);
  const arr = Number(data.arr_estimate || 0);
  const byStatus = data.tenants_by_status || {};
  const byPlan = data.tenants_by_plan || {};
  const totalByPlan = Object.values(byPlan).reduce((a, b) => a + b, 0) || 1;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
      >
        {/* Header */}
        <Text style={styles.screenTitle}>Billing & Revenue</Text>
        <Text style={styles.screenSub}>MRR, subscriptions, and payment health</Text>

        {/* Stripe Warning */}
        {!data.stripe_configured && (
          <View style={styles.warningBanner}>
            <Text style={styles.warningTitle}>Stripe not configured</Text>
            <Text style={styles.warningText}>
              Set STRIPE_SECRET_KEY for live billing data. Amounts use stored subscription rows.
            </Text>
          </View>
        )}

        {/* Revenue Cards */}
        <View style={styles.revenueRow}>
          <View style={[styles.revenueCard, { borderTopColor: SA_COLORS.accent }]}>
            <Text style={styles.revenueLabel}>MRR</Text>
            <Text style={styles.revenueAmount}>{formatCurrency(mrr)}</Text>
          </View>
          <View style={[styles.revenueCard, { borderTopColor: SA_COLORS.success }]}>
            <Text style={styles.revenueLabel}>ARR</Text>
            <Text style={styles.revenueAmount}>{formatCurrency(arr)}</Text>
          </View>
          <View style={[styles.revenueCard, { borderTopColor: SA_COLORS.warning }]}>
            <Text style={styles.revenueLabel}>Subscriptions</Text>
            <Text style={styles.revenueAmount}>{data.subscription_rows}</Text>
          </View>
        </View>

        {/* Plan Distribution */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Revenue by Plan</Text>
          {Object.entries(byPlan).map(([plan, count]) => {
            const pct = Math.round((count / totalByPlan) * 100);
            const colors = SA_PLAN_COLORS[plan] || SA_PLAN_COLORS.basic;
            return (
              <View key={plan} style={styles.planRow}>
                <View style={{ flex: 1 }}>
                  <View style={styles.planLabelRow}>
                    <Text style={[styles.planName, { color: colors.text }]}>{plan}</Text>
                    <Text style={styles.planCount}>{count} tenants</Text>
                  </View>
                  <View style={styles.barBg}>
                    <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: colors.text }]} />
                  </View>
                </View>
                <Text style={styles.planPct}>{pct}%</Text>
              </View>
            );
          })}
        </View>

        {/* Subscription Status Counts */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Subscription Status</Text>
          <View style={styles.statusGrid}>
            {Object.entries(byStatus).map(([status, count]) => {
              const colors = SA_STATUS_COLORS[status] || SA_STATUS_COLORS.active;
              return (
                <View key={status} style={[styles.statusCard, { borderColor: colors.text + '33' }]}>
                  <Text style={[styles.statusCount, { color: colors.text }]}>{count}</Text>
                  <Text style={styles.statusLabel}>{status}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Churn */}
        {data.cancelled_this_month > 0 && (
          <View style={[styles.card, { borderColor: SA_COLORS.error }]}>
            <Text style={[styles.cardTitle, { color: SA_COLORS.error }]}>Churn This Month</Text>
            <Text style={styles.churnCount}>{data.cancelled_this_month} cancelled</Text>
          </View>
        )}

        {/* Past Due */}
        <View style={[styles.card, { borderColor: SA_COLORS.error }]}>
          <Text style={[styles.cardTitle, { color: SA_COLORS.error }]}>Past Due / Failed Payments</Text>
          {(data.past_due_tenants || []).length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>$</Text>
              <Text style={styles.emptyText}>No past-due tenants</Text>
            </View>
          ) : (
            data.past_due_tenants.map(t => (
              <View key={`${t.id}-${t.sub_status}`} style={styles.pastDueRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pastDueName}>{t.name}</Text>
                  <Text style={styles.pastDueSub}>{t.slug} - {t.plan} - {t.sub_status}</Text>
                </View>
                {t.amount != null && (
                  <Text style={styles.pastDueAmount}>{formatCurrency(Number(t.amount))}</Text>
                )}
                <View style={styles.pastDueActions}>
                  <Pressable
                    style={[styles.miniBtn, { backgroundColor: SA_COLORS.warningMuted }]}
                    onPress={() => sendReminder(t.id)}
                  >
                    <Text style={[styles.miniBtnText, { color: SA_COLORS.warning }]}>Remind</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.miniBtn, { backgroundColor: SA_COLORS.errorMuted }]}
                    onPress={() => suspendTenant(t.id, t.name)}
                  >
                    <Text style={[styles.miniBtnText, { color: SA_COLORS.error }]}>Suspend</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Expiring Trials */}
        <View style={[styles.card, { borderColor: SA_COLORS.warning }]}>
          <Text style={[styles.cardTitle, { color: SA_COLORS.warning }]}>Trials Ending Soon</Text>
          {(data.trial_expiring_soon || []).length === 0 ? (
            <Text style={styles.emptyText}>No trials expiring soon</Text>
          ) : (
            data.trial_expiring_soon.map(t => (
              <View key={t.id} style={styles.trialRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.trialName}>{t.name}</Text>
                  <Text style={styles.trialSub}>{t.slug} - {t.plan}</Text>
                </View>
                <Text style={styles.trialDate}>{formatDate(t.trial_ends_at)}</Text>
              </View>
            ))
          )}
        </View>

        {/* Recent Payments */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Payments</Text>
          {(data.recent_payments || []).length === 0 ? (
            <Text style={styles.emptyText}>No recent payments</Text>
          ) : (
            data.recent_payments.slice(0, 10).map((p, idx) => (
              <View key={p.id || idx} style={styles.paymentRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.paymentName}>{p.tenant_name}</Text>
                  <Text style={styles.paymentDate}>{formatDate(p.created_at)}</Text>
                </View>
                <View style={styles.paymentRight}>
                  <Text style={styles.paymentAmount}>{formatCurrency(Number(p.amount))}</Text>
                  <View style={[styles.badge, {
                    backgroundColor: p.status === 'succeeded' ? SA_COLORS.successMuted : SA_COLORS.warningMuted,
                  }]}>
                    <Text style={[styles.badgeText, {
                      color: p.status === 'succeeded' ? SA_COLORS.success : SA_COLORS.warning,
                    }]}>{p.status}</Text>
                  </View>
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
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: SA_COLORS.textSecondary, fontSize: 14 },
  errorText: { color: SA_COLORS.error, fontSize: 14, textAlign: 'center', paddingHorizontal: 20 },
  retryBtn: { backgroundColor: SA_COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 12 },
  retryBtnText: { color: '#fff', fontWeight: '700' },
  scrollContent: { padding: 16, paddingBottom: 40 },

  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2, marginBottom: 16 },

  warningBanner: {
    backgroundColor: SA_COLORS.warningMuted, borderRadius: 10, padding: 14, marginBottom: 14,
    borderWidth: 1, borderColor: SA_COLORS.warning + '44',
  },
  warningTitle: { color: SA_COLORS.warning, fontSize: 14, fontWeight: '700' },
  warningText: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 4 },

  revenueRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  revenueCard: {
    flex: 1, backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: SA_COLORS.border, borderTopWidth: 3,
  },
  revenueLabel: { color: SA_COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
  revenueAmount: { color: SA_COLORS.text, fontSize: 18, fontWeight: 'bold', marginTop: 4 },

  card: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  cardTitle: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 12 },

  planRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  planLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  planName: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  planCount: { color: SA_COLORS.textSecondary, fontSize: 11 },
  barBg: { height: 6, backgroundColor: SA_COLORS.border, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  planPct: { color: SA_COLORS.textSecondary, fontSize: 13, fontWeight: '700', width: 36, textAlign: 'right' },

  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusCard: {
    width: '47%', backgroundColor: SA_COLORS.background, borderRadius: 8, padding: 12,
    alignItems: 'center', borderWidth: 1,
  },
  statusCount: { fontSize: 22, fontWeight: 'bold' },
  statusLabel: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2, textTransform: 'capitalize' },

  churnCount: { color: SA_COLORS.error, fontSize: 28, fontWeight: 'bold' },

  emptyState: { alignItems: 'center', paddingVertical: 20 },
  emptyIcon: { color: SA_COLORS.textSecondary, fontSize: 32, fontWeight: 'bold', marginBottom: 4 },
  emptyText: { color: SA_COLORS.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 8 },

  pastDueRow: {
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  pastDueName: { color: SA_COLORS.text, fontSize: 14, fontWeight: '600' },
  pastDueSub: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  pastDueAmount: { color: SA_COLORS.error, fontSize: 14, fontWeight: '700', marginTop: 4 },
  pastDueActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  miniBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  miniBtnText: { fontSize: 12, fontWeight: '700' },

  trialRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  trialName: { color: SA_COLORS.text, fontSize: 14, fontWeight: '600' },
  trialSub: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  trialDate: { color: SA_COLORS.warning, fontSize: 12, fontWeight: '600' },

  paymentRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  paymentName: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600' },
  paymentDate: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  paymentRight: { alignItems: 'flex-end', gap: 4 },
  paymentAmount: { color: SA_COLORS.success, fontSize: 14, fontWeight: '700' },

  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
});
