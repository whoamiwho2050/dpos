import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/contexts/AuthContext';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Terminal {
  id: string;
  code: string;
  name: string;
  device_type?: string;
  is_leader: boolean;
  status: 'online' | 'offline';
  last_seen?: string;
  sync_status?: string;
  tenant_id: number;
  created_at?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function TerminalManagementScreen() {
  const api = useApi();
  const { user } = useAuth();
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Register form
  const [showRegister, setShowRegister] = useState(false);
  const [registerName, setRegisterName] = useState('');
  const [registering, setRegistering] = useState(false);

  // Rename
  const [renamingTerminal, setRenamingTerminal] = useState<Terminal | null>(null);
  const [newName, setNewName] = useState('');
  const [showRename, setShowRename] = useState(false);

  // This device terminal code (from storage/context)
  const [thisDeviceCode, setThisDeviceCode] = useState<string>('');

  // --------------------------------------------------
  // Fetch
  // --------------------------------------------------
  const fetchTerminals = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/terminals');
      setTerminals(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load terminals');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchTerminals();
    // Try to detect this device's terminal code
    api.get('/terminals/this').then((res) => {
      setThisDeviceCode(res.data?.code || '');
    }).catch(() => {});
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchTerminals();
    setRefreshing(false);
  }, [fetchTerminals]);

  // --------------------------------------------------
  // Register
  // --------------------------------------------------
  const handleRegister = async () => {
    if (!registerName.trim()) {
      Alert.alert('Error', 'Terminal name is required');
      return;
    }
    setRegistering(true);
    try {
      await api.post('/terminals', { name: registerName.trim() });
      setShowRegister(false);
      setRegisterName('');
      fetchTerminals();
      Alert.alert('Success', 'Terminal registered');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to register terminal');
    } finally {
      setRegistering(false);
    }
  };

  // --------------------------------------------------
  // Rename
  // --------------------------------------------------
  const openRename = (terminal: Terminal) => {
    setRenamingTerminal(terminal);
    setNewName(terminal.name);
    setShowRename(true);
  };

  const handleRename = async () => {
    if (!renamingTerminal || !newName.trim()) return;
    try {
      await api.put(`/terminals/${renamingTerminal.id}`, { name: newName.trim() });
      setShowRename(false);
      fetchTerminals();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to rename');
    }
  };

  // --------------------------------------------------
  // Deactivate
  // --------------------------------------------------
  const deactivateTerminal = (terminal: Terminal) => {
    Alert.alert(
      'Deactivate Terminal',
      `Are you sure you want to deactivate "${terminal.name}"? This device will no longer be able to connect.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate', style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/terminals/${terminal.id}`);
              fetchTerminals();
              Alert.alert('Success', 'Terminal deactivated');
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to deactivate');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const renderTerminal = ({ item }: { item: Terminal }) => {
    const isThisDevice = item.code === thisDeviceCode;
    const statusColor = item.status === 'online' ? COLORS.success : COLORS.textSecondary;

    return (
      <View style={[styles.terminalCard, isThisDevice && styles.thisDeviceCard]}>
        <View style={styles.terminalHeader}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.terminalName}>{item.name}</Text>
              {isThisDevice && (
                <View style={styles.thisDeviceBadge}>
                  <Text style={styles.thisDeviceText}>This Device</Text>
                </View>
              )}
              {item.is_leader && (
                <View style={styles.leaderBadge}>
                  <Text style={styles.leaderText}>Leader</Text>
                </View>
              )}
            </View>
            <Text style={styles.terminalCode}>Code: {item.code}</Text>
            {item.device_type && (
              <Text style={styles.terminalSub}>Device: {item.device_type}</Text>
            )}
            <Text style={styles.terminalSub}>
              Status: {item.status}
              {item.last_seen ? ` | Last seen: ${new Date(item.last_seen).toLocaleString()}` : ''}
            </Text>
            {item.sync_status && (
              <Text style={[styles.terminalSub, {
                color: item.sync_status === 'synced' ? COLORS.success : COLORS.warning,
              }]}>
                Sync: {item.sync_status}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.terminalActions}>
          <Pressable
            style={[styles.terminalBtn, { backgroundColor: COLORS.accent + '22' }]}
            onPress={() => openRename(item)}
          >
            <Text style={[styles.terminalBtnText, { color: COLORS.accent }]}>Rename</Text>
          </Pressable>
          <Pressable
            style={[styles.terminalBtn, { backgroundColor: COLORS.error + '22' }]}
            onPress={() => deactivateTerminal(item)}
          >
            <Text style={[styles.terminalBtnText, { color: COLORS.error }]}>Deactivate</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  // Leader election status
  const leader = terminals.find((t) => t.is_leader);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.headerBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Terminals ({terminals.length})</Text>
          {leader && (
            <Text style={styles.leaderInfo}>
              Leader: {leader.name} ({leader.code})
            </Text>
          )}
        </View>
        <Pressable
          style={[styles.headerBtn, { backgroundColor: COLORS.accent }]}
          onPress={() => setShowRegister(true)}
        >
          <Text style={styles.headerBtnText}>+ Register</Text>
        </Pressable>
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchTerminals}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={terminals}
          keyExtractor={(item) => item.id}
          renderItem={renderTerminal}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>Te</Text>
              <Text style={styles.emptyTitle}>No Terminals</Text>
              <Text style={styles.emptySubtitle}>Register this device as a terminal</Text>
            </View>
          }
        />
      )}

      {/* ============ REGISTER MODAL ============ */}
      <Modal visible={showRegister} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Register Terminal</Text>
            <Text style={styles.modalDesc}>
              Give this device a name to register it as a POS terminal.
            </Text>
            <TextInput
              style={styles.modalInput}
              value={registerName}
              onChangeText={setRegisterName}
              placeholder="e.g. Bar Counter, Table Side 1"
              placeholderTextColor={COLORS.textSecondary}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.border }]}
                onPress={() => setShowRegister(false)}
              >
                <Text style={styles.modalBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.accent }]}
                onPress={handleRegister}
                disabled={registering}
              >
                <Text style={styles.modalBtnText}>
                  {registering ? 'Registering...' : 'Register'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ============ RENAME MODAL ============ */}
      <Modal visible={showRename} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Rename Terminal</Text>
            <TextInput
              style={styles.modalInput}
              value={newName}
              onChangeText={setNewName}
              placeholder="New name"
              placeholderTextColor={COLORS.textSecondary}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.border }]}
                onPress={() => setShowRename(false)}
              >
                <Text style={styles.modalBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.accent }]}
                onPress={handleRename}
              >
                <Text style={styles.modalBtnText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  headerBar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16,
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  headerTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  leaderInfo: { color: COLORS.success, fontSize: 12, marginTop: 2 },
  headerBtn: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10,
  },
  headerBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  listContent: { padding: 12, paddingBottom: 40 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { color: COLORS.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  terminalCard: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: COLORS.border,
  },
  thisDeviceCard: { borderColor: COLORS.accent, borderWidth: 2 },
  terminalHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: 10, marginTop: 5 },
  terminalName: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  terminalCode: {
    color: COLORS.accent, fontSize: 12, marginTop: 4,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  terminalSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  thisDeviceBadge: {
    backgroundColor: COLORS.accent + '33', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
  },
  thisDeviceText: { color: COLORS.accent, fontSize: 10, fontWeight: '700' },
  leaderBadge: {
    backgroundColor: COLORS.warning + '22', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
  },
  leaderText: { color: COLORS.warning, fontSize: 10, fontWeight: '700' },
  terminalActions: { flexDirection: 'row', gap: 8 },
  terminalBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  terminalBtnText: { fontSize: 12, fontWeight: '700' },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: COLORS.accent,
    backgroundColor: COLORS.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4 },
  // Modals
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalBox: {
    backgroundColor: COLORS.card, borderRadius: 16, padding: 20,
    borderWidth: 1, borderColor: COLORS.border,
  },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700', marginBottom: 8 },
  modalDesc: { color: COLORS.textSecondary, fontSize: 13, marginBottom: 16 },
  modalInput: {
    backgroundColor: COLORS.background, color: COLORS.text, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 14,
    borderWidth: 1, borderColor: COLORS.border, marginBottom: 16,
  },
  modalActions: { flexDirection: 'row', gap: 10 },
  modalBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center',
  },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
