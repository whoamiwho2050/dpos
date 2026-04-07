import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Customer {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  total_orders?: number;
  total_spent?: number;
  last_visit?: string;
  loyalty_tier?: string;
  points_balance?: number;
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
  Platinum: '#e5e4e2',
};

const TIERS = ['All', 'Bronze', 'Silver', 'Gold', 'Platinum'];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function CustomersScreen() {
  const api = useApi();
  const router = useRouter();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('All');

  // Add/Edit form
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchCustomers = useCallback(async () => {
    try {
      setError(null);
      const params = searchQuery ? `?search=${encodeURIComponent(searchQuery)}` : '';
      const res = await api.get(`/customers${params}`);
      setCustomers(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [api, searchQuery]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      fetchCustomers();
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchQuery]);

  useEffect(() => {
    fetchCustomers();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchCustomers();
    setRefreshing(false);
  }, [fetchCustomers]);

  // --------------------------------------------------
  // Filtered
  // --------------------------------------------------
  const filteredCustomers = useMemo(() => {
    if (tierFilter === 'All') return customers;
    return customers.filter((c) => c.loyalty_tier === tierFilter);
  }, [customers, tierFilter]);

  // --------------------------------------------------
  // Form
  // --------------------------------------------------
  const openAddForm = () => {
    setEditingCustomer(null);
    setFormData({ name: '', phone: '', email: '', address: '', notes: '' });
    setShowFormModal(true);
  };

  const openEditForm = (customer: Customer) => {
    setEditingCustomer(customer);
    setFormData({
      name: customer.name || '',
      phone: customer.phone || '',
      email: customer.email || '',
      address: customer.address || '',
      notes: customer.notes || '',
    });
    setShowFormModal(true);
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      Alert.alert('Validation', 'Name is required');
      return;
    }
    setSaving(true);
    try {
      if (editingCustomer) {
        await api.put(`/customers/${editingCustomer.id}`, formData);
      } else {
        await api.post('/customers', formData);
      }
      setShowFormModal(false);
      fetchCustomers();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Delete
  // --------------------------------------------------
  const handleDelete = (customer: Customer) => {
    Alert.alert('Delete Customer', `Delete ${customer.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/customers/${customer.id}`);
            fetchCustomers();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Quick actions
  // --------------------------------------------------
  const callCustomer = (phone: string) => {
    Linking.openURL(`tel:${phone}`);
  };

  const smsCustomer = (phone: string) => {
    Linking.openURL(`sms:${phone}`);
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading customers...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={COLORS.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchCustomers}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Customers</Text>
        <Pressable style={styles.addBtn} onPress={openAddForm}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, phone, email..."
            placeholderTextColor={COLORS.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={COLORS.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Tier filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        {TIERS.map((tier) => (
          <Pressable
            key={tier}
            style={[styles.filterChip, tierFilter === tier && styles.filterChipActive]}
            onPress={() => setTierFilter(tier)}
          >
            <Text style={[styles.filterChipText, tierFilter === tier && styles.filterChipTextActive]}>
              {tier}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Customer List */}
      <FlatList
        data={filteredCustomers}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="people" size={48} color={COLORS.textSecondary} />
            <Text style={styles.emptyText}>
              {searchQuery || tierFilter !== 'All'
                ? 'No customers match your search'
                : 'No customers yet. Add your first customer.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const tierColor = TIER_COLORS[item.loyalty_tier || ''] || COLORS.textSecondary;
          return (
            <Pressable
              style={styles.customerCard}
              onPress={() => router.push(`/(staff)/customers/${item.id}`)}
            >
              <View style={styles.customerHeader}>
                <View style={[styles.avatar, { backgroundColor: COLORS.accent }]}>
                  <Text style={styles.avatarText}>
                    {item.name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.customerInfo}>
                  <View style={styles.nameRow}>
                    <Text style={styles.customerName}>{item.name}</Text>
                    {item.loyalty_tier && (
                      <View style={[styles.tierBadge, { backgroundColor: tierColor + '22' }]}>
                        <Text style={[styles.tierBadgeText, { color: tierColor }]}>
                          {item.loyalty_tier}
                        </Text>
                      </View>
                    )}
                  </View>
                  {item.phone && (
                    <View style={styles.contactRow}>
                      <Ionicons name="call" size={12} color={COLORS.textSecondary} />
                      <Text style={styles.contactText}>{item.phone}</Text>
                    </View>
                  )}
                  {item.email && (
                    <View style={styles.contactRow}>
                      <Ionicons name="mail" size={12} color={COLORS.textSecondary} />
                      <Text style={styles.contactText}>{item.email}</Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.customerStats}>
                <View style={styles.customerStat}>
                  <Ionicons name="bag" size={14} color={COLORS.textSecondary} />
                  <Text style={styles.customerStatValue}>{item.total_orders || 0}</Text>
                  <Text style={styles.customerStatLabel}>orders</Text>
                </View>
                <View style={styles.customerStat}>
                  <Ionicons name="cash" size={14} color={COLORS.textSecondary} />
                  <Text style={[styles.customerStatValue, { color: COLORS.accent }]}>
                    ${(item.total_spent || 0).toFixed(2)}
                  </Text>
                  <Text style={styles.customerStatLabel}>spent</Text>
                </View>
                {item.last_visit && (
                  <View style={styles.customerStat}>
                    <Ionicons name="time" size={14} color={COLORS.textSecondary} />
                    <Text style={styles.customerStatValue}>
                      {new Date(item.last_visit).toLocaleDateString()}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.customerActions}>
                {item.phone && (
                  <>
                    <Pressable
                      style={styles.quickAction}
                      onPress={() => callCustomer(item.phone!)}
                    >
                      <Ionicons name="call" size={16} color={COLORS.success} />
                      <Text style={[styles.quickActionText, { color: COLORS.success }]}>Call</Text>
                    </Pressable>
                    <Pressable
                      style={styles.quickAction}
                      onPress={() => smsCustomer(item.phone!)}
                    >
                      <Ionicons name="chatbubble" size={16} color={COLORS.accent} />
                      <Text style={[styles.quickActionText, { color: COLORS.accent }]}>SMS</Text>
                    </Pressable>
                  </>
                )}
                <Pressable style={styles.quickAction} onPress={() => openEditForm(item)}>
                  <Ionicons name="pencil" size={16} color={COLORS.textSecondary} />
                  <Text style={[styles.quickActionText, { color: COLORS.textSecondary }]}>Edit</Text>
                </Pressable>
                <Pressable style={styles.quickAction} onPress={() => handleDelete(item)}>
                  <Ionicons name="trash" size={16} color={COLORS.error} />
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />

      {/* Add/Edit Modal */}
      <Modal visible={showFormModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingCustomer ? 'Edit Customer' : 'Add Customer'}
              </Text>
              <Pressable onPress={() => setShowFormModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                value={formData.name}
                onChangeText={(v) => setFormData({ ...formData, name: v })}
                placeholder="Customer name"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.fieldLabel}>Phone</Text>
              <TextInput
                style={styles.input}
                value={formData.phone}
                onChangeText={(v) => setFormData({ ...formData, phone: v })}
                placeholder="Phone number"
                placeholderTextColor={COLORS.textSecondary}
                keyboardType="phone-pad"
              />

              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={formData.email}
                onChangeText={(v) => setFormData({ ...formData, email: v })}
                placeholder="email@example.com"
                placeholderTextColor={COLORS.textSecondary}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>Address</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={formData.address}
                onChangeText={(v) => setFormData({ ...formData, address: v })}
                placeholder="Street address"
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={formData.notes}
                onChangeText={(v) => setFormData({ ...formData, notes: v })}
                placeholder="Internal notes about this customer"
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowFormModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {editingCustomer ? 'Update' : 'Create'}
                  </Text>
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

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: COLORS.text },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.accent, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  searchRow: { paddingHorizontal: 16, paddingBottom: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.card, borderRadius: 10, paddingHorizontal: 12, height: 42, borderWidth: 1, borderColor: COLORS.border },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, marginLeft: 8 },

  filterRow: { paddingHorizontal: 16, paddingBottom: 8, maxHeight: 44 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, marginRight: 8 },
  filterChipActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  filterChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  filterChipTextActive: { color: COLORS.accent },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  customerCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  customerHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  customerInfo: { flex: 1, marginLeft: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customerName: { color: COLORS.text, fontSize: 16, fontWeight: '600' },
  tierBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  tierBadgeText: { fontSize: 11, fontWeight: '600' },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  contactText: { color: COLORS.textSecondary, fontSize: 13 },

  customerStats: { flexDirection: 'row', gap: 16, marginBottom: 10, flexWrap: 'wrap' },
  customerStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  customerStatValue: { color: COLORS.text, fontSize: 13, fontWeight: '600' },
  customerStatLabel: { color: COLORS.textSecondary, fontSize: 12 },

  customerActions: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  quickAction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.background },
  quickActionText: { fontSize: 12, fontWeight: '500' },

  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { color: COLORS.textSecondary, fontSize: 14, marginTop: 12, textAlign: 'center' },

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
});
