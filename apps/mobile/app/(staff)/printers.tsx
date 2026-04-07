import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Printer {
  id: number;
  name: string;
  type: 'receipt' | 'kitchen' | 'label';
  connection_type: 'bluetooth' | 'network' | 'usb';
  address?: string;
  port?: number;
  is_default: boolean;
  is_connected: boolean;
  status: 'online' | 'offline' | 'error';
  station_id?: number;
  station_name?: string;
  categories?: string[];
  last_seen?: string;
}

interface DiscoveredDevice {
  id: string;
  name: string;
  address: string;
  type: string;
  rssi?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const PRINTER_TYPES = [
  { value: 'receipt', label: 'Receipt' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'label', label: 'Label' },
];

const CONNECTION_TYPES = [
  { value: 'bluetooth', label: 'Bluetooth' },
  { value: 'network', label: 'Network' },
  { value: 'usb', label: 'USB' },
];

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function PrinterSetupScreen() {
  const api = useApi();
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Discovery
  const [scanning, setScanning] = useState(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<DiscoveredDevice[]>([]);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editingPrinter, setEditingPrinter] = useState<Printer | null>(null);
  const [form, setForm] = useState({
    name: '', type: 'receipt' as Printer['type'],
    connection_type: 'network' as Printer['connection_type'],
    address: '', port: '9100', is_default: false,
    categories: '' ,
  });
  const [saving, setSaving] = useState(false);

  // Test print
  const [testingId, setTestingId] = useState<number | null>(null);

  // --------------------------------------------------
  // Fetch
  // --------------------------------------------------
  const fetchPrinters = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/printers');
      setPrinters(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load printers');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchPrinters(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchPrinters();
    setRefreshing(false);
  }, [fetchPrinters]);

  // --------------------------------------------------
  // Bluetooth scan (placeholder)
  // --------------------------------------------------
  const scanBluetooth = async () => {
    setScanning(true);
    setDiscoveredDevices([]);
    // Placeholder: In production, use expo-bluetooth or react-native-ble-plx
    setTimeout(() => {
      setDiscoveredDevices([
        { id: 'bt-1', name: 'EPSON TM-T88VI', address: 'AA:BB:CC:DD:EE:FF', type: 'bluetooth' },
        { id: 'bt-2', name: 'Star TSP143', address: '11:22:33:44:55:66', type: 'bluetooth' },
      ]);
      setScanning(false);
    }, 2000);
  };

  // --------------------------------------------------
  // Form
  // --------------------------------------------------
  const openForm = (printer?: Printer) => {
    if (printer) {
      setEditingPrinter(printer);
      setForm({
        name: printer.name,
        type: printer.type,
        connection_type: printer.connection_type,
        address: printer.address || '',
        port: String(printer.port || '9100'),
        is_default: printer.is_default,
        categories: printer.categories?.join(', ') || '',
      });
    } else {
      setEditingPrinter(null);
      setForm({
        name: '', type: 'receipt', connection_type: 'network',
        address: '', port: '9100', is_default: false, categories: '',
      });
    }
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { Alert.alert('Error', 'Printer name is required'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        port: parseInt(form.port) || 9100,
        categories: form.categories ? form.categories.split(',').map((c) => c.trim()).filter(Boolean) : [],
      };
      if (editingPrinter) {
        await api.put(`/printers/${editingPrinter.id}`, payload);
      } else {
        await api.post('/printers', payload);
      }
      setShowForm(false);
      fetchPrinters();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save printer');
    } finally {
      setSaving(false);
    }
  };

