import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import axios from 'axios';
import { config } from '@/lib/config';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ─── Types ───────────────────────────────────────────────────────────────────

type PaymentMethod = 'card' | 'cash';

interface SplitData {
  id: number;
  order_id: number;
  order_number: string;
  participant_name: string;
  total_amount: number;
  your_share: number;
  status: 'pending' | 'paid';
  items: Array<{
    id: number;
    name: string;
    quantity: number;
    price: number;
  }>;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function PayMyShareScreen() {
  const { orderId, splitId } = useLocalSearchParams<{ orderId: string; splitId: string }>();
  const router = useRouter();
  const { token } = useCustomerAuth();
  const theme = useTheme();

  const [data, setData] = useState<SplitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [processing, setProcessing] = useState(false);
  const [paid, setPaid] = useState(false);

  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const sym = '$';

  const styles = createStyles(theme);

  // ─── Fetch Split Data ─────────────────────────────────────────────────

  const fetchSplit = useCallback(async () => {
    try {
      const res = await axios.get(
        `${config.apiUrl}/public/orders/${orderId}/splits/${splitId}`,
        { headers, timeout: config.requestTimeoutMs }
      );
      setData(res.data);
      if (res.data.status === 'paid') {
        setPaid(true);
      }
      setError(null);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Split not found');
    } finally {
      setLoading(false);
    }
  }, [orderId, splitId, token]);

  useEffect(() => {
    fetchSplit();
  }, [fetchSplit]);

  // ─── Pay ──────────────────────────────────────────────────────────────

  const handlePay = useCallback(async () => {
    if (!data) return;
    setProcessing(true);
    try {
      await axios.post(
        `${config.apiUrl}/public/orders/${orderId}/splits/${splitId}/pay`,
        { payment_method: paymentMethod },
        { headers, timeout: config.requestTimeoutMs }
      );
      setPaid(true);
    } catch (err: any) {
      Alert.alert('Payment Failed', err.response?.data?.error || 'Please try again.');
    } finally {
      setProcessing(false);
    }
  }, [data, orderId, splitId, paymentMethod, token]);

  // ─── Loading ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={styles.loadingText}>Loading payment details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.errorIcon}>{'\uD83D\uDE1F'}</Text>
          <Text style={styles.errorText}>{error || 'Not found'}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchSplit}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Paid Receipt ─────────────────────────────────────────────────────

