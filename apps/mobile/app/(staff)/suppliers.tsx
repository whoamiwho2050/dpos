import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform, Linking,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Supplier {
  id: number;
  name: string;
  contact_person?: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
  payment_terms?: string;
  is_active: boolean | number;
  item_count?: number;
  order_count?: number;
  total_spent?: number;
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
// Component
// ---------------------------------------------------------------------------
export default function SuppliersScreen() {
  const api = useApi();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [form, setForm] = useState({
    name: '', contact_person: '', email: '', phone: '', address: '', payment_terms: '', notes: '', is_active: true,
  });
  const [saving, setSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const res = await api.get('/suppliers');
      setSuppliers(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load suppliers');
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

  // --------------------------------------------------
  // Filter
  // --------------------------------------------------
  const filtered = useMemo(() => {
    if (!search.trim()) return suppliers;
    const q = search.toLowerCase();
    return suppliers.filter(s =>
      s.name.toLowerCase().includes(q) ||
      s.contact_person?.toLowerCase().includes(q) ||
      s.email?.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  // --------------------------------------------------
  // Form handlers
  // --------------------------------------------------
  const openForm = (supplier: Supplier | null = null) => {
    if (supplier) {
      setEditingSupplier(supplier);
      setForm({
        name: supplier.name || '', contact_person: supplier.contact_person || '',
        email: supplier.email || '', phone: supplier.phone || '',
        address: supplier.address || '', payment_terms: supplier.payment_terms || '',
        notes: supplier.notes || '', is_active: supplier.is_active !== 0 && supplier.is_active !== false,
      });
    } else {
      setEditingSupplier(null);
      setForm({ name: '', contact_person: '', email: '', phone: '', address: '', payment_terms: '', notes: '', is_active: true });
    }
    setShowForm(true);
  };

  const handleSave = useCallback(async () => {
    if (!form.name.trim()) { Alert.alert('Error', 'Name is required'); return; }
    setSaving(true);
    try {
      if (editingSupplier) {
        await api.put(`/suppliers/${editingSupplier.id}`, form);
      } else {
        await api.post('/suppliers', form);
      }
      setShowForm(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save supplier');
    } finally {
      setSaving(false);
    }
  }, [api, form, editingSupplier, fetchData]);

  const handleDelete = useCallback((supplier: Supplier) => {
    Alert.alert('Delete Supplier', `Delete "${supplier.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/suppliers/${supplier.id}`);
            fetchData();
          } catch { Alert.alert('Error', 'Failed to delete supplier'); }
        },
      },
    ]);
  }, [api, fetchData]);

  // --------------------------------------------------
  // Quick actions
  // --------------------------------------------------
  const quickCall = (phone: string) => Linking.openURL(`tel:${phone}`);
  const quickEmail = (email: string) => Linking.openURL(`mailto:${email}`);

  // --------------------------------------------------
  // Render supplier card
  // --------------------------------------------------
  const renderSupplier = useCallback(({ item: supplier }: { item: Supplier }) => {
    const isActive = supplier.is_active !== 0 && supplier.is_active !== false;
    const isExpanded = expandedId === supplier.id;

    return (
      <Pressable style={styles.supplierCard} onPress={() => setExpandedId(isExpanded ? null : supplier.id)}>
        {/* Header */}
        <View style={styles.supplierHeader}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{supplier.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.supplierName}>{supplier.name}</Text>
              <View style={[styles.activeBadge, { backgroundColor: isActive ? COLORS.success + '22' : COLORS.error + '22' }]}>
                <Text style={[styles.activeBadgeText, { color: isActive ? COLORS.success : COLORS.error }]}>
                  {isActive ? 'Active' : 'Inactive'}
                </Text>
              </View>
            </View>
            {supplier.contact_person && <Text style={styles.contactPerson}>{supplier.contact_person}</Text>}
          </View>
          {supplier.item_count != null && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.itemCount}>{supplier.item_count} items</Text>
              {supplier.order_count != null && <Text style={styles.orderCount}>{supplier.order_count} orders</Text>}
            </View>
          )}
        </View>

        {/* Contact info */}
        <View style={styles.contactRow}>
          {supplier.email && <Text style={styles.contactInfo} numberOfLines={1}>{supplier.email}</Text>}
          {supplier.phone && <Text style={styles.contactInfo}>{supplier.phone}</Text>}
          {supplier.payment_terms && <Text style={styles.contactInfo}>Terms: {supplier.payment_terms}</Text>}
        </View>

        {/* Quick actions */}
        <View style={styles.quickActions}>
          {supplier.phone && (
            <Pressable style={[styles.quickBtn, { backgroundColor: COLORS.success + '22' }]} onPress={() => quickCall(supplier.phone!)}>
              <Text style={[styles.quickBtnText, { color: COLORS.success }]}>Call</Text>
            </Pressable>
          )}
          {supplier.email && (
            <Pressable style={[styles.quickBtn, { backgroundColor: COLORS.accent + '22' }]} onPress={() => quickEmail(supplier.email!)}>
              <Text style={[styles.quickBtnText, { color: COLORS.accent }]}>Email</Text>
            </Pressable>
          )}
          <Pressable style={[styles.quickBtn, { backgroundColor: COLORS.warning + '22' }]} onPress={() => openForm(supplier)}>
            <Text style={[styles.quickBtnText, { color: COLORS.warning }]}>Edit</Text>
          </Pressable>
          <Pressable style={[styles.quickBtn, { backgroundColor: COLORS.error + '22' }]} onPress={() => handleDelete(supplier)}>
            <Text style={[styles.quickBtnText, { color: COLORS.error }]}>Delete</Text>
          </Pressable>
        </View>

        {/* Expanded detail */}
        {isExpanded && (
          <View style={styles.expandedSection}>
            <View style={styles.divider} />
            {supplier.address && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Address</Text>
                <Text style={styles.detailValue}>{supplier.address}</Text>
              </View>
            )}
            {supplier.payment_terms && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Payment Terms</Text>
                <Text style={styles.detailValue}>{supplier.payment_terms}</Text>
              </View>
            )}
            {supplier.notes && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Notes</Text>
                <Text style={styles.detailValue}>{supplier.notes}</Text>
              </View>
            )}
            {supplier.total_spent != null && supplier.total_spent > 0 && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Total Spent</Text>
                <Text style={[styles.detailValue, { color: COLORS.accent }]}>${supplier.total_spent.toFixed(2)}</Text>
              </View>
            )}
          </View>
        )}
      </Pressable>
    );
  }, [expandedId, handleDelete]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Suppliers</Text>
          <Text style={styles.headerSub}>{suppliers.length} suppliers</Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => openForm()}>
          <Text style={styles.addBtnText}>+ Add</Text>
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search suppliers..."
          placeholderTextColor={COLORS.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Error */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchData}><Text style={styles.retryText}>Retry</Text></Pressable>
        </View>
      )}

      {/* Content */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading suppliers...</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => String(item.id)}
          renderItem={renderSupplier}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x1F3E2;</Text>
              <Text style={styles.emptyTitle}>No suppliers found</Text>
              <Text style={styles.emptySub}>{search ? 'Try a different search' : 'Add your first supplier'}</Text>
            </View>
          }
        />
      )}

      {/* ============== FORM MODAL ============== */}
      <Modal visible={showForm} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowForm(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{editingSupplier ? 'Edit Supplier' : 'Add Supplier'}</Text>
              <Pressable onPress={handleSave} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>
                  {saving ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput style={styles.input} value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} placeholder="Supplier name" placeholderTextColor={COLORS.textSecondary} />

              <Text style={styles.fieldLabel}>Contact Person</Text>
              <TextInput style={styles.input} value={form.contact_person} onChangeText={v => setForm(f => ({ ...f, contact_person: v }))} placeholder="Contact person name" placeholderTextColor={COLORS.textSecondary} />

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Email</Text>
                  <TextInput style={styles.input} value={form.email} onChangeText={v => setForm(f => ({ ...f, email: v }))} placeholder="Email" placeholderTextColor={COLORS.textSecondary} keyboardType="email-address" autoCapitalize="none" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Phone</Text>
                  <TextInput style={styles.input} value={form.phone} onChangeText={v => setForm(f => ({ ...f, phone: v }))} placeholder="Phone" placeholderTextColor={COLORS.textSecondary} keyboardType="phone-pad" />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Address</Text>
              <TextInput style={[styles.input, { height: 70, textAlignVertical: 'top' }]} value={form.address} onChangeText={v => setForm(f => ({ ...f, address: v }))} placeholder="Full address" placeholderTextColor={COLORS.textSecondary} multiline />

              <Text style={styles.fieldLabel}>Payment Terms</Text>
              <TextInput style={styles.input} value={form.payment_terms} onChangeText={v => setForm(f => ({ ...f, payment_terms: v }))} placeholder="e.g. Net 30, COD" placeholderTextColor={COLORS.textSecondary} />

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput style={[styles.input, { height: 70, textAlignVertical: 'top' }]} value={form.notes} onChangeText={v => setForm(f => ({ ...f, notes: v }))} placeholder="Additional notes" placeholderTextColor={COLORS.textSecondary} multiline />

              <Pressable style={styles.toggleRow} onPress={() => setForm(f => ({ ...f, is_active: !f.is_active }))}>
                <View style={[styles.toggleIndicator, form.is_active && styles.toggleActive]}>
                  {form.is_active && <Text style={styles.toggleCheck}>&#10003;</Text>}
                </View>
                <Text style={styles.toggleLabel}>Active</Text>
              </Pressable>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  headerTitle: { color: COLORS.text, fontSize: 24, fontWeight: 'bold' },
  headerSub: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  addBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  addBtnText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },

  searchRow: { paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { backgroundColor: COLORS.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border },

  errorBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.error + '22', marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  errorText: { color: COLORS.error, fontSize: 13, flex: 1 },
  retryText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: COLORS.textSecondary, fontSize: 14 },
  listContent: { padding: 12, gap: 10, paddingBottom: 32 },
  emptyState: { alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: COLORS.textSecondary, fontSize: 16, fontWeight: '600' },
  emptySub: { color: '#555', fontSize: 13, marginTop: 4 },

  // Card
  supplierCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  supplierHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.accent + '33', justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: COLORS.accent, fontSize: 18, fontWeight: 'bold' },
  supplierName: { color: COLORS.text, fontSize: 16, fontWeight: 'bold' },
  activeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  activeBadgeText: { fontSize: 10, fontWeight: '700' },
  contactPerson: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  itemCount: { color: COLORS.textSecondary, fontSize: 12 },
  orderCount: { color: COLORS.textSecondary, fontSize: 11 },

  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  contactInfo: { color: COLORS.textSecondary, fontSize: 12 },

  quickActions: { flexDirection: 'row', gap: 6, marginTop: 10 },
  quickBtn: { flex: 1, borderRadius: 6, paddingVertical: 8, alignItems: 'center' },
  quickBtnText: { fontSize: 12, fontWeight: '700' },

  expandedSection: { marginTop: 10 },
  divider: { height: 1, backgroundColor: COLORS.border, marginBottom: 10 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  detailLabel: { color: COLORS.textSecondary, fontSize: 12, flex: 1 },
  detailValue: { color: COLORS.text, fontSize: 12, flex: 2, textAlign: 'right' },

  // Modal
  modalContainer: { flex: 1, backgroundColor: COLORS.background },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 17, fontWeight: 'bold' },
  modalCancel: { color: COLORS.textSecondary, fontSize: 15 },
  modalSave: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },

  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  input: { backgroundColor: COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },

  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  toggleIndicator: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: COLORS.border, justifyContent: 'center', alignItems: 'center' },
  toggleActive: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  toggleCheck: { color: COLORS.text, fontSize: 14, fontWeight: 'bold' },
  toggleLabel: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
});
