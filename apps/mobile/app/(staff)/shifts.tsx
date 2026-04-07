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
interface CashMovement {
  id: number;
  type: string;
  amount: number;
  reason?: string;
  created_at: string;
}

interface Shift {
  id: number;
  user_name?: string;
  opened_at: string;
  closed_at?: string;
  opening_float: number;
  closing_cash?: number;
  expected_cash?: number;
  cash_difference?: number;
  status: string;
  notes?: string;
  movements?: CashMovement[];
}

interface ShiftReport {
  summary?: {
    total_sales: number;
    total_orders: number;
    expected_cash: number;
    cash_difference: number;
    payments_by_method?: Record<string, number>;
  };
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

const MOVEMENT_TYPES = [
  { value: 'cash_in', label: 'Cash In' },
  { value: 'cash_out', label: 'Cash Out' },
  { value: 'tip_out', label: 'Tip Out' },
  { value: 'petty_cash', label: 'Petty Cash' },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function ShiftsScreen() {
  const api = useApi();

  const [currentShift, setCurrentShift] = useState<Shift | null>(null);
  const [shiftHistory, setShiftHistory] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showCashModal, setShowCashModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);

  // Form values
  const [openingFloat, setOpeningFloat] = useState('');
  const [closingCash, setClosingCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [cashType, setCashType] = useState('cash_in');
  const [cashAmount, setCashAmount] = useState('');
  const [cashReason, setCashReason] = useState('');
  const [reportData, setReportData] = useState<ShiftReport | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [currentRes, historyRes] = await Promise.all([
        api.get('/shifts/current').catch(() => ({ data: null })),
        api.get('/shifts?limit=50'),
      ]);
      setCurrentShift(currentRes.data);
      setShiftHistory(Array.isArray(historyRes.data) ? historyRes.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load shift data');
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
  // Open shift
  // --------------------------------------------------
  const handleOpenShift = async () => {
    const amount = parseFloat(openingFloat);
    if (isNaN(amount) || amount < 0) {
      Alert.alert('Validation', 'Enter a valid opening float amount');
      return;
    }
    setActionLoading(true);
    try {
      await api.post('/shifts/open', { opening_float: amount });
      setShowOpenModal(false);
      setOpeningFloat('');
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to open shift');
    } finally {
      setActionLoading(false);
    }
  };

  // --------------------------------------------------
  // Close shift
  // --------------------------------------------------
  const handleCloseShift = async () => {
    const amount = parseFloat(closingCash);
    if (isNaN(amount) || amount < 0) {
      Alert.alert('Validation', 'Enter a valid closing cash amount');
      return;
    }
    setActionLoading(true);
    try {
      await api.post('/shifts/close', { closing_cash: amount, notes: closeNotes });
      setShowCloseModal(false);
      setClosingCash('');
      setCloseNotes('');
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to close shift');
    } finally {
      setActionLoading(false);
    }
  };

  // --------------------------------------------------
  // Cash movement
  // --------------------------------------------------
  const handleCashMovement = async () => {
    const amount = parseFloat(cashAmount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Validation', 'Enter a valid amount');
      return;
    }
    setActionLoading(true);
    try {
      await api.post('/shifts/cash-movement', {
        type: cashType,
        amount,
        reason: cashReason,
      });
      setShowCashModal(false);
      setCashAmount('');
      setCashReason('');
      setCashType('cash_in');
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to record movement');
    } finally {
      setActionLoading(false);
    }
  };

  // --------------------------------------------------
  // Shift report
  // --------------------------------------------------
  const viewReport = async (shiftId: number, type: string) => {
    try {
      const res = await api.get(`/shifts/${shiftId}/report?type=${type}`);
      setReportData(res.data);
      setShowReportModal(true);
    } catch (err: any) {
      Alert.alert('Error', 'Failed to generate report');
    }
  };

  // --------------------------------------------------
  // Duration helper
  // --------------------------------------------------
  const getDuration = (start: string, end?: string) => {
    const startMs = new Date(start).getTime();
    const endMs = end ? new Date(end).getTime() : Date.now();
    const mins = Math.floor((endMs - startMs) / 60000);
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return hours > 0 ? `${hours}h ${rem}m` : `${mins}m`;
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading shifts...</Text>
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
        <Text style={styles.screenTitle}>Shift Management</Text>

        {/* Current Shift */}
        {currentShift ? (
          <View style={styles.currentShiftCard}>
            <View style={styles.currentShiftHeader}>
              <View style={styles.activeRow}>
                <View style={styles.activeDot} />
                <Text style={styles.activeText}>Shift Active</Text>
              </View>
              <Text style={styles.durationText}>
                {getDuration(currentShift.opened_at)}
              </Text>
            </View>

            <View style={styles.currentShiftGrid}>
              <View style={styles.currentShiftStat}>
                <Text style={styles.statLabel}>Opened At</Text>
                <Text style={styles.statValue}>
                  {new Date(currentShift.opened_at).toLocaleTimeString()}
                </Text>
              </View>
              <View style={styles.currentShiftStat}>
                <Text style={styles.statLabel}>Opening Float</Text>
                <Text style={styles.statValue}>
                  ${(currentShift.opening_float || 0).toFixed(2)}
                </Text>
              </View>
              <View style={styles.currentShiftStat}>
                <Text style={styles.statLabel}>Expected Cash</Text>
                <Text style={styles.statValue}>
                  ${(currentShift.expected_cash || 0).toFixed(2)}
                </Text>
              </View>
              <View style={styles.currentShiftStat}>
                <Text style={styles.statLabel}>Movements</Text>
                <Text style={styles.statValue}>
                  {currentShift.movements?.length || 0}
                </Text>
              </View>
            </View>

            {/* Cash Movements */}
            {currentShift.movements && currentShift.movements.length > 0 && (
              <View style={styles.movementsSection}>
                <Text style={styles.movementsTitle}>Recent Cash Movements</Text>
                {currentShift.movements.slice(0, 5).map((m) => (
                  <View key={m.id} style={styles.movementRow}>
                    <View style={styles.movementLeft}>
                      <Ionicons
                        name={m.type === 'cash_in' ? 'arrow-down' : 'arrow-up'}
                        size={16}
                        color={m.type === 'cash_in' ? COLORS.success : COLORS.error}
                      />
                      <View>
                        <Text style={styles.movementType}>
                          {m.type.replace('_', ' ')}
                        </Text>
                        {m.reason && (
                          <Text style={styles.movementReason}>{m.reason}</Text>
                        )}
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.movementAmount,
                        { color: m.type === 'cash_in' ? COLORS.success : COLORS.error },
                      ]}
                    >
                      {m.type === 'cash_in' ? '+' : '-'}${m.amount.toFixed(2)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Actions */}
            <View style={styles.currentShiftActions}>
              <Pressable
                style={[styles.shiftActionBtn, { backgroundColor: COLORS.accent + '22' }]}
                onPress={() => setShowCashModal(true)}
              >
                <Ionicons name="cash" size={18} color={COLORS.accent} />
                <Text style={[styles.shiftActionText, { color: COLORS.accent }]}>
                  Cash Movement
                </Text>
              </Pressable>
              <Pressable
                style={[styles.shiftActionBtn, { backgroundColor: COLORS.textSecondary + '22' }]}
                onPress={() => viewReport(currentShift.id, 'x')}
              >
                <Ionicons name="document-text" size={18} color={COLORS.textSecondary} />
                <Text style={[styles.shiftActionText, { color: COLORS.textSecondary }]}>
                  X Report
                </Text>
              </Pressable>
              <Pressable
                style={[styles.shiftActionBtn, { backgroundColor: COLORS.warning + '22' }]}
                onPress={() => setShowCloseModal(true)}
              >
                <Ionicons name="lock-closed" size={18} color={COLORS.warning} />
                <Text style={[styles.shiftActionText, { color: COLORS.warning }]}>
                  Close Shift
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.noShiftCard}>
            <Ionicons name="time-outline" size={48} color={COLORS.textSecondary} />
            <Text style={styles.noShiftText}>No active shift</Text>
            <Text style={styles.noShiftSubtext}>Open a shift to start tracking cash</Text>
            <Pressable
              style={styles.openShiftBtn}
              onPress={() => setShowOpenModal(true)}
            >
              <Ionicons name="play" size={18} color="#fff" />
              <Text style={styles.openShiftBtnText}>Open Shift</Text>
            </Pressable>
          </View>
        )}

        {/* Shift History */}
        <View style={styles.historySection}>
          <Text style={styles.sectionTitle}>Past Shifts</Text>
          {shiftHistory.length === 0 ? (
            <View style={styles.emptyHistory}>
              <Text style={styles.emptyHistoryText}>No past shifts</Text>
            </View>
          ) : (
            shiftHistory.map((shift) => (
              <View key={shift.id} style={styles.historyCard}>
                <View style={styles.historyHeader}>
                  <View>
                    <Text style={styles.historyDate}>
                      {new Date(shift.opened_at).toLocaleDateString()}
                    </Text>
                    <Text style={styles.historyUser}>
                      {shift.user_name || 'N/A'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.historyStatus,
                      {
                        backgroundColor:
                          shift.status === 'open' ? COLORS.success + '22' : COLORS.textSecondary + '22',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: shift.status === 'open' ? COLORS.success : COLORS.textSecondary,
                        fontSize: 11,
                        fontWeight: '600',
                      }}
                    >
                      {shift.status}
                    </Text>
                  </View>
                </View>

                <View style={styles.historyNumbers}>
                  <View style={styles.historyNumItem}>
                    <Text style={styles.historyNumLabel}>Opening</Text>
                    <Text style={styles.historyNumValue}>
                      ${(shift.opening_float || 0).toFixed(2)}
                    </Text>
                  </View>
                  <View style={styles.historyNumItem}>
                    <Text style={styles.historyNumLabel}>Expected</Text>
                    <Text style={styles.historyNumValue}>
                      ${(shift.expected_cash || 0).toFixed(2)}
                    </Text>
                  </View>
                  <View style={styles.historyNumItem}>
                    <Text style={styles.historyNumLabel}>Closing</Text>
                    <Text style={styles.historyNumValue}>
                      {shift.closing_cash != null
                        ? `$${shift.closing_cash.toFixed(2)}`
                        : '-'}
                    </Text>
                  </View>
                  <View style={styles.historyNumItem}>
                    <Text style={styles.historyNumLabel}>Variance</Text>
                    <Text
                      style={[
                        styles.historyNumValue,
                        shift.cash_difference != null && {
                          color:
                            Math.abs(shift.cash_difference) < 0.01
                              ? COLORS.success
                              : COLORS.error,
                        },
                      ]}
                    >
                      {shift.cash_difference != null
                        ? `$${shift.cash_difference.toFixed(2)}`
                        : '-'}
                    </Text>
                  </View>
                </View>

                {shift.status === 'closed' && (
                  <Pressable
                    style={styles.viewReportBtn}
                    onPress={() => viewReport(shift.id, 'z')}
                  >
                    <Ionicons name="document-text" size={14} color={COLORS.accent} />
                    <Text style={styles.viewReportText}>View Z Report</Text>
                  </Pressable>
                )}
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Open Shift Modal */}
      <Modal visible={showOpenModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: 320 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Open Shift</Text>
              <Pressable onPress={() => setShowOpenModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Opening Float Amount</Text>
              <View style={styles.currencyInputRow}>
                <Text style={styles.currencySymbol}>$</Text>
                <TextInput
                  style={styles.currencyInput}
                  value={openingFloat}
                  onChangeText={setOpeningFloat}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textSecondary}
                  autoFocus
                />
              </View>
            </View>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowOpenModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleOpenShift}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Open Shift</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Close Shift Modal */}
      <Modal visible={showCloseModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Close Shift</Text>
              <Pressable onPress={() => setShowCloseModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              {currentShift && (
                <View style={styles.expectedCashBox}>
                  <Text style={styles.expectedLabel}>Expected Cash</Text>
                  <Text style={styles.expectedValue}>
                    ${(currentShift.expected_cash || 0).toFixed(2)}
                  </Text>
                </View>
              )}

              <Text style={styles.fieldLabel}>Closing Cash Count</Text>
              <View style={styles.currencyInputRow}>
                <Text style={styles.currencySymbol}>$</Text>
                <TextInput
                  style={styles.currencyInput}
                  value={closingCash}
                  onChangeText={setClosingCash}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textSecondary}
                  autoFocus
                />
              </View>

              {closingCash && currentShift && (
                <View style={styles.varianceBox}>
                  <Text style={styles.varianceLabel}>Variance</Text>
                  <Text
                    style={[
                      styles.varianceValue,
                      {
                        color:
                          Math.abs(parseFloat(closingCash) - (currentShift.expected_cash || 0)) < 0.01
                            ? COLORS.success
                            : COLORS.error,
                      },
                    ]}
                  >
                    ${(parseFloat(closingCash) - (currentShift.expected_cash || 0)).toFixed(2)}
                  </Text>
                </View>
              )}

              <Text style={styles.fieldLabel}>Notes (optional)</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={closeNotes}
                onChangeText={setCloseNotes}
                placeholder="Shift notes..."
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowCloseModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, { backgroundColor: COLORS.warning }]}
                onPress={handleCloseShift}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Close Shift</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Cash Movement Modal */}
      <Modal visible={showCashModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Record Cash Movement</Text>
              <Pressable onPress={() => setShowCashModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Type</Text>
              <View style={styles.typeRow}>
                {MOVEMENT_TYPES.map((t) => (
                  <Pressable
                    key={t.value}
                    style={[
                      styles.typeChip,
                      cashType === t.value && styles.typeChipActive,
                    ]}
                    onPress={() => setCashType(t.value)}
                  >
                    <Text
                      style={[
                        styles.typeChipText,
                        cashType === t.value && styles.typeChipTextActive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Amount</Text>
              <View style={styles.currencyInputRow}>
                <Text style={styles.currencySymbol}>$</Text>
                <TextInput
                  style={styles.currencyInput}
                  value={cashAmount}
                  onChangeText={setCashAmount}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textSecondary}
                />
              </View>

              <Text style={styles.fieldLabel}>Reason (optional)</Text>
              <TextInput
                style={styles.input}
                value={cashReason}
                onChangeText={setCashReason}
                placeholder="Reason for this movement"
                placeholderTextColor={COLORS.textSecondary}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowCashModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleCashMovement}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Record</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Report Modal */}
      <Modal visible={showReportModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Shift Report</Text>
              <Pressable onPress={() => setShowReportModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              {reportData?.summary && (
                <>
                  <View style={styles.reportGrid}>
                    <View style={styles.reportStat}>
                      <Text style={styles.reportStatLabel}>Total Sales</Text>
                      <Text style={styles.reportStatValue}>
                        ${(reportData.summary.total_sales || 0).toFixed(2)}
                      </Text>
                    </View>
                    <View style={styles.reportStat}>
                      <Text style={styles.reportStatLabel}>Total Orders</Text>
                      <Text style={styles.reportStatValue}>
                        {reportData.summary.total_orders || 0}
                      </Text>
                    </View>
                    <View style={styles.reportStat}>
                      <Text style={styles.reportStatLabel}>Expected Cash</Text>
                      <Text style={styles.reportStatValue}>
                        ${(reportData.summary.expected_cash || 0).toFixed(2)}
                      </Text>
                    </View>
                    <View style={styles.reportStat}>
                      <Text style={styles.reportStatLabel}>Variance</Text>
                      <Text
                        style={[
                          styles.reportStatValue,
                          {
                            color:
                              Math.abs(reportData.summary.cash_difference || 0) < 0.01
                                ? COLORS.success
                                : COLORS.error,
                          },
                        ]}
                      >
                        ${(reportData.summary.cash_difference || 0).toFixed(2)}
                      </Text>
                    </View>
                  </View>

                  {reportData.summary.payments_by_method && (
                    <View style={styles.paymentMethodsSection}>
                      <Text style={styles.paymentMethodsTitle}>Payments by Method</Text>
                      {Object.entries(reportData.summary.payments_by_method).map(
                        ([method, amount]) => (
                          <View key={method} style={styles.paymentMethodRow}>
                            <Text style={styles.paymentMethodName}>
                              {method.replace('_', ' ')}
                            </Text>
                            <Text style={styles.paymentMethodAmount}>
                              ${parseFloat(String(amount)).toFixed(2)}
                            </Text>
                          </View>
                        )
                      )}
                    </View>
                  )}
                </>
              )}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={() => setShowReportModal(false)}
              >
                <Text style={styles.saveBtnText}>Close</Text>
              </Pressable>
            </View>
          </View>
        </View>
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

  screenTitle: { fontSize: 22, fontWeight: '700', color: COLORS.text, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 },

  // Current shift
  currentShiftCard: { backgroundColor: COLORS.card, marginHorizontal: 16, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.success + '44' },
  currentShiftHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  activeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  activeDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.success },
  activeText: { color: COLORS.success, fontSize: 15, fontWeight: '700' },
  durationText: { color: COLORS.textSecondary, fontSize: 13 },
  currentShiftGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  currentShiftStat: { width: '47%', backgroundColor: COLORS.background, borderRadius: 10, padding: 10 },
  statLabel: { color: COLORS.textSecondary, fontSize: 11, marginBottom: 4 },
  statValue: { color: COLORS.text, fontSize: 16, fontWeight: '700' },

  movementsSection: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginBottom: 12 },
  movementsTitle: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 8 },
  movementRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  movementLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  movementType: { color: COLORS.text, fontSize: 13, fontWeight: '500', textTransform: 'capitalize' },
  movementReason: { color: COLORS.textSecondary, fontSize: 11 },
  movementAmount: { fontSize: 14, fontWeight: '700' },

  currentShiftActions: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 },
  shiftActionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10, borderRadius: 8 },
  shiftActionText: { fontSize: 12, fontWeight: '600' },

  // No shift
  noShiftCard: { backgroundColor: COLORS.card, marginHorizontal: 16, borderRadius: 14, padding: 30, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  noShiftText: { color: COLORS.text, fontSize: 18, fontWeight: '600', marginTop: 12 },
  noShiftSubtext: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4 },
  openShiftBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.accent, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10, marginTop: 16 },
  openShiftBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },

  // History
  historySection: { paddingHorizontal: 16, marginTop: 20 },
  sectionTitle: { color: COLORS.text, fontSize: 18, fontWeight: '600', marginBottom: 12 },
  emptyHistory: { alignItems: 'center', paddingVertical: 30 },
  emptyHistoryText: { color: COLORS.textSecondary, fontSize: 14 },
  historyCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  historyDate: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  historyUser: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  historyStatus: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  historyNumbers: { flexDirection: 'row', justifyContent: 'space-between' },
  historyNumItem: { alignItems: 'center' },
  historyNumLabel: { color: COLORS.textSecondary, fontSize: 11 },
  historyNumValue: { color: COLORS.text, fontSize: 13, fontWeight: '600', marginTop: 2 },
  viewReportBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border },
  viewReportText: { color: COLORS.accent, fontSize: 13, fontWeight: '500' },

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

  currencyInputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 14 },
  currencySymbol: { color: COLORS.textSecondary, fontSize: 20, fontWeight: '600', marginRight: 4 },
  currencyInput: { flex: 1, color: COLORS.text, fontSize: 22, fontWeight: '600', paddingVertical: 12 },

  expectedCashBox: { backgroundColor: COLORS.background, borderRadius: 10, padding: 14, marginBottom: 12, alignItems: 'center' },
  expectedLabel: { color: COLORS.textSecondary, fontSize: 12 },
  expectedValue: { color: COLORS.text, fontSize: 24, fontWeight: '700', marginTop: 4 },

  varianceBox: { backgroundColor: COLORS.background, borderRadius: 10, padding: 10, marginTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  varianceLabel: { color: COLORS.textSecondary, fontSize: 13 },
  varianceValue: { fontSize: 16, fontWeight: '700' },

  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  typeChipActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  typeChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  typeChipTextActive: { color: COLORS.accent },

  // Report
  reportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  reportStat: { width: '47%', backgroundColor: COLORS.background, borderRadius: 10, padding: 12 },
  reportStatLabel: { color: COLORS.textSecondary, fontSize: 11 },
  reportStatValue: { color: COLORS.text, fontSize: 18, fontWeight: '700', marginTop: 4 },
  paymentMethodsSection: { marginTop: 16 },
  paymentMethodsTitle: { color: COLORS.text, fontSize: 15, fontWeight: '600', marginBottom: 8 },
  paymentMethodRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.background, borderRadius: 8, padding: 10, marginBottom: 6 },
  paymentMethodName: { color: COLORS.text, fontSize: 14, textTransform: 'capitalize' },
  paymentMethodAmount: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },
});
