import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  FlatList,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import axios from 'axios';
import { io, type Socket } from 'socket.io-client';
import { config } from '@/lib/config';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { useCart } from '@/contexts/CustomerCartContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Participant {
  id: number;
  name: string;
  is_host: boolean;
  is_ready: boolean;
  items: Array<{
    id: number;
    name: string;
    quantity: number;
    price: number;
  }>;
  subtotal: number;
}

interface GroupOrderData {
  id: number;
  code: string;
  restaurant_name: string;
  host_name: string;
  status: 'open' | 'locked' | 'ordered';
  participants: Participant[];
  combined_total: number;
  created_at: string;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function GroupOrderScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { isAuthenticated, customer, token } = useCustomerAuth();
  const { items: cartItems, subtotal } = useCart();
  const socketRef = useRef<Socket | null>(null);
  const theme = useTheme();

  const [data, setData] = useState<GroupOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const isHost = data?.participants.some(p => p.is_host && p.name === customer?.name) || false;
  const myParticipant = data?.participants.find(p => p.name === customer?.name);
  const allReady = data?.participants.every(p => p.is_ready) || false;

  const styles = createStyles(theme);

  // ─── Fetch Group Order ────────────────────────────────────────────────

  const fetchGroup = useCallback(async () => {
    try {
      const res = await axios.get(
        `${config.apiUrl}/public/group-orders/${code}`,
        { headers, timeout: config.requestTimeoutMs }
      );
      setData(res.data);
      setError(null);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Group order not found');
    } finally {
      setLoading(false);
    }
  }, [code, token]);

  useEffect(() => {
    fetchGroup();

    const socket = io(config.socketUrl, { transports: ['websocket'] });
    socketRef.current = socket;
    socket.emit('join:group-order', code);
    socket.on(`group-order:${code}:updated`, fetchGroup);

    return () => {
      socket.emit('leave:group-order', code);
      socket.disconnect();
    };
  }, [code, fetchGroup]);

  // ─── Join Group ───────────────────────────────────────────────────────

  const handleJoin = useCallback(async () => {
    if (!isAuthenticated) {
      router.push('/(customer)/login');
      return;
    }
    setJoining(true);
    try {
      await axios.post(
        `${config.apiUrl}/public/group-orders/${code}/join`,
        { name: customer?.name },
        { headers, timeout: config.requestTimeoutMs }
      );
      fetchGroup();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to join group');
    } finally {
      setJoining(false);
    }
  }, [code, isAuthenticated, customer, token, fetchGroup, router]);

  // ─── Add Items / Toggle Ready ─────────────────────────────────────────

  const handleAddItems = useCallback(() => {
    router.push('/(customer)/menu');
  }, [router]);

  const handleToggleReady = useCallback(async () => {
    try {
      await axios.put(
        `${config.apiUrl}/public/group-orders/${code}/ready`,
        { is_ready: !isReady },
        { headers, timeout: config.requestTimeoutMs }
      );
      setIsReady(!isReady);
      fetchGroup();
    } catch {
      Alert.alert('Error', 'Failed to update status');
    }
  }, [code, isReady, token, fetchGroup]);

  // ─── Host: Start Order ────────────────────────────────────────────────

  const handleStartOrder = useCallback(async () => {
    setSubmitting(true);
    try {
      await axios.post(
        `${config.apiUrl}/public/group-orders/${code}/place`,
        {},
        { headers, timeout: config.requestTimeoutMs }
      );
      fetchGroup();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to place group order');
    } finally {
      setSubmitting(false);
    }
  }, [code, token, fetchGroup]);

  // ─── Host: Close Group ────────────────────────────────────────────────

