import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// Lazy-load expo-image-picker (may not be installed in all setups)
let ImagePicker: any = null;
try { ImagePicker = require('expo-image-picker'); } catch { /* optional dep */ }

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Invoice {
  id: number;
  invoice_number?: string;
  original_name?: string;
  filename?: string;
  supplier_name?: string;
  supplier_id?: number;
  total_amount?: number;
  subtotal?: number;
  tax_amount?: number;
  status: 'pending' | 'confirmed' | 'rejected';
  approval_status?: string;
  ocr_confidence?: number;
  processed_at?: string;
  created_at?: string;
  extracted_date?: string;
  items?: InvoiceItem[];
  notes?: string;
}

interface InvoiceItem {
  id?: number;
  raw_name: string;
  quantity: number;
  unit_price?: number;
  line_total?: number;
  matched_stock_id?: number;
  match_method?: string;
}

interface Supplier {
  id: number;
  name: string;
}

type StatusFilter = 'all' | 'pending' | 'confirmed' | 'rejected';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  pending: { bg: COLORS.warning + '22', fg: COLORS.warning },
  confirmed: { bg: COLORS.success + '22', fg: COLORS.success },
  rejected: { bg: COLORS.error + '22', fg: COLORS.error },
  paid: { bg: COLORS.accent + '22', fg: COLORS.accent },
  approved: { bg: COLORS.success + '22', fg: COLORS.success },
  pending_approval: { bg: COLORS.warning + '22', fg: COLORS.warning },
};

