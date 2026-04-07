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
interface GiftCard {
  id: number;
  code: string;
  initial_amount: number;
  balance: number;
  recipient_name?: string;
  recipient_email?: string;
  message?: string;
  status: 'active' | 'redeemed' | 'deactivated' | 'expired';
  issued_at: string;
  transactions?: GiftCardTransaction[];
}

interface GiftCardTransaction {
  id: number;
  type: 'issue' | 'redeem' | 'refund';
  amount: number;
  notes?: string;
  created_at: string;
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

const STATUS_CONFIG: Record<string, { color: string }> = {
  active: { color: COLORS.success },
  redeemed: { color: COLORS.textSecondary },
  deactivated: { color: COLORS.error },
  expired: { color: COLORS.warning },
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function GiftCardsScreen() {
  const api = useApi();

  const [giftCards, setGiftCards] = useState<GiftCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Issue card modal
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueForm, setIssueForm] = useState({
    amount: '',
    recipient_name: '',
    recipient_email: '',
    message: '',
  });
  const [issuing, setIssuing] = useState(false);

  // Check balance modal
  const [showCheckModal, setShowCheckModal] = useState(false);
  const [checkCode, setCheckCode] = useState('');
  const [checkResult, setCheckResult] = useState<GiftCard | null>(null);
  const [checking, setChecking] = useState(false);

  // Redeem modal
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemAmount, setRedeemAmount] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Card detail modal
  const [selectedCard, setSelectedCard] = useState<GiftCard | null>(null);
  const [cardTransactions, setCardTransactions] = useState<GiftCardTransaction[]>([]);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/gift-cards');
      setGiftCards(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load gift cards');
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
  // Issue new card
  // --------------------------------------------------
  const handleIssue = async () => {
    const amount = parseFloat(issueForm.amount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Validation', 'Enter a valid amount');
      return;
    }
    setIssuing(true);
    try {
      await api.post('/gift-cards', {
        amount,
        recipient_name: issueForm.recipient_name || null,
        recipient_email: issueForm.recipient_email || null,
        message: issueForm.message || null,
      });
      setShowIssueModal(false);
      setIssueForm({ amount: '', recipient_name: '', recipient_email: '', message: '' });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to issue gift card');
    } finally {
      setIssuing(false);
    }
  };

  // --------------------------------------------------
  // Check balance
  // --------------------------------------------------
  const handleCheckBalance = async () => {
    if (!checkCode.trim()) {
      Alert.alert('Validation', 'Enter a gift card code');
      return;
    }
    setChecking(true);
    setCheckResult(null);
    try {
      const res = await api.get(`/gift-cards/check/${encodeURIComponent(checkCode.trim())}`);
      setCheckResult(res.data);
    } catch (err: any) {
      Alert.alert('Not Found', err.response?.data?.error || 'Gift card not found');
    } finally {
      setChecking(false);
    }
  };

  // --------------------------------------------------
  // Redeem
  // --------------------------------------------------
  const handleRedeem = async () => {
    if (!redeemCode.trim()) {
      Alert.alert('Validation', 'Enter a gift card code');
      return;
    }
    const amount = parseFloat(redeemAmount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Validation', 'Enter a valid amount');
      return;
    }
    setRedeeming(true);
    try {
      await api.post(`/gift-cards/redeem`, {
        code: redeemCode.trim(),
        amount,
      });
      setShowRedeemModal(false);
      setRedeemCode('');
      setRedeemAmount('');
      fetchData();
      Alert.alert('Success', 'Gift card redeemed successfully');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to redeem');
    } finally {
      setRedeeming(false);
    }
  };

  // --------------------------------------------------
  // Deactivate
  // --------------------------------------------------
  const handleDeactivate = (card: GiftCard) => {
    Alert.alert(
      'Deactivate Card',
      `Deactivate card ${card.code}? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.put(`/gift-cards/${card.id}/deactivate`);
              fetchData();
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to deactivate');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Card detail
  // --------------------------------------------------
  const viewCardDetail = async (card: GiftCard) => {
    setSelectedCard(card);
    try {
      const res = await api.get(`/gift-cards/${card.id}/transactions`);
      setCardTransactions(Array.isArray(res.data) ? res.data : []);
    } catch {
      setCardTransactions([]);
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading gift cards...</Text>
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

  const activeCards = giftCards.filter((c) => c.status === 'active');
  const totalBalance = activeCards.reduce((sum, c) => sum + c.balance, 0);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Gift Cards</Text>
        <Pressable style={styles.addBtn} onPress={() => setShowIssueModal(true)}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={styles.addBtnText}>Issue</Text>
        </Pressable>
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{giftCards.length}</Text>
          <Text style={styles.statLabel}>Total Cards</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statValue, { color: COLORS.success }]}>{activeCards.length}</Text>
          <Text style={styles.statLabel}>Active</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statValue, { color: COLORS.accent }]}>${totalBalance.toFixed(2)}</Text>
          <Text style={styles.statLabel}>Balance</Text>
        </View>
      </View>

      {/* Quick Actions */}
      <View style={styles.quickActions}>
        <Pressable
          style={styles.quickActionBtn}
          onPress={() => setShowCheckModal(true)}
        >
          <Ionicons name="search" size={18} color={COLORS.accent} />
          <Text style={styles.quickActionText}>Check Balance</Text>
        </Pressable>
        <Pressable
          style={styles.quickActionBtn}
          onPress={() => setShowRedeemModal(true)}
        >
          <Ionicons name="card" size={18} color={COLORS.success} />
          <Text style={[styles.quickActionText, { color: COLORS.success }]}>Redeem</Text>
        </Pressable>
      </View>

      {/* Gift Card List */}
      <FlatList
        data={giftCards}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="gift" size={48} color={COLORS.textSecondary} />
            <Text style={styles.emptyText}>No gift cards issued yet</Text>
          </View>
        }
        renderItem={({ item }) => {
          const statusConf = STATUS_CONFIG[item.status] || STATUS_CONFIG.active;
          return (
            <Pressable
              style={styles.giftCardItem}
              onPress={() => viewCardDetail(item)}
            >
              <View style={styles.giftCardHeader}>
                <View style={styles.giftCardIcon}>
                  <Ionicons name="gift" size={20} color={COLORS.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.giftCardCode}>{item.code}</Text>
                  {item.recipient_name && (
                    <Text style={styles.giftCardRecipient}>
                      To: {item.recipient_name}
                    </Text>
                  )}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: statusConf.color + '22' }]}>
                  <Text style={[styles.statusText, { color: statusConf.color }]}>
                    {item.status}
                  </Text>
                </View>
              </View>

              <View style={styles.giftCardBalance}>
                <View>
                  <Text style={styles.balanceLabel}>Balance</Text>
                  <Text style={styles.balanceValue}>${item.balance.toFixed(2)}</Text>
                </View>
                <View>
                  <Text style={styles.balanceLabel}>Original</Text>
                  <Text style={styles.balanceOriginal}>${item.initial_amount.toFixed(2)}</Text>
                </View>
                <View>
                  <Text style={styles.balanceLabel}>Issued</Text>
                  <Text style={styles.balanceDate}>
                    {new Date(item.issued_at).toLocaleDateString()}
                  </Text>
                </View>
              </View>

              {item.status === 'active' && (
                <View style={styles.giftCardActions}>
                  <Pressable
                    style={[styles.gcActionBtn, { backgroundColor: COLORS.success + '22' }]}
                    onPress={() => {
                      setRedeemCode(item.code);
                      setShowRedeemModal(true);
                    }}
                  >
                    <Ionicons name="card" size={14} color={COLORS.success} />
                    <Text style={[styles.gcActionText, { color: COLORS.success }]}>Redeem</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.gcActionBtn, { backgroundColor: COLORS.error + '22' }]}
                    onPress={() => handleDeactivate(item)}
                  >
                    <Ionicons name="close-circle" size={14} color={COLORS.error} />
                    <Text style={[styles.gcActionText, { color: COLORS.error }]}>Deactivate</Text>
                  </Pressable>
                </View>
              )}
            </Pressable>
          );
        }}
      />

      {/* Issue Card Modal */}
      <Modal visible={showIssueModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Issue Gift Card</Text>
              <Pressable onPress={() => setShowIssueModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Amount *</Text>
              <View style={styles.currencyRow}>
                <Text style={styles.currencySymbol}>$</Text>
                <TextInput
                  style={styles.currencyInput}
                  value={issueForm.amount}
                  onChangeText={(v) => setIssueForm({ ...issueForm, amount: v })}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textSecondary}
                  autoFocus
                />
              </View>

              {/* Quick amounts */}
              <View style={styles.quickAmountRow}>
                {[10, 25, 50, 100].map((amt) => (
                  <Pressable
                    key={amt}
                    style={styles.quickAmountBtn}
                    onPress={() => setIssueForm({ ...issueForm, amount: String(amt) })}
                  >
                    <Text style={styles.quickAmountText}>${amt}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Recipient Name</Text>
              <TextInput
                style={styles.input}
                value={issueForm.recipient_name}
                onChangeText={(v) => setIssueForm({ ...issueForm, recipient_name: v })}
                placeholder="Optional"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.fieldLabel}>Recipient Email</Text>
              <TextInput
                style={styles.input}
                value={issueForm.recipient_email}
                onChangeText={(v) => setIssueForm({ ...issueForm, recipient_email: v })}
                placeholder="Optional - send notification"
                placeholderTextColor={COLORS.textSecondary}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>Custom Message</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={issueForm.message}
                onChangeText={(v) => setIssueForm({ ...issueForm, message: v })}
                placeholder="Optional gift message"
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowIssueModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleIssue}
                disabled={issuing}
              >
                {issuing ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Issue Card</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Check Balance Modal */}
      <Modal visible={showCheckModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: 400 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Check Balance</Text>
              <Pressable onPress={() => { setShowCheckModal(false); setCheckResult(null); setCheckCode(''); }}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Gift Card Code</Text>
              <TextInput
                style={styles.input}
                value={checkCode}
                onChangeText={setCheckCode}
                placeholder="Enter code"
                placeholderTextColor={COLORS.textSecondary}
                autoCapitalize="characters"
                autoFocus
              />
              <Pressable
                style={[styles.checkBtn, checking && { opacity: 0.6 }]}
                onPress={handleCheckBalance}
                disabled={checking}
              >
                {checking ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.checkBtnText}>Check</Text>
                )}
              </Pressable>

              {checkResult && (
                <View style={styles.checkResultBox}>
                  <Text style={styles.checkResultCode}>{checkResult.code}</Text>
                  <Text style={styles.checkResultBalance}>
                    ${checkResult.balance.toFixed(2)}
                  </Text>
                  <Text style={styles.checkResultStatus}>
                    Status: {checkResult.status}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Redeem Modal */}
      <Modal visible={showRedeemModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: 380 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Redeem Gift Card</Text>
              <Pressable onPress={() => setShowRedeemModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Gift Card Code</Text>
              <TextInput
                style={styles.input}
                value={redeemCode}
                onChangeText={setRedeemCode}
                placeholder="Enter code"
                placeholderTextColor={COLORS.textSecondary}
                autoCapitalize="characters"
              />

              <Text style={styles.fieldLabel}>Amount</Text>
              <View style={styles.currencyRow}>
                <Text style={styles.currencySymbol}>$</Text>
                <TextInput
                  style={styles.currencyInput}
                  value={redeemAmount}
                  onChangeText={setRedeemAmount}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textSecondary}
                />
              </View>
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowRedeemModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, { backgroundColor: COLORS.success }]}
                onPress={handleRedeem}
                disabled={redeeming}
              >
                {redeeming ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Redeem</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Card Detail Modal */}
      {selectedCard && (
        <Modal visible={!!selectedCard} animationType="slide" transparent>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Card Details</Text>
                <Pressable onPress={() => setSelectedCard(null)}>
                  <Ionicons name="close" size={24} color={COLORS.text} />
                </Pressable>
              </View>
              <ScrollView style={styles.modalBody}>
                <View style={styles.cardDetailHeader}>
                  <Ionicons name="gift" size={36} color={COLORS.accent} />
                  <Text style={styles.cardDetailCode}>{selectedCard.code}</Text>
                  <Text style={styles.cardDetailBalance}>
                    ${selectedCard.balance.toFixed(2)}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: (STATUS_CONFIG[selectedCard.status]?.color || COLORS.textSecondary) + '22' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        { color: STATUS_CONFIG[selectedCard.status]?.color || COLORS.textSecondary },
                      ]}
                    >
                      {selectedCard.status}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardDetailGrid}>
                  {[
                    { label: 'Original Amount', value: `$${selectedCard.initial_amount.toFixed(2)}` },
                    { label: 'Issued', value: new Date(selectedCard.issued_at).toLocaleDateString() },
                    { label: 'Recipient', value: selectedCard.recipient_name || 'N/A' },
                    { label: 'Email', value: selectedCard.recipient_email || 'N/A' },
                  ].map((row, i) => (
                    <View key={i} style={styles.cardDetailRow}>
                      <Text style={styles.cardDetailLabel}>{row.label}</Text>
                      <Text style={styles.cardDetailValue}>{row.value}</Text>
                    </View>
                  ))}
                </View>

                {selectedCard.message && (
                  <View style={styles.cardMessage}>
                    <Text style={styles.cardMessageLabel}>Gift Message</Text>
                    <Text style={styles.cardMessageText}>{selectedCard.message}</Text>
                  </View>
                )}

                <Text style={styles.txnTitle}>Transaction History</Text>
                {cardTransactions.length === 0 ? (
                  <Text style={styles.noTxnText}>No transactions</Text>
                ) : (
                  cardTransactions.map((txn) => (
                    <View key={txn.id} style={styles.txnRow}>
                      <View style={styles.txnInfo}>
                        <Text style={styles.txnType}>{txn.type}</Text>
                        <Text style={styles.txnDate}>
                          {new Date(txn.created_at).toLocaleString()}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.txnAmount,
                          {
                            color: txn.type === 'redeem' ? COLORS.error : COLORS.success,
                          },
                        ]}
                      >
                        {txn.type === 'redeem' ? '-' : '+'}${txn.amount.toFixed(2)}
                      </Text>
                    </View>
                  ))
                )}
              </ScrollView>
              <View style={styles.modalFooter}>
                <Pressable
                  style={[styles.footerBtn, styles.saveBtn]}
                  onPress={() => setSelectedCard(null)}
                >
                  <Text style={styles.saveBtnText}>Close</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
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

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: COLORS.text },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.accent, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  statsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  statCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  statValue: { color: COLORS.text, fontSize: 20, fontWeight: '700' },
  statLabel: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },

  quickActions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12 },
  quickActionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, backgroundColor: COLORS.card, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  quickActionText: { color: COLORS.accent, fontSize: 14, fontWeight: '500' },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  giftCardItem: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  giftCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  giftCardIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.accent + '22', justifyContent: 'center', alignItems: 'center' },
  giftCardCode: { color: COLORS.text, fontSize: 15, fontWeight: '700', letterSpacing: 1 },
  giftCardRecipient: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 11, fontWeight: '600' },

  giftCardBalance: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: COLORS.background, borderRadius: 10, padding: 12, marginBottom: 8 },
  balanceLabel: { color: COLORS.textSecondary, fontSize: 11 },
  balanceValue: { color: COLORS.success, fontSize: 18, fontWeight: '700', marginTop: 2 },
  balanceOriginal: { color: COLORS.text, fontSize: 14, fontWeight: '600', marginTop: 2 },
  balanceDate: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },

  giftCardActions: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  gcActionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 8 },
  gcActionText: { fontSize: 12, fontWeight: '600' },

  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyText: { color: COLORS.textSecondary, fontSize: 14, marginTop: 12 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: COLORS.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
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

  currencyRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 14 },
  currencySymbol: { color: COLORS.textSecondary, fontSize: 22, fontWeight: '600', marginRight: 4 },
  currencyInput: { flex: 1, color: COLORS.text, fontSize: 24, fontWeight: '700', paddingVertical: 12 },

  quickAmountRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  quickAmountBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center' },
  quickAmountText: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },

  checkBtn: { backgroundColor: COLORS.accent, paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 12 },
  checkBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  checkResultBox: { backgroundColor: COLORS.background, borderRadius: 12, padding: 20, alignItems: 'center', marginTop: 16 },
  checkResultCode: { color: COLORS.textSecondary, fontSize: 14, letterSpacing: 2 },
  checkResultBalance: { color: COLORS.success, fontSize: 32, fontWeight: '700', marginTop: 8 },
  checkResultStatus: { color: COLORS.textSecondary, fontSize: 13, marginTop: 6 },

  // Card detail
  cardDetailHeader: { alignItems: 'center', marginBottom: 16 },
  cardDetailCode: { color: COLORS.text, fontSize: 18, fontWeight: '700', letterSpacing: 2, marginTop: 10 },
  cardDetailBalance: { color: COLORS.success, fontSize: 28, fontWeight: '700', marginTop: 4 },
  cardDetailGrid: { backgroundColor: COLORS.background, borderRadius: 12, padding: 12 },
  cardDetailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  cardDetailLabel: { color: COLORS.textSecondary, fontSize: 13 },
  cardDetailValue: { color: COLORS.text, fontSize: 13, fontWeight: '500' },
  cardMessage: { backgroundColor: COLORS.background, borderRadius: 10, padding: 12, marginTop: 12 },
  cardMessageLabel: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 4 },
  cardMessageText: { color: COLORS.text, fontSize: 14 },

  txnTitle: { color: COLORS.text, fontSize: 15, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  noTxnText: { color: COLORS.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 16 },
  txnRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  txnInfo: {},
  txnType: { color: COLORS.text, fontSize: 14, fontWeight: '500', textTransform: 'capitalize' },
  txnDate: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  txnAmount: { fontSize: 15, fontWeight: '700' },
});