  const handleCloseGroup = useCallback(() => {
    Alert.alert('Close Group', 'No more participants will be able to join.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Close',
        onPress: async () => {
          try {
            await axios.put(
              `${config.apiUrl}/public/group-orders/${code}/lock`,
              {},
              { headers, timeout: config.requestTimeoutMs }
            );
            fetchGroup();
          } catch {
            Alert.alert('Error', 'Failed to close group');
          }
        },
      },
    ]);
  }, [code, token, fetchGroup]);

  // ─── Loading / Error ──────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={styles.loadingText}>Loading group order...</Text>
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
          <Pressable style={styles.retryBtn} onPress={fetchGroup}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────

  const sym = '$';
  const hasJoined = !!myParticipant;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backArrow}>{'\u2190'}</Text>
          </Pressable>
          <Text style={styles.title}>Group Order</Text>
          <View style={{ width: 28 }} />
        </View>

        {/* Group Info Card */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>{data.restaurant_name || 'Restaurant'}</Text>
          <Text style={styles.infoHost}>
            Hosted by {data.host_name}
          </Text>
          <View style={styles.infoStats}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{data.participants.length}</Text>
              <Text style={styles.statLabel}>Participants</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statValue}>{sym}{data.combined_total.toFixed(2)}</Text>
              <Text style={styles.statLabel}>Combined Total</Text>
            </View>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: data.status === 'open' ? theme.success + '20' : data.status === 'locked' ? theme.warning + '20' : theme.accent + '20' }]}>
            <Text style={[styles.statusText, { color: data.status === 'open' ? theme.success : data.status === 'locked' ? theme.warning : theme.accent }]}>
              {data.status.toUpperCase()}
            </Text>
          </View>
        </View>

        {/* Join Button (if not joined) */}
        {!hasJoined && data.status === 'open' && (
          <Pressable
            style={[styles.joinBtn, joining && { opacity: 0.6 }]}
            onPress={handleJoin}
            disabled={joining}
          >
            {joining ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.joinBtnText}>Join Group Order</Text>
            )}
          </Pressable>
        )}

        {/* Participants */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Participants</Text>
          {data.participants.map(participant => (
            <View key={participant.id} style={styles.participantCard}>
              <View style={styles.participantHeader}>
                <View style={styles.participantInfo}>
                  <View style={styles.participantAvatar}>
                    <Text style={styles.participantAvatarText}>
                      {participant.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View>
                    <View style={styles.participantNameRow}>
                      <Text style={styles.participantName}>{participant.name}</Text>
                      {participant.is_host && (
                        <View style={styles.hostBadge}>
                          <Text style={styles.hostBadgeText}>Host</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.participantSubtotal}>
                      {sym}{participant.subtotal.toFixed(2)}
                    </Text>
                  </View>
                </View>
                <View style={[styles.readyIndicator, participant.is_ready && styles.readyIndicatorActive]}>
                  <Text style={styles.readyText}>
                    {participant.is_ready ? '\u2713' : '\u23F3'}
                  </Text>
                </View>
              </View>

              {/* Participant's items */}
              {participant.items.length > 0 && (
                <View style={styles.participantItems}>
                  {participant.items.map((item, idx) => (
                    <View key={idx} style={styles.participantItem}>
                      <Text style={styles.participantItemQty}>{item.quantity}x</Text>
                      <Text style={styles.participantItemName}>{item.name}</Text>
                      <Text style={styles.participantItemPrice}>
                        {sym}{(item.price * item.quantity).toFixed(2)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          ))}
        </View>

        {/* Actions for joined participant */}
        {hasJoined && data.status === 'open' && (
          <View style={styles.actionSection}>
            <Pressable style={styles.addItemsBtn} onPress={handleAddItems}>
              <Text style={styles.addItemsBtnText}>{'\u2795'} Add Items</Text>
            </Pressable>

            <Pressable
              style={[styles.readyBtn, isReady && styles.readyBtnActive]}
              onPress={handleToggleReady}
            >
              <Text style={[styles.readyBtnText, isReady && styles.readyBtnTextActive]}>
                {isReady ? '\u2713 I\'m Ready' : 'Mark as Ready'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Split Bill Preview */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Split Bill Preview</Text>
          <View style={styles.splitCard}>
            {data.participants.map(p => (
              <View key={p.id} style={styles.splitRow}>
                <Text style={styles.splitName}>{p.name}</Text>
                <Text style={styles.splitAmount}>
                  {sym}{p.subtotal.toFixed(2)}
                </Text>
              </View>
            ))}
            <View style={[styles.splitRow, styles.splitTotal]}>
              <Text style={styles.splitTotalLabel}>Combined Total</Text>
              <Text style={styles.splitTotalValue}>
                {sym}{data.combined_total.toFixed(2)}
              </Text>
            </View>
          </View>
        </View>

        {/* Host Controls */}
        {isHost && data.status === 'open' && (
          <View style={styles.hostControls}>
            <Pressable
              style={[styles.startOrderBtn, (!allReady || submitting) && { opacity: 0.5 }]}
              onPress={handleStartOrder}
              disabled={!allReady || submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.startOrderBtnText}>
                  {allReady ? 'Start Order' : 'Waiting for everyone...'}
                </Text>
              )}
            </Pressable>

            <Pressable style={styles.closeGroupBtn} onPress={handleCloseGroup}>
              <Text style={styles.closeGroupBtnText}>Close Group</Text>
            </Pressable>
          </View>
        )}

        {/* Ordered State */}
        {data.status === 'ordered' && (
          <View style={styles.orderedCard}>
            <Text style={styles.orderedIcon}>{'\u2713'}</Text>
            <Text style={styles.orderedText}>Order has been placed!</Text>
          </View>
        )}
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
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16,
  },
  backArrow: { color: theme.accent, fontSize: 28, fontWeight: '700' },
  title: { color: theme.text, fontSize: 20, fontWeight: '800' },

  // Info Card
  infoCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 16, padding: 20, alignItems: 'center',
    marginBottom: 16, borderWidth: 1, borderColor: theme.border,
  },
  infoTitle: { color: theme.text, fontSize: 22, fontWeight: '800' },
  infoHost: { color: theme.textSecondary, fontSize: 14, marginTop: 4 },
  infoStats: {
    flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 20,
  },
  stat: { alignItems: 'center' },
  statValue: { color: theme.accent, fontSize: 20, fontWeight: '800' },
  statLabel: { color: theme.textMuted, fontSize: 12, marginTop: 2 },
  statDivider: { width: 1, height: 30, backgroundColor: theme.border },
  statusBadge: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 10, marginTop: 12 },
  statusText: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },

  // Join
  joinBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 16,
    alignItems: 'center', marginBottom: 20,
  },
  joinBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // Section
  section: { marginBottom: 20 },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '700', marginBottom: 12 },

  // Participant
  participantCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 12, padding: 14,
    marginBottom: 8, borderWidth: 1, borderColor: theme.border,
  },
  participantHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  participantInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  participantAvatar: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accent,
    justifyContent: 'center', alignItems: 'center',
  },
  participantAvatarText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  participantNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  participantName: { color: theme.text, fontSize: 15, fontWeight: '700' },
  hostBadge: { backgroundColor: theme.warning + '30', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  hostBadgeText: { color: theme.warning, fontSize: 10, fontWeight: '800' },
  participantSubtotal: { color: theme.textMuted, fontSize: 13, marginTop: 2 },
  readyIndicator: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: theme.surface,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.border,
  },
  readyIndicatorActive: { backgroundColor: theme.success, borderColor: theme.success },
  readyText: { fontSize: 16 },

  participantItems: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border },
  participantItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  participantItemQty: { color: theme.textMuted, fontSize: 13, fontWeight: '700', width: 28 },
  participantItemName: { flex: 1, color: theme.textSecondary, fontSize: 13 },
  participantItemPrice: { color: theme.text, fontSize: 13, fontWeight: '600' },

  // Actions
  actionSection: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  addItemsBtn: {
    flex: 1, backgroundColor: theme.surface, borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border,
  },
  addItemsBtnText: { color: theme.accent, fontSize: 14, fontWeight: '700' },
  readyBtn: {
    flex: 1, backgroundColor: theme.surface, borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', borderWidth: 1.5, borderColor: theme.border,
  },
  readyBtnActive: { backgroundColor: theme.success + '20', borderColor: theme.success },
  readyBtnText: { color: theme.textMuted, fontSize: 14, fontWeight: '700' },
  readyBtnTextActive: { color: theme.success },

  // Split
  splitCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: theme.border,
  },
  splitRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6,
  },
  splitName: { color: theme.textSecondary, fontSize: 14 },
  splitAmount: { color: theme.text, fontSize: 14, fontWeight: '600' },
  splitTotal: { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10, marginTop: 4 },
  splitTotalLabel: { color: theme.text, fontSize: 16, fontWeight: '800' },
  splitTotalValue: { color: theme.accent, fontSize: 18, fontWeight: '800' },

  // Host Controls
  hostControls: { gap: 10, marginBottom: 20 },
  startOrderBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 16, alignItems: 'center',
  },
  startOrderBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  closeGroupBtn: {
    backgroundColor: 'transparent', borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', borderWidth: 1, borderColor: theme.error,
  },
  closeGroupBtnText: { color: theme.error, fontSize: 14, fontWeight: '600' },

  // Ordered
  orderedCard: {
    backgroundColor: theme.success + '15', borderRadius: 14, padding: 24,
    alignItems: 'center', borderWidth: 1, borderColor: theme.success + '40',
  },
  orderedIcon: { color: theme.success, fontSize: 36, fontWeight: '800' },
  orderedText: { color: theme.success, fontSize: 18, fontWeight: '700', marginTop: 8 },
});