const fmt = (v: number | string | undefined | null): string =>
  '$' + parseFloat(String(v || 0)).toFixed(2);

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function InvoicesScreen() {
  const api = useApi();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Detail modal
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  // Upload / processing
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);

  // Manual entry
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualForm, setManualForm] = useState({
    supplier_name: '', date: '', total_amount: '', notes: '',
    items: [{ raw_name: '', quantity: '1', unit_price: '' }] as { raw_name: string; quantity: string; unit_price: string }[],
  });
  const [manualSaving, setManualSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchInvoices = useCallback(async () => {
    try {
      setError(null);
      const params: any = { limit: 100 };
      if (statusFilter !== 'all') params.status = statusFilter;
      const [invRes, supRes] = await Promise.all([
        api.get('/invoices', { params }),
        api.get('/suppliers').catch(() => ({ data: [] })),
      ]);
      setInvoices(invRes.data || []);
      setSuppliers(supRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter]);

  useEffect(() => { fetchInvoices(); }, [statusFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchInvoices();
    setRefreshing(false);
  }, [fetchInvoices]);

  // --------------------------------------------------
  // View detail
  // --------------------------------------------------
  const viewDetail = async (invoiceId: number) => {
    setDetailLoading(true);
    setShowDetail(true);
    try {
      const res = await api.get(`/invoices/${invoiceId}`);
      setSelectedInvoice(res.data);
    } catch {
      Alert.alert('Error', 'Failed to load invoice details');
      setShowDetail(false);
    } finally {
      setDetailLoading(false);
    }
  };

  // --------------------------------------------------
  // Upload
  // --------------------------------------------------
  const pickImage = async (useCamera: boolean) => {
    if (!ImagePicker) {
      Alert.alert('Not Available', 'Image picker is not installed. Use the web dashboard to upload invoices.');
      return;
    }
    try {
      let result;
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission needed', 'Camera access is required');
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions?.Images,
          quality: 0.8,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions?.Images,
          quality: 0.8,
        });
      }

      if (!result.canceled && result.assets?.[0]) {
        await uploadInvoice(result.assets[0].uri, result.assets[0].fileName || 'invoice.jpg');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to pick image');
    }
  };

  const uploadInvoice = async (uri: string, filename: string) => {
    setUploading(true);
    setProcessing(true);
    try {
      const formData = new FormData();
      formData.append('invoices', {
        uri,
        type: 'image/jpeg',
        name: filename,
      } as any);

      await api.post('/invoices/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      Alert.alert('Success', 'Invoice uploaded and processing');
      fetchInvoices();
    } catch (err: any) {
      Alert.alert('Upload Error', err.response?.data?.error || err.message || 'Upload failed');
    } finally {
      setUploading(false);
      setProcessing(false);
    }
  };

  // --------------------------------------------------
  // Actions
  // --------------------------------------------------
  const confirmInvoice = async (id: number) => {
    try {
      await api.post(`/invoices/${id}/confirm`);
      Alert.alert('Success', 'Invoice confirmed, inventory updated');
      fetchInvoices();
      setShowDetail(false);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to confirm');
    }
  };

  const approveInvoice = async (id: number) => {
    try {
      await api.post(`/invoices/${id}/approve`);
      Alert.alert('Success', 'Invoice approved');
      fetchInvoices();
      setShowDetail(false);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to approve');
    }
  };

  const rejectInvoice = async (id: number) => {
    Alert.alert('Reject Invoice', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject', style: 'destructive',
        onPress: async () => {
          try {
            await api.put(`/invoices/${id}/status`, { status: 'rejected' });
            Alert.alert('Rejected', 'Invoice has been rejected');
            fetchInvoices();
            setShowDetail(false);
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to reject');
          }
        },
      },
    ]);
  };

  const deleteInvoice = async (id: number) => {
    Alert.alert('Delete Invoice', 'This action cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/invoices/${id}`);
            fetchInvoices();
            setShowDetail(false);
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Manual entry
  // --------------------------------------------------
  const addManualItem = () => {
    setManualForm((prev) => ({
      ...prev,
      items: [...prev.items, { raw_name: '', quantity: '1', unit_price: '' }],
    }));
  };

  const updateManualItem = (index: number, field: string, value: string) => {
    setManualForm((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };
      return { ...prev, items };
    });
  };

  const removeManualItem = (index: number) => {
    setManualForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const saveManualInvoice = async () => {
    if (!manualForm.supplier_name.trim()) {
      Alert.alert('Error', 'Supplier name is required');
      return;
    }
    setManualSaving(true);
    try {
      const payload = {
        supplier_name: manualForm.supplier_name,
        extracted_date: manualForm.date || new Date().toISOString().split('T')[0],
        total_amount: parseFloat(manualForm.total_amount) || 0,
        notes: manualForm.notes,
        items: manualForm.items
          .filter((i) => i.raw_name.trim())
          .map((i) => ({
            raw_name: i.raw_name,
            quantity: parseFloat(i.quantity) || 1,
            unit_price: parseFloat(i.unit_price) || 0,
          })),
      };
      await api.post('/invoices/manual', payload);
      Alert.alert('Success', 'Invoice created');
      setShowManualForm(false);
      setManualForm({
        supplier_name: '', date: '', total_amount: '', notes: '',
        items: [{ raw_name: '', quantity: '1', unit_price: '' }],
      });
      fetchInvoices();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create invoice');
    } finally {
      setManualSaving(false);
    }
  };

  // --------------------------------------------------
  // Filtered data
  // --------------------------------------------------
  const filtered = useMemo(() => invoices, [invoices]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const renderInvoice = ({ item }: { item: Invoice }) => {
    const sc = STATUS_COLORS[item.status] || STATUS_COLORS.pending;
    return (
      <Pressable style={styles.invoiceCard} onPress={() => viewDetail(item.id)}>
        <View style={styles.invoiceHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.invoiceTitle}>
              {item.invoice_number || item.original_name || `Invoice #${item.id}`}
            </Text>
            <Text style={styles.invoiceSub}>
              {item.supplier_name || 'Unknown supplier'}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
            <Text style={[styles.statusText, { color: sc.fg }]}>{item.status}</Text>
          </View>
        </View>
        <View style={styles.invoiceFooter}>
          <Text style={styles.invoiceDate}>
            {item.processed_at ? new Date(item.processed_at).toLocaleDateString() : item.extracted_date || ''}
          </Text>
          {item.total_amount != null && (
            <Text style={styles.invoiceAmount}>{fmt(item.total_amount)}</Text>
          )}
        </View>
        {item.approval_status && item.approval_status !== 'not_required' && (
          <View style={[styles.approvalBadge, {
            backgroundColor: STATUS_COLORS[item.approval_status]?.bg || COLORS.border,
          }]}>
            <Text style={[styles.approvalText, {
              color: STATUS_COLORS[item.approval_status]?.fg || COLORS.textSecondary,
            }]}>
              {item.approval_status.replace('_', ' ')}
            </Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Status Filter Tabs */}
      <View style={styles.filterBar}>
        {(['all', 'pending', 'confirmed', 'rejected'] as StatusFilter[]).map((s) => (
          <Pressable
            key={s}
            style={[styles.filterTab, statusFilter === s && styles.filterTabActive]}
            onPress={() => setStatusFilter(s)}
          >
            <Text style={[styles.filterTabText, statusFilter === s && styles.filterTabTextActive]}>
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Action Buttons */}
      <View style={styles.actionBar}>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: COLORS.accent }]}
          onPress={() => pickImage(true)}
          disabled={uploading}
        >
          <Text style={styles.actionBtnText}>
            {uploading ? 'Uploading...' : 'Camera'}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: COLORS.accent + 'cc' }]}
          onPress={() => pickImage(false)}
          disabled={uploading}
        >
          <Text style={styles.actionBtnText}>Gallery</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: COLORS.border }]}
          onPress={() => setShowManualForm(true)}
        >
          <Text style={styles.actionBtnText}>Manual</Text>
        </Pressable>
      </View>

      {processing && (
        <View style={styles.processingBanner}>
          <ActivityIndicator size="small" color={COLORS.accent} />
          <Text style={styles.processingText}>Processing invoice (OCR)...</Text>
        </View>
      )}

      {/* Invoice List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchInvoices}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderInvoice}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>Iv</Text>
              <Text style={styles.emptyTitle}>No Invoices</Text>
              <Text style={styles.emptySubtitle}>Upload or create an invoice to get started</Text>
            </View>
          }
        />
      )}

      {/* ============ DETAIL MODAL ============ */}
      <Modal visible={showDetail} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setShowDetail(false)}>
              <Text style={styles.modalClose}>Close</Text>
            </Pressable>
            <Text style={styles.modalTitle}>Invoice Detail</Text>
            <View style={{ width: 50 }} />
          </View>

          {detailLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={COLORS.accent} />
            </View>
          ) : selectedInvoice ? (
            <ScrollView contentContainerStyle={styles.detailContent}>
              {/* Summary */}
              <View style={styles.card}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Invoice #</Text>
                  <Text style={styles.detailValue}>{selectedInvoice.invoice_number || '-'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Supplier</Text>
                  <Text style={styles.detailValue}>{selectedInvoice.supplier_name || 'Unknown'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Date</Text>
                  <Text style={styles.detailValue}>{selectedInvoice.extracted_date || selectedInvoice.processed_at || '-'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Total</Text>
                  <Text style={styles.detailValue}>{fmt(selectedInvoice.total_amount)}</Text>
                </View>
                {selectedInvoice.subtotal != null && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Subtotal / Tax</Text>
                    <Text style={styles.detailValue}>
                      {fmt(selectedInvoice.subtotal)} / {fmt(selectedInvoice.tax_amount)}
                    </Text>
                  </View>
                )}
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Status</Text>
                  <View style={[styles.statusBadge, {
                    backgroundColor: (STATUS_COLORS[selectedInvoice.status] || STATUS_COLORS.pending).bg,
                  }]}>
                    <Text style={[styles.statusText, {
                      color: (STATUS_COLORS[selectedInvoice.status] || STATUS_COLORS.pending).fg,
                    }]}>{selectedInvoice.status}</Text>
                  </View>
                </View>
                {selectedInvoice.ocr_confidence != null && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>OCR Confidence</Text>
                    <Text style={[styles.detailValue, {
                      color: selectedInvoice.ocr_confidence > 0.8 ? COLORS.success
                        : selectedInvoice.ocr_confidence > 0.6 ? COLORS.warning : COLORS.error,
                    }]}>
                      {(selectedInvoice.ocr_confidence * 100).toFixed(1)}%
                    </Text>
                  </View>
                )}
              </View>

              {/* Line Items */}
              {selectedInvoice.items && selectedInvoice.items.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Line Items ({selectedInvoice.items.length})</Text>
                  <View style={styles.card}>
                    {selectedInvoice.items.map((item, i) => (
                      <View key={i} style={styles.itemRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemName}>{item.raw_name}</Text>
                          <Text style={styles.itemSub}>
                            Qty: {item.quantity} {item.unit_price != null ? `@ ${fmt(item.unit_price)}` : ''}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          {item.line_total != null && (
                            <Text style={styles.itemTotal}>{fmt(item.line_total)}</Text>
                          )}
                          <View style={[styles.matchBadge, {
                            backgroundColor: item.matched_stock_id ? COLORS.success + '22' : COLORS.warning + '22',
                          }]}>
                            <Text style={[styles.matchText, {
                              color: item.matched_stock_id ? COLORS.success : COLORS.warning,
                            }]}>
                              {item.matched_stock_id ? 'Matched' : 'Unmatched'}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.detailActions}>
                {selectedInvoice.status === 'pending' && (
                  <>
                    {selectedInvoice.approval_status !== 'pending_approval' && (
                      <Pressable
                        style={[styles.detailBtn, { backgroundColor: COLORS.success }]}
                        onPress={() => confirmInvoice(selectedInvoice.id)}
                      >
                        <Text style={styles.detailBtnText}>Confirm & Update Inventory</Text>
                      </Pressable>
                    )}
                    {selectedInvoice.approval_status === 'pending_approval' && (
                      <Pressable
                        style={[styles.detailBtn, { backgroundColor: COLORS.success }]}
                        onPress={() => approveInvoice(selectedInvoice.id)}
                      >
                        <Text style={styles.detailBtnText}>Approve</Text>
                      </Pressable>
                    )}
                    <Pressable
                      style={[styles.detailBtn, { backgroundColor: COLORS.error }]}
                      onPress={() => rejectInvoice(selectedInvoice.id)}
                    >
                      <Text style={styles.detailBtnText}>Reject</Text>
                    </Pressable>
                  </>
                )}
                <Pressable
                  style={[styles.detailBtn, { backgroundColor: COLORS.border }]}
                  onPress={() => deleteInvoice(selectedInvoice.id)}
                >
                  <Text style={styles.detailBtnText}>Delete</Text>
                </Pressable>
              </View>
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>

      {/* ============ MANUAL ENTRY MODAL ============ */}
      <Modal visible={showManualForm} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowManualForm(false)}>
                <Text style={styles.modalClose}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>Manual Invoice</Text>
              <Pressable onPress={saveManualInvoice} disabled={manualSaving}>
                <Text style={[styles.modalClose, { color: COLORS.accent }]}>
                  {manualSaving ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.formLabel}>Supplier Name *</Text>
              <TextInput
                style={styles.formInput}
                value={manualForm.supplier_name}
                onChangeText={(v) => setManualForm((p) => ({ ...p, supplier_name: v }))}
                placeholder="Enter supplier name"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.formLabel}>Date</Text>
              <TextInput
                style={styles.formInput}
                value={manualForm.date}
                onChangeText={(v) => setManualForm((p) => ({ ...p, date: v }))}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.formLabel}>Total Amount</Text>
              <TextInput
                style={styles.formInput}
                value={manualForm.total_amount}
                onChangeText={(v) => setManualForm((p) => ({ ...p, total_amount: v }))}
                placeholder="0.00"
                placeholderTextColor={COLORS.textSecondary}
                keyboardType="decimal-pad"
              />

              <Text style={styles.formLabel}>Notes</Text>
              <TextInput
                style={[styles.formInput, { height: 60 }]}
                value={manualForm.notes}
                onChangeText={(v) => setManualForm((p) => ({ ...p, notes: v }))}
                placeholder="Optional notes"
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />

              <View style={styles.formItemsHeader}>
                <Text style={styles.formLabel}>Items</Text>
                <Pressable style={styles.addItemBtn} onPress={addManualItem}>
                  <Text style={styles.addItemText}>+ Add Item</Text>
                </Pressable>
              </View>

              {manualForm.items.map((item, i) => (
                <View key={i} style={styles.formItemRow}>
                  <TextInput
                    style={[styles.formInput, { flex: 2 }]}
                    value={item.raw_name}
                    onChangeText={(v) => updateManualItem(i, 'raw_name', v)}
                    placeholder="Item name"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                  <TextInput
                    style={[styles.formInput, { flex: 1, marginHorizontal: 6 }]}
                    value={item.quantity}
                    onChangeText={(v) => updateManualItem(i, 'quantity', v)}
                    placeholder="Qty"
                    placeholderTextColor={COLORS.textSecondary}
                    keyboardType="decimal-pad"
                  />
                  <TextInput
                    style={[styles.formInput, { flex: 1 }]}
                    value={item.unit_price}
                    onChangeText={(v) => updateManualItem(i, 'unit_price', v)}
                    placeholder="Price"
                    placeholderTextColor={COLORS.textSecondary}
                    keyboardType="decimal-pad"
                  />
                  {manualForm.items.length > 1 && (
                    <Pressable style={styles.removeItemBtn} onPress={() => removeManualItem(i)}>
                      <Text style={styles.removeItemText}>X</Text>
                    </Pressable>
                  )}
                </View>
              ))}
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
  filterBar: {
    flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, gap: 8,
  },
  filterTab: {
    flex: 1, paddingVertical: 8, borderRadius: 20, alignItems: 'center',
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
  },
  filterTabActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  filterTabText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  filterTabTextActive: { color: '#fff' },
  actionBar: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8 },
  actionBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
  },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  processingBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.accent + '22', paddingVertical: 8, gap: 8,
  },
  processingText: { color: COLORS.accent, fontSize: 13, fontWeight: '600' },
  listContent: { padding: 12, paddingBottom: 40 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { color: COLORS.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  invoiceCard: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: COLORS.border,
  },
  invoiceHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  invoiceTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  invoiceSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  invoiceFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  invoiceDate: { color: COLORS.textSecondary, fontSize: 12 },
  invoiceAmount: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  approvalBadge: {
    alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6, marginTop: 8,
  },
  approvalText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: COLORS.accent,
    backgroundColor: COLORS.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4, textAlign: 'center' },
  // Detail modal
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  modalClose: { color: COLORS.error, fontSize: 15, fontWeight: '600' },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  detailContent: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 4,
    borderWidth: 1, borderColor: COLORS.border,
  },
  detailRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  detailLabel: { color: COLORS.textSecondary, fontSize: 13 },
  detailValue: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  section: { marginTop: 16 },
  sectionTitle: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8,
  },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', padding: 12,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  itemName: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  itemSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  itemTotal: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  matchBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginTop: 4 },
  matchText: { fontSize: 10, fontWeight: '700' },
  detailActions: { marginTop: 20, gap: 10 },
  detailBtn: {
    paddingVertical: 14, borderRadius: 10, alignItems: 'center',
  },
  detailBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  // Manual form
  formContent: { padding: 16, paddingBottom: 40 },
  formLabel: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginTop: 12, marginBottom: 6,
  },
  formInput: {
    backgroundColor: COLORS.card, color: COLORS.text, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
    borderWidth: 1, borderColor: COLORS.border,
  },
  formItemsHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 16,
  },
  addItemBtn: {
    backgroundColor: COLORS.accent + '33', paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 8,
  },
  addItemText: { color: COLORS.accent, fontWeight: '700', fontSize: 12 },
  formItemRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  removeItemBtn: {
    marginLeft: 6, width: 32, height: 32, borderRadius: 16,
    backgroundColor: COLORS.error + '22', justifyContent: 'center', alignItems: 'center',
  },
  removeItemText: { color: COLORS.error, fontWeight: '700', fontSize: 12 },
});
