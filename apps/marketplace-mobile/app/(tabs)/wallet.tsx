import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Alert,
  Modal,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as api from '@/lib/api';

function formatCurrency(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function txnColor(type: string): string {
  switch (type) {
    case 'topup':
      return '#27ae60';
    case 'payment':
      return '#e74c3c';
    case 'refund':
      return '#3498db';
    default:
      return '#888';
  }
}

function txnSign(type: string): string {
  switch (type) {
    case 'topup':
      return '+';
    case 'refund':
      return '+';
    case 'payment':
      return '-';
    default:
      return '';
  }
}

export default function WalletScreen() {
  const [balance, setBalance] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [topUpModalVisible, setTopUpModalVisible] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('');
  const [topUpLoading, setTopUpLoading] = useState(false);

  const fetchWallet = useCallback(async () => {
    try {
      const [balRes, txnRes] = await Promise.all([
        api.getWalletBalance(),
        api.getWalletTransactions(),
      ]);
      setBalance(balRes.balance_cents ?? 0);
      setTransactions(txnRes.transactions || []);
    } catch {
      // silently fail
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchWallet().finally(() => setLoading(false));
    }, [fetchWallet])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchWallet();
    setRefreshing(false);
  }, [fetchWallet]);

  const handleTopUp = async () => {
    const dollars = parseFloat(topUpAmount);
    if (isNaN(dollars) || dollars < 5) {
      Alert.alert('Error', 'Minimum top-up is $5.00');
      return;
    }
    if (dollars > 500) {
      Alert.alert('Error', 'Maximum top-up is $500.00');
      return;
    }

    setTopUpLoading(true);
    try {
      const result = await api.topUpWallet(Math.round(dollars * 100));
      Alert.alert(
        'Top-up Initiated',
        `A payment of $${dollars.toFixed(2)} has been initiated. In a production app, you would complete this via the Stripe payment sheet.`,
        [{ text: 'OK', onPress: () => {
          setTopUpModalVisible(false);
          setTopUpAmount('');
          fetchWallet();
        }}]
      );
    } catch (err: any) {
      Alert.alert('Top-up Failed', err.response?.data?.error || err.message || 'Please try again.');
    } finally {
      setTopUpLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Balance Card */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Your Balance</Text>
        <Text style={styles.balanceAmount}>{formatCurrency(balance ?? 0)}</Text>
        <Pressable style={styles.topUpButton} onPress={() => setTopUpModalVisible(true)}>
          <Text style={styles.topUpButtonText}>Top Up</Text>
        </Pressable>
      </View>

      {/* Quick Top-up Amounts */}
      <View style={styles.quickTopUp}>
        {[10, 20, 50, 100].map((amount) => (
          <Pressable
            key={amount}
            style={styles.quickAmount}
            onPress={() => {
              setTopUpAmount(String(amount));
              setTopUpModalVisible(true);
            }}
          >
            <Text style={styles.quickAmountText}>${amount}</Text>
          </Pressable>
        ))}
      </View>

      {/* Transaction History */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Transaction History</Text>
      </View>

      <FlatList
        data={transactions}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />}
        renderItem={({ item }) => (
          <View style={styles.txnRow}>
            <View style={styles.txnInfo}>
              <Text style={styles.txnType}>
                {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
              </Text>
              {item.reference && <Text style={styles.txnRef}>{item.reference}</Text>}
              {item.note && <Text style={styles.txnNote}>{item.note}</Text>}
              <Text style={styles.txnDate}>{formatDate(item.created_at)}</Text>
            </View>
            <Text style={[styles.txnAmount, { color: txnColor(item.type) }]}>
              {txnSign(item.type)}{formatCurrency(item.amount_cents)}
            </Text>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No transactions yet</Text>
            <Text style={styles.emptySubtext}>Top up your wallet to get started.</Text>
          </View>
        }
      />

      {/* Top-up Modal */}
      <Modal visible={topUpModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Top Up Wallet</Text>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Amount (AUD)</Text>
              <View style={styles.inputRow}>
                <Text style={styles.currencySign}>$</Text>
                <TextInput
                  style={styles.amountInput}
                  placeholder="0.00"
                  placeholderTextColor="#bbb"
                  value={topUpAmount}
                  onChangeText={setTopUpAmount}
                  keyboardType="decimal-pad"
                  autoFocus
                />
              </View>
              <Text style={styles.inputHint}>Min $5.00, max $500.00</Text>
            </View>
            <Pressable
              style={[styles.confirmButton, topUpLoading && styles.buttonDisabled]}
              onPress={handleTopUp}
              disabled={topUpLoading}
            >
              {topUpLoading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.confirmButtonText}>
                  Top Up {topUpAmount ? `$${parseFloat(topUpAmount || '0').toFixed(2)}` : ''}
                </Text>
              )}
            </Pressable>
            <Pressable style={styles.cancelModal} onPress={() => setTopUpModalVisible(false)}>
              <Text style={styles.cancelModalText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8fa',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f8fa',
  },
  balanceCard: {
    margin: 16,
    padding: 24,
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    alignItems: 'center',
  },
  balanceLabel: {
    fontSize: 14,
    color: '#aaa',
    marginBottom: 4,
  },
  balanceAmount: {
    fontSize: 40,
    fontWeight: '800',
    color: '#fff',
  },
  topUpButton: {
    marginTop: 16,
    backgroundColor: '#FF6B35',
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
  },
  topUpButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  quickTopUp: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 16,
  },
  quickAmount: {
    flex: 1,
    backgroundColor: '#fff',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#eee',
  },
  quickAmountText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FF6B35',
  },
  sectionHeader: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  txnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 10,
    marginBottom: 8,
  },
  txnInfo: {
    flex: 1,
  },
  txnType: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  txnRef: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  txnNote: {
    fontSize: 12,
    color: '#888',
    marginTop: 1,
  },
  txnDate: {
    fontSize: 11,
    color: '#bbb',
    marginTop: 4,
  },
  txnAmount: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyState: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#888',
  },
  emptySubtext: {
    fontSize: 13,
    color: '#aaa',
    marginTop: 4,
  },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 40,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 20,
    textAlign: 'center',
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#444',
    marginBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#eee',
    paddingHorizontal: 16,
  },
  currencySign: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1a1a2e',
    marginRight: 4,
  },
  amountInput: {
    flex: 1,
    fontSize: 24,
    fontWeight: '700',
    color: '#1a1a2e',
    paddingVertical: 14,
  },
  inputHint: {
    fontSize: 12,
    color: '#aaa',
    marginTop: 6,
  },
  confirmButton: {
    backgroundColor: '#FF6B35',
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  cancelModal: {
    marginTop: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelModalText: {
    color: '#888',
    fontSize: 15,
    fontWeight: '600',
  },
});