  const deletePrinter = (id: number) => {
    Alert.alert('Delete Printer', 'Remove this printer?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/printers/${id}`);
            fetchPrinters();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Test print
  // --------------------------------------------------
  const testPrint = async (printerId: number) => {
    setTestingId(printerId);
    try {
      await api.post(`/printers/${printerId}/test`);
      Alert.alert('Success', 'Test print sent');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Test print failed');
    } finally {
      setTestingId(null);
    }
  };

  // --------------------------------------------------
  // Set default
  // --------------------------------------------------
  const setDefault = async (printerId: number) => {
    try {
      await api.put(`/printers/${printerId}`, { is_default: true });
      fetchPrinters();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to set default');
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const renderPrinter = ({ item }: { item: Printer }) => {
    const statusColor = item.status === 'online' ? COLORS.success
      : item.status === 'error' ? COLORS.error : COLORS.textSecondary;

    return (
      <View style={styles.printerCard}>
        <View style={styles.printerHeader}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.printerName}>{item.name}</Text>
              {item.is_default && (
                <View style={styles.defaultBadge}>
                  <Text style={styles.defaultText}>Default</Text>
                </View>
              )}
            </View>
            <Text style={styles.printerSub}>
              {item.type} | {item.connection_type} | {item.status}
            </Text>
            {item.address && (
              <Text style={styles.printerAddress}>{item.address}{item.port ? `:${item.port}` : ''}</Text>
            )}
            {item.station_name && (
              <Text style={styles.printerStation}>Station: {item.station_name}</Text>
            )}
            {item.categories && item.categories.length > 0 && (
              <View style={styles.categoriesRow}>
                {item.categories.map((cat) => (
                  <View key={cat} style={styles.categoryChip}>
                    <Text style={styles.categoryText}>{cat}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>

        <View style={styles.printerActions}>
          <Pressable
            style={[styles.printerBtn, { backgroundColor: COLORS.accent + '22' }]}
            onPress={() => testPrint(item.id)}
            disabled={testingId === item.id}
          >
            <Text style={[styles.printerBtnText, { color: COLORS.accent }]}>
              {testingId === item.id ? 'Printing...' : 'Test'}
            </Text>
          </Pressable>
          {!item.is_default && (
            <Pressable
              style={[styles.printerBtn, { backgroundColor: COLORS.success + '22' }]}
              onPress={() => setDefault(item.id)}
            >
              <Text style={[styles.printerBtnText, { color: COLORS.success }]}>Set Default</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.printerBtn, { backgroundColor: COLORS.warning + '22' }]}
            onPress={() => openForm(item)}
          >
            <Text style={[styles.printerBtnText, { color: COLORS.warning }]}>Edit</Text>
          </Pressable>
          <Pressable
            style={[styles.printerBtn, { backgroundColor: COLORS.error + '22' }]}
            onPress={() => deletePrinter(item.id)}
          >
            <Text style={[styles.printerBtnText, { color: COLORS.error }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header Actions */}
      <View style={styles.headerBar}>
        <Pressable style={[styles.headerBtn, { backgroundColor: COLORS.accent }]} onPress={() => openForm()}>
          <Text style={styles.headerBtnText}>+ Add Printer</Text>
        </Pressable>
        <Pressable
          style={[styles.headerBtn, { backgroundColor: COLORS.border }]}
          onPress={scanBluetooth}
          disabled={scanning}
        >
          <Text style={styles.headerBtnText}>
            {scanning ? 'Scanning...' : 'Scan Bluetooth'}
          </Text>
        </Pressable>
      </View>

      {/* Discovered Devices */}
      {discoveredDevices.length > 0 && (
        <View style={styles.discoveredSection}>
          <Text style={styles.sectionTitle}>Discovered Devices</Text>
          {discoveredDevices.map((device) => (
            <Pressable
              key={device.id}
              style={styles.discoveredCard}
              onPress={() => {
                setForm((prev) => ({
                  ...prev, name: device.name, address: device.address,
                  connection_type: 'bluetooth',
                }));
                setDiscoveredDevices([]);
                setShowForm(true);
              }}
            >
              <Text style={styles.discoveredName}>{device.name}</Text>
              <Text style={styles.discoveredAddr}>{device.address}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Printers List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchPrinters}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={printers}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderPrinter}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>Pt</Text>
              <Text style={styles.emptyTitle}>No Printers</Text>
              <Text style={styles.emptySubtitle}>Add a printer or scan for Bluetooth devices</Text>
            </View>
          }
        />
      )}

      {/* Receipt Template Preview */}
      {printers.length > 0 && (
        <View style={styles.receiptPreview}>
          <Text style={styles.receiptPreviewTitle}>Receipt Preview</Text>
          <View style={styles.receiptBox}>
            <Text style={styles.receiptLine}>--- RECEIPT ---</Text>
            <Text style={styles.receiptLine}>Restaurant Name</Text>
            <Text style={styles.receiptLine}>Date: {new Date().toLocaleDateString()}</Text>
            <Text style={styles.receiptLine}>Order: #001</Text>
            <Text style={styles.receiptLine}>-----------------</Text>
            <Text style={styles.receiptLine}>Item x1    $10.00</Text>
            <Text style={styles.receiptLine}>-----------------</Text>
            <Text style={styles.receiptLine}>Total:     $10.00</Text>
            <Text style={styles.receiptLine}>Thank you!</Text>
          </View>
        </View>
      )}

      {/* ============ ADD/EDIT FORM MODAL ============ */}
      <Modal visible={showForm} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowForm(false)}>
                <Text style={styles.modalClose}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>
                {editingPrinter ? 'Edit Printer' : 'Add Printer'}
              </Text>
              <Pressable onPress={handleSave} disabled={saving}>
                <Text style={[styles.modalClose, { color: COLORS.accent }]}>
                  {saving ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.formLabel}>Printer Name *</Text>
              <TextInput
                style={styles.formInput}
                value={form.name}
                onChangeText={(v) => setForm((p) => ({ ...p, name: v }))}
                placeholder="e.g. Kitchen Printer 1"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.formLabel}>Type</Text>
              <View style={styles.chipRow}>
                {PRINTER_TYPES.map((t) => (
                  <Pressable
                    key={t.value}
                    style={[styles.chip, form.type === t.value && styles.chipActive]}
                    onPress={() => setForm((p) => ({ ...p, type: t.value as Printer['type'] }))}
                  >
                    <Text style={[styles.chipText, form.type === t.value && styles.chipTextActive]}>
                      {t.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.formLabel}>Connection</Text>
              <View style={styles.chipRow}>
                {CONNECTION_TYPES.map((c) => (
                  <Pressable
                    key={c.value}
                    style={[styles.chip, form.connection_type === c.value && styles.chipActive]}
                    onPress={() => setForm((p) => ({ ...p, connection_type: c.value as Printer['connection_type'] }))}
                  >
                    <Text style={[styles.chipText, form.connection_type === c.value && styles.chipTextActive]}>
                      {c.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {form.connection_type === 'network' && (
                <>
                  <Text style={styles.formLabel}>IP Address</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.address}
                    onChangeText={(v) => setForm((p) => ({ ...p, address: v }))}
                    placeholder="192.168.1.100"
                    placeholderTextColor={COLORS.textSecondary}
                    keyboardType="numeric"
                  />
                  <Text style={styles.formLabel}>Port</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.port}
                    onChangeText={(v) => setForm((p) => ({ ...p, port: v }))}
                    placeholder="9100"
                    placeholderTextColor={COLORS.textSecondary}
                    keyboardType="number-pad"
                  />
                </>
              )}

              {form.connection_type === 'bluetooth' && (
                <>
                  <Text style={styles.formLabel}>Bluetooth Address</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.address}
                    onChangeText={(v) => setForm((p) => ({ ...p, address: v }))}
                    placeholder="AA:BB:CC:DD:EE:FF"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </>
              )}

              <Text style={styles.formLabel}>Categories (comma-separated)</Text>
              <TextInput
                style={styles.formInput}
                value={form.categories}
                onChangeText={(v) => setForm((p) => ({ ...p, categories: v }))}
                placeholder="e.g. Mains, Desserts, Drinks"
                placeholderTextColor={COLORS.textSecondary}
              />
              <Text style={styles.formHint}>
                Assign menu categories that print to this printer
              </Text>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  headerBar: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  headerBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
  },
  headerBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  discoveredSection: { paddingHorizontal: 12, marginBottom: 8 },
  sectionTitle: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8,
  },
  discoveredCard: {
    backgroundColor: COLORS.card, borderRadius: 10, padding: 12, marginBottom: 6,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderWidth: 1, borderColor: COLORS.accent + '44',
  },
  discoveredName: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  discoveredAddr: { color: COLORS.textSecondary, fontSize: 12 },
  listContent: { padding: 12, paddingBottom: 40 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { color: COLORS.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  printerCard: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: COLORS.border,
  },
  printerHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: 10, marginTop: 5 },
  printerName: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  printerSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  printerAddress: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  printerStation: { color: COLORS.accent, fontSize: 12, marginTop: 4 },
  defaultBadge: {
    backgroundColor: COLORS.success + '22', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
  },
  defaultText: { color: COLORS.success, fontSize: 10, fontWeight: '700' },
  categoriesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  categoryChip: {
    backgroundColor: COLORS.accent + '22', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
  },
  categoryText: { color: COLORS.accent, fontSize: 11, fontWeight: '600' },
  printerActions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  printerBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  printerBtnText: { fontSize: 12, fontWeight: '700' },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: COLORS.accent,
    backgroundColor: COLORS.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4, textAlign: 'center' },
  receiptPreview: { paddingHorizontal: 12, marginBottom: 16 },
  receiptPreviewTitle: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginBottom: 8,
  },
  receiptBox: {
    backgroundColor: '#fff', borderRadius: 8, padding: 16, alignItems: 'center',
  },
  receiptLine: { color: '#000', fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', lineHeight: 18 },
  // Modal
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  modalClose: { color: COLORS.error, fontSize: 15, fontWeight: '600' },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  formContent: { padding: 16, paddingBottom: 40 },
  formLabel: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginTop: 16, marginBottom: 6,
  },
  formInput: {
    backgroundColor: COLORS.card, color: COLORS.text, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
    borderWidth: 1, borderColor: COLORS.border,
  },
  formHint: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
});
