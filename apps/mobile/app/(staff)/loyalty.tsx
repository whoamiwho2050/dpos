import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  ScrollView,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface LoyaltyAccount {
  id: number;
  customer_id: number;
  customer_name: string;
  phone?: string;
  tier: string;
  points_balance: number;
  total_points_earned: number;
  total_orders?: number;
  total_spent?: number;
}

interface LoyaltyTransaction {
  id: number;
  customer_name?: string;
  transaction_type: string;
  points_change: number;
  notes?: string;
  created_at: string;
}

interface TierSetting {
  name: string;
  min_points: number;
  benefits: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e',
  card: '#16213e',
  accent: '#6c63ff',
  text: '#ffffff',
  textSecondary: '#8888aa',
  success: '#00c853',
  warning: '#ffa726',
  error: '#ef5350',
  border: '#2d2d44',
};

const TIER_COLORS: Record<string, string> = {
  Bronze: '#cd7f32',
  Silver: '#c0c0c0',
  Gold: '#ffd700',
};

const DEFAULT_TIERS: TierSetting[] = [
  { name: 'Bronze', min_points: 0, benefits: 'Earn 1 point per $1 spent' },
  { name: 'Silver', min_points: 500, benefits: '1.5x points, birthday reward' },
  { name: 'Gold', min_points: 1500, benefits: '2x points, free delivery, exclusive offers' },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function LoyaltyScreen() {
  const api = useApi();

  const [accounts, setAccounts] = useState<LoyaltyAccount[]>([]);
  const [recentTxns, setRecentTxns] = useState<LoyaltyTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'accounts' | 'transactions' | 'tiers'>('overview');

  // Award points modal
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [awardCustomerId, setAwardCustomerId] = useState<number | null>(null);
  const [awardPoints, setAwardPoints] = useState('');
  const [awardReason, setAwardReason] = useState('');
  const [awarding, setAwarding] = useState(false);

  // Tier settings
  const [tiers, setTiers] = useState<TierSetting[]>(DEFAULT_TIERS);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [accountsRes, txnsRes] = await Promise.all([
        api.get('/loyalty'),
        api.get('/loyalty/transactions?limit=30').catch(() => ({ data: [] })),
      ]);
      setAccounts(Array.isArray(accountsRes.data) ? accountsRes.data : []);
      setRecentTxns(Array.isArray(txnsRes.data) ? txnsRes.data : []);

      try {
        const tiersRes = await api.get('/loyalty/tiers');
        if (Array.isArray(tiersRes.data) && tiersRes.data.length > 0) {
          setTiers(tiersRes.data);
        }
      } catch {
        // use defaults
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load loyalty data');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Award points
  // --------------------------------------------------
  const handleAwardPoints = async () => {
    if (!awardCustomerId) {
      Alert.alert('Validation', 'Select a customer');
      return;
    }
    const pts = parseInt(awardPoints);
    if (isNaN(pts) || pts <= 0) {
      Alert.alert('Validation', 'Enter a valid points amount');
      return;
    }
    setAwarding(true);
    try {
      await api.post(`/customers/${awardCustomerId}/loyalty/add`, {
        points: pts,
        notes: awardReason || 'Manual award',
      });
      setShowAwardModal(false);
      setAwardPoints('');
      setAwardReason('');
      setAwardCustomerId(null);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to award points');
    } finally {
      setAwarding(false);
    }
  };

  // --------------------------------------------------
  // Stats
  // --------------------------------------------------
  const totalPoints = accounts.reduce((sum, a) => sum + a.points_balance, 0);
  const bronzeCount = accounts.filter((a) => a.tier === 'Bronze').length;
  const silverCount = accounts.filter((a) => a.tier === 'Silver').length;
  const goldCount = accounts.filter((a) => a.tier === 'Gold').length;
  const totalIssued = accounts.reduce((sum, a) => sum + (a.total_points_earned || 0), 0);
  const redemptionRate = totalIssued > 0 ? ((totalIssued - totalPoints) / totalIssued * 100).toFixed(1) : '0';

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading loyalty program...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={COLORS.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchData}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        <Text style={styles.screenTitle}>Loyalty Program</Text>

        {/* Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabRow}>
          {(['overview', 'accounts', 'transactions', 'tiers'] as const).map((tab) => (
            <Pressable
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {activeTab === 'overview' && (
          <View style={styles.section}>
            {/* Overview Stats */}
            <View style={styles.overviewGrid}>
              <View style={styles.overviewCard}>
                <Ionicons name="people" size={24} color={COLORS.accent} />
                <Text style={styles.overviewValue}>{accounts.length}</Text>
                <Text style={styles.overviewLabel}>Active Members</Text>
              </View>
              <View style={styles.overviewCard}>
                <Ionicons name="star" size={24} color={COLORS.warning} />
                <Text style={styles.overviewValue}>{totalIssued.toLocaleString()}</Text>
                <Text style={styles.overviewLabel}>Points Issued</Text>
              </View>
              <View style={styles.overviewCard}>
                <Ionicons name="trending-up" size={24} color={COLORS.success} />
                <Text style={styles.overviewValue}>{redemptionRate}%</Text>
                <Text style={styles.overviewLabel}>Redemption Rate</Text>
              </View>
              <View style={styles.overviewCard}>
                <Ionicons name="wallet" size={24} color={COLORS.textSecondary} />
                <Text style={styles.overviewValue}>{totalPoints.toLocaleString()}</Text>
                <Text style={styles.overviewLabel}>Outstanding Points</Text>
              </View>
            </View>

            {/* Tier Distribution */}
            <Text style={styles.sectionTitle}>Tier Distribution</Text>
            <View style={styles.tierDistRow}>
              {[
                { name: 'Bronze', count: bronzeCount, color: TIER_COLORS.Bronze },
                { name: 'Silver', count: silverCount, color: TIER_COLORS.Silver },
                { name: 'Gold', count: goldCount, color: TIER_COLORS.Gold },
              ].map((t) => (
                <View key={t.name} style={[styles.tierDistCard, { borderColor: t.color + '44' }]}>
                  <Ionicons name="trophy" size={20} color={t.color} />
                  <Text style={[styles.tierDistValue, { color: t.color }]}>{t.count}</Text>
                  <Text style={styles.tierDistLabel}>{t.name}</Text>
                </View>
              ))}
            </View>

            {/* Quick Award */}
            <Pressable
              style={styles.awardBtn}
              onPress={() => setShowAwardModal(true)}
            >
              <Ionicons name="gift" size={20} color="#fff" />
              <Text style={styles.awardBtnText}>Award Points</Text>
            </Pressable>
          </View>
        )}

        {activeTab === 'accounts' && (
          <View style={styles.section}>
            {accounts.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="gift" size={48} color={COLORS.textSecondary} />
                <Text style={styles.emptyText}>
                  No loyalty accounts. Customers get accounts automatically when they place orders.
                </Text>
              </View>
            ) : (
              accounts.map((acc) => {
                const tierColor = TIER_COLORS[acc.tier] || COLORS.textSecondary;
                return (
                  <View key={acc.id} style={styles.accountCard}>
                    <View style={styles.accountHeader}>
                      <View style={[styles.accountAvatar, { backgroundColor: COLORS.accent }]}>
                        <Text style={styles.accountAvatarText}>
                          {acc.customer_name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.accountName}>{acc.customer_name}</Text>
                        {acc.phone && (
                          <Text style={styles.accountPhone}>{acc.phone}</Text>
                        )}
                      </View>
                      <View style={[styles.tierBadge, { backgroundColor: tierColor + '22' }]}>
                        <Text style={[styles.tierBadgeText, { color: tierColor }]}>
                          {acc.tier}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.accountStats}>
                      <View style={styles.accountStat}>
                        <Text style={styles.accountStatValue}>{acc.points_balance}</Text>
                        <Text style={styles.accountStatLabel}>Points</Text>
                      </View>
                      <View style={styles.accountStat}>
                        <Text style={styles.accountStatValue}>{acc.total_orders || 0}</Text>
                        <Text style={styles.accountStatLabel}>Orders</Text>
                      </View>
                      <View style={styles.accountStat}>
                        <Text style={[styles.accountStatValue, { color: COLORS.accent }]}>
                          ${(acc.total_spent || 0).toFixed(2)}
                        </Text>
                        <Text style={styles.accountStatLabel}>Spent</Text>
                      </View>
                    </View>
                    <Pressable
                      style={styles.accountAwardBtn}
                      onPress={() => {
                        setAwardCustomerId(acc.customer_id);
                        setShowAwardModal(true);
                      }}
                    >
                      <Ionicons name="gift" size={14} color={COLORS.accent} />
                      <Text style={styles.accountAwardText}>Award Points</Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </View>
        )}

        {activeTab === 'transactions' && (
          <View style={styles.section}>
            {recentTxns.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="swap-vertical" size={48} color={COLORS.textSecondary} />
                <Text style={styles.emptyText}>No recent transactions</Text>
              </View>
            ) : (
              recentTxns.map((txn) => (
                <View key={txn.id} style={styles.txnCard}>
                  <View style={styles.txnLeft}>
                    <Ionicons
                      name={txn.points_change > 0 ? 'arrow-up-circle' : 'arrow-down-circle'}
                      size={24}
                      color={txn.points_change > 0 ? COLORS.success : COLORS.error}
                    />
                    <View style={{ flex: 1 }}>
                      {txn.customer_name && (
                        <Text style={styles.txnCustomer}>{txn.customer_name}</Text>
                      )}
                      <Text style={styles.txnType}>{txn.transaction_type}</Text>
                      {txn.notes && <Text style={styles.txnNotes}>{txn.notes}</Text>}
                      <Text style={styles.txnDate}>
                        {new Date(txn.created_at).toLocaleString()}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.txnPoints,
                      { color: txn.points_change > 0 ? COLORS.success : COLORS.error },
                    ]}
                  >
                    {txn.points_change > 0 ? '+' : ''}{txn.points_change}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'tiers' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Tier Settings</Text>
            {tiers.map((tier) => {
              const color = TIER_COLORS[tier.name] || COLORS.accent;
              return (
                <View key={tier.name} style={styles.tierSettingCard}>
                  <View style={styles.tierSettingHeader}>
                    <Ionicons name="trophy" size={22} color={color} />
                    <Text style={[styles.tierSettingName, { color }]}>{tier.name}</Text>
                  </View>
                  <View style={styles.tierSettingDetail}>
                    <Text style={styles.tierSettingLabel}>Threshold</Text>
                    <Text style={styles.tierSettingValue}>{tier.min_points} points</Text>
                  </View>
                  <View style={styles.tierSettingDetail}>
                    <Text style={styles.tierSettingLabel}>Benefits</Text>
                    <Text style={styles.tierSettingValue}>{tier.benefits}</Text>
                  </View>
                </View>
              );
            })}

            <View style={styles.earningRuleCard}>
              <Text style={styles.earningRuleTitle}>Points Earning Rules</Text>
              <View style={styles.earningRule}>
                <Ionicons name="cash" size={16} color={COLORS.success} />
                <Text style={styles.earningRuleText}>1 point per $1 spent (base rate)</Text>
              </View>
              <View style={styles.earningRule}>
                <Ionicons name="star" size={16} color={COLORS.warning} />
                <Text style={styles.earningRuleText}>Silver: 1.5x multiplier</Text>
              </View>
              <View style={styles.earningRule}>
                <Ionicons name="trophy" size={16} color={TIER_COLORS.Gold} />
                <Text style={styles.earningRuleText}>Gold: 2x multiplier</Text>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Award Points Modal */}
      <Modal visible={showAwardModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Award Points</Text>
              <Pressable onPress={() => setShowAwardModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Select Customer</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                {accounts.map((acc) => (
                  <Pressable
                    key={acc.customer_id}
                    style={[
                      styles.customerChip,
                      awardCustomerId === acc.customer_id && styles.customerChipActive,
                    ]}
                    onPress={() => setAwardCustomerId(acc.customer_id)}
                  >
                    <Text
                      style={[
                        styles.customerChipText,
                        awardCustomerId === acc.customer_id && styles.customerChipTextActive,
                      ]}
                    >
                      {acc.customer_name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>Points</Text>
              <TextInput
                style={styles.input}
                value={awardPoints}
                onChangeText={setAwardPoints}
                keyboardType="numeric"
                placeholder="Enter points amount"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.fieldLabel}>Reason</Text>
              <TextInput
                style={styles.input}
                value={awardReason}
                onChangeText={setAwardReason}
                placeholder="e.g. Referral bonus, Promotion"
                placeholderTextColor={COLORS.textSecondary}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowAwardModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleAwardPoints}
                disabled={awarding}
              >
                {awarding ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Award</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  centered: { flex: 1, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: COLORS.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: COLORS.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: COLORS.accent, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '600' },
  screenTitle: { fontSize: 22, fontWeight: '700', color: COLORS.text, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },

  tabRow: { paddingHorizontal: 16, paddingVertical: 10, maxHeight: 52 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, marginRight: 8 },
  tabActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  tabText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: COLORS.accent },
  section: { paddingHorizontal: 16 },

  // Overview
  overviewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  overviewCard: { width: '47%', backgroundColor: COLORS.card, borderRadius: 12, padding: 16, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  overviewValue: { color: COLORS.text, fontSize: 22, fontWeight: '700', marginTop: 8 },
  overviewLabel: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },

  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: '600', marginBottom: 10, marginTop: 8 },
  tierDistRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  tierDistCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1 },
  tierDistValue: { fontSize: 20, fontWeight: '700', marginTop: 6 },
  tierDistLabel: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },

  awardBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: COLORS.accent, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  awardBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  // Accounts
  accountCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  accountHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  accountAvatar: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  accountAvatarText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  accountName: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  accountPhone: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  tierBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  tierBadgeText: { fontSize: 11, fontWeight: '600' },
  accountStats: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  accountStat: { flex: 1, backgroundColor: COLORS.background, borderRadius: 8, padding: 10, alignItems: 'center' },
  accountStatValue: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  accountStatLabel: { color: COLORS.textSecondary, fontSize: 10, marginTop: 2 },
  accountAwardBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  accountAwardText: { color: COLORS.accent, fontSize: 13, fontWeight: '500' },

  // Transactions
  txnCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  txnLeft: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, flex: 1 },
  txnCustomer: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  txnType: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  txnNotes: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  txnDate: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },
  txnPoints: { fontSize: 16, fontWeight: '700' },

  // Tiers
  tierSettingCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  tierSettingHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  tierSettingName: { fontSize: 16, fontWeight: '700' },
  tierSettingDetail: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  tierSettingLabel: { color: COLORS.textSecondary, fontSize: 13 },
  tierSettingValue: { color: COLORS.text, fontSize: 13, fontWeight: '500', flex: 1, textAlign: 'right' },

  earningRuleCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginTop: 8, borderWidth: 1, borderColor: COLORS.border },
  earningRuleTitle: { color: COLORS.text, fontSize: 15, fontWeight: '600', marginBottom: 10 },
  earningRule: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  earningRuleText: { color: COLORS.textSecondary, fontSize: 13 },

  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyText: { color: COLORS.textSecondary, fontSize: 14, marginTop: 12, textAlign: 'center' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: COLORS.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.border },
  footerBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtn: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  cancelBtnText: { color: COLORS.textSecondary, fontWeight: '600' },
  saveBtn: { backgroundColor: COLORS.accent },
  saveBtnText: { color: '#fff', fontWeight: '600' },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.text, fontSize: 15 },
  customerChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, marginRight: 6 },
  customerChipActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  customerChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  customerChipTextActive: { color: COLORS.accent },
});