  if (paid) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.receiptContainer}>
          {/* Receipt Card */}
          <View style={styles.receiptCard}>
            <View style={styles.receiptIconWrap}>
              <Text style={styles.receiptIcon}>{'\u2713'}</Text>
            </View>
            <Text style={styles.receiptTitle}>Payment Complete</Text>
            <Text style={styles.receiptSubtitle}>
              Thank you, {data.participant_name}!
            </Text>

            <View style={styles.receiptDivider} />

            <View style={styles.receiptSection}>
              <Text style={styles.receiptLabel}>Order</Text>
              <Text style={styles.receiptValue}>#{data.order_number}</Text>
            </View>

            <View style={styles.receiptSection}>
              <Text style={styles.receiptLabel}>Amount Paid</Text>
              <Text style={styles.receiptAmount}>{sym}{data.your_share.toFixed(2)}</Text>
            </View>

            <View style={styles.receiptDivider} />

            <Text style={styles.receiptItemsTitle}>Your Items</Text>
            {data.items.map((item, i) => (
              <View key={i} style={styles.receiptItem}>
                <Text style={styles.receiptItemQty}>{item.quantity}x</Text>
                <Text style={styles.receiptItemName}>{item.name}</Text>
                <Text style={styles.receiptItemPrice}>
                  {sym}{(item.price * item.quantity).toFixed(2)}
                </Text>
              </View>
            ))}
          </View>

          <Pressable
            style={styles.doneBtn}
            onPress={() => router.push('/(customer)/menu')}
          >
            <Text style={styles.doneBtnText}>Done</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Payment Form ─────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backArrow}>{'\u2190'}</Text>
          </Pressable>
          <Text style={styles.title}>Pay My Share</Text>
          <View style={{ width: 28 }} />
        </View>

        {/* Split Info */}
        <View style={styles.splitInfoCard}>
          <Text style={styles.splitName}>{data.participant_name}</Text>
          <Text style={styles.splitOrderNum}>Order #{data.order_number}</Text>

          <View style={styles.amountSection}>
            <View style={styles.amountRow}>
              <Text style={styles.amountLabel}>Order Total</Text>
              <Text style={styles.amountValue}>{sym}{data.total_amount.toFixed(2)}</Text>
            </View>
            <View style={[styles.amountRow, styles.yourShareRow]}>
              <Text style={styles.yourShareLabel}>Your Share</Text>
              <Text style={styles.yourShareValue}>{sym}{data.your_share.toFixed(2)}</Text>
            </View>
          </View>
        </View>

        {/* Your Items */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Items Assigned to You</Text>
          <View style={styles.itemsCard}>
            {data.items.map((item, i) => (
              <View key={i} style={styles.itemRow}>
                <View style={styles.itemQty}>
                  <Text style={styles.itemQtyText}>{item.quantity}</Text>
                </View>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemPrice}>
                  {sym}{(item.price * item.quantity).toFixed(2)}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Payment Method */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Method</Text>
          <View style={styles.paymentOptions}>
            <Pressable
              style={[styles.paymentOption, paymentMethod === 'card' && styles.paymentOptionActive]}
              onPress={() => setPaymentMethod('card')}
            >
              <Text style={styles.paymentIcon}>{'\uD83D\uDCB3'}</Text>
              <Text style={[styles.paymentLabel, paymentMethod === 'card' && styles.paymentLabelActive]}>
                Card
              </Text>
            </Pressable>
            <Pressable
              style={[styles.paymentOption, paymentMethod === 'cash' && styles.paymentOptionActive]}
              onPress={() => setPaymentMethod('cash')}
            >
              <Text style={styles.paymentIcon}>{'\uD83D\uDCB5'}</Text>
              <Text style={[styles.paymentLabel, paymentMethod === 'cash' && styles.paymentLabelActive]}>
                Cash
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Pay Button */}
        <Pressable
          style={[styles.payBtn, processing && { opacity: 0.6 }]}
          onPress={handlePay}
          disabled={processing}
        >
          {processing ? (
            <View style={styles.processingRow}>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.payBtnText}>Processing...</Text>
            </View>
          ) : (
            <Text style={styles.payBtnText}>
              Pay {sym}{data.your_share.toFixed(2)}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { color: theme.textMuted, fontSize: 15, marginTop: 12 },
  errorIcon: { fontSize: 48, marginBottom: 12 },
  errorText: { color: theme.textSecondary, fontSize: 16, marginBottom: 16 },
  retryBtn: { backgroundColor: theme.accent, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  retryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  // Header
  headerRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20,
  },
  backArrow: { color: theme.accent, fontSize: 28, fontWeight: '700' },
  title: { color: theme.text, fontSize: 20, fontWeight: '800' },

  // Split Info
  splitInfoCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 16, padding: 20,
    alignItems: 'center', marginBottom: 20, borderWidth: 1, borderColor: theme.border,
  },
  splitName: { color: theme.text, fontSize: 22, fontWeight: '800' },
  splitOrderNum: { color: theme.textMuted, fontSize: 14, marginTop: 4 },
  amountSection: { width: '100%', marginTop: 16 },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  amountLabel: { color: theme.textSecondary, fontSize: 14 },
  amountValue: { color: theme.text, fontSize: 14, fontWeight: '600' },
  yourShareRow: {
    borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10, marginTop: 6,
  },
  yourShareLabel: { color: theme.text, fontSize: 18, fontWeight: '800' },
  yourShareValue: { color: theme.accent, fontSize: 22, fontWeight: '800' },

  // Section
  section: { marginBottom: 20 },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '700', marginBottom: 12 },

  // Items
  itemsCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: theme.border,
  },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  itemQty: {
    width: 28, height: 28, borderRadius: 8, backgroundColor: theme.surface,
    justifyContent: 'center', alignItems: 'center', marginRight: 10,
  },
  itemQtyText: { color: theme.text, fontSize: 13, fontWeight: '800' },
  itemName: { flex: 1, color: theme.textSecondary, fontSize: 14 },
  itemPrice: { color: theme.text, fontSize: 14, fontWeight: '600' },

  // Payment
  paymentOptions: { flexDirection: 'row', gap: 10 },
  paymentOption: {
    flex: 1, paddingVertical: 16, backgroundColor: theme.surface,
    borderRadius: 12, alignItems: 'center', borderWidth: 1.5, borderColor: theme.border,
  },
  paymentOptionActive: { borderColor: theme.accent, backgroundColor: theme.accentBg },
  paymentIcon: { fontSize: 28, marginBottom: 6 },
  paymentLabel: { color: theme.textMuted, fontSize: 13, fontWeight: '600' },
  paymentLabelActive: { color: theme.accent },

  // Pay Button
  payBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 18,
    alignItems: 'center', marginTop: 8,
    shadowColor: theme.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  payBtnText: { color: '#fff', fontSize: 17, fontWeight: '800' },
  processingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  // Receipt
  receiptContainer: { flex: 1, justifyContent: 'center', padding: 24 },
  receiptCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 20, padding: 28,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border,
  },
  receiptIconWrap: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: theme.success,
    justifyContent: 'center', alignItems: 'center', marginBottom: 16,
  },
  receiptIcon: { color: '#fff', fontSize: 32, fontWeight: '800' },
  receiptTitle: { color: theme.text, fontSize: 24, fontWeight: '800' },
  receiptSubtitle: { color: theme.textSecondary, fontSize: 15, marginTop: 4 },
  receiptDivider: {
    width: '100%', height: 1, backgroundColor: theme.border, marginVertical: 16,
  },
  receiptSection: {
    width: '100%', flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 4,
  },
  receiptLabel: { color: theme.textMuted, fontSize: 14 },
  receiptValue: { color: theme.text, fontSize: 14, fontWeight: '600' },
  receiptAmount: { color: theme.accent, fontSize: 20, fontWeight: '800' },
  receiptItemsTitle: {
    color: theme.text, fontSize: 14, fontWeight: '700', alignSelf: 'flex-start', marginBottom: 8,
  },
  receiptItem: {
    width: '100%', flexDirection: 'row', alignItems: 'center', paddingVertical: 4,
  },
  receiptItemQty: { color: theme.textMuted, fontSize: 13, fontWeight: '700', width: 28 },
  receiptItemName: { flex: 1, color: theme.textSecondary, fontSize: 13 },
  receiptItemPrice: { color: theme.text, fontSize: 13, fontWeight: '600' },

  doneBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 16,
    alignItems: 'center', marginTop: 20,
  },
  doneBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
