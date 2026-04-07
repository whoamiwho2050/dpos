import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  FlatList,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Linking,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
  created_at?: string;
}

interface LoyaltyData {
  points_balance: number;
  tier: string;
  total_points_earned: number;
}

interface LoyaltyTransaction {
  id: number;
  transaction_type: string;
  points_change: number;
  notes?: string;
  created_at: string;
}

interface OrderRecord {
  id: number;
  order_number: string;
  total_amount: number;
  item_count?: number;
  status: string;
  created_at: string;
}

interface Address {
  id: number;
  label?: string;
  address: string;
  is_default?: boolean;
}

interface FavoriteItem {
  id: number;
  name: string;
  order_count: number;
  price?: number;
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
};

type TabKey = 'orders' | 'loyalty' | 'addresses' | 'favorites';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const router = useRouter();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loyalty, setLoyalty] = useState<LoyaltyData | null>(null);
  const [loyaltyTxns, setLoyaltyTxns] = useState<LoyaltyTransaction[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('orders');

  // Edit customer modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', address: '', notes: '' });
  const [saving, setSaving] = useState(false);

  // Points adjustment modal
  const [showPointsModal, setShowPointsModal] = useState(false);
  const [pointsAmount, setPointsAmount] = useState('');
  const [pointsReason, setPointsReason] = useState('');
  const [pointsType, setPointsType] = useState<'add' | 'redeem'>('add');

  // Add address modal
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [addressForm, setAddressForm] = useState({ label: '', address: '' });

  // Notes editing
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState('');

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const custRes = await api.get(`/customers/${id}`);
      setCustomer(custRes.data);

      // Parallel fetch all related data
      const results = await Promise.allSettled([
        api.get(`/customers/${id}/loyalty`),
        api.get(`/customers/${id}/loyalty/transactions`),
        api.get(`/customers/${id}/orders`),
        api.get(`/customers/${id}/addresses`),
        api.get(`/customers/${id}/favorites`),
      ]);

      if (results[0].status === 'fulfilled') setLoyalty(results[0].value.data);
      if (results[1].status === 'fulfilled') setLoyaltyTxns(Array.isArray(results[1].value.data) ? results[1].value.data : []);
      if (results[2].status === 'fulfilled') setOrders(Array.isArray(results[2].value.data) ? results[2].value.data : []);
      if (results[3].status === 'fulfilled') setAddresses(Array.isArray(results[3].value.data) ? results[3].value.data : []);
      if (results[4].status === 'fulfilled') setFavorites(Array.isArray(results[4].value.data) ? results[4].value.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load customer');
    } finally {
      setLoading(false);
    }
  }, [api, id]);

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Edit customer
  // --------------------------------------------------
  const openEdit = () => {
    if (!customer) return;
    setEditForm({
      name: customer.name || '',
      phone: customer.phone || '',
      email: customer.email || '',
      address: customer.address || '',
      notes: customer.notes || '',
    });
    setShowEditModal(true);
  };

  const handleSave = async () => {
    if (!editForm.name.trim()) {
      Alert.alert('Validation', 'Name is required');
      return;
    }
    setSaving(true);
    try {
      await api.put(`/customers/${id}`, editForm);
      setShowEditModal(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Points adjustment
  // --------------------------------------------------
  const handlePointsAdjust = async () => {
    const pts = parseInt(pointsAmount);
    if (isNaN(pts) || pts <= 0) {
      Alert.alert('Validation', 'Enter a valid points amount');
      return;
    }
    try {
      if (pointsType === 'redeem') {
        await api.post(`/customers/${id}/loyalty/redeem`, {
          points: pts,
          notes: pointsReason || 'Manual redemption',
        });
      } else {
        await api.post(`/customers/${id}/loyalty/add`, {
          points: pts,
          notes: pointsReason || 'Manual points award',
        });
      }
      setShowPointsModal(false);
      setPointsAmount('');
      setPointsReason('');
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to adjust points');
    }
  };

  // --------------------------------------------------
  // Address
  // --------------------------------------------------
  const handleAddAddress = async () => {
    if (!addressForm.address.trim()) {
      Alert.alert('Validation', 'Address is required');
      return;
    }
    try {
      await api.post(`/customers/${id}/addresses`, addressForm);
      setShowAddressModal(false);
      setAddressForm({ label: '', address: '' });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to add address');
    }
  };

  // --------------------------------------------------
  // Notes
  // --------------------------------------------------
  const saveNotes = async () => {
    try {
      await api.put(`/customers/${id}`, { ...customer, notes: notesValue });
      setEditingNotes(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', 'Failed to save notes');
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading customer...</Text>
      </View>
    );
  }

  if (error || !customer) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={COLORS.error} />
        <Text style={styles.errorText}>{error || 'Customer not found'}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchData}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const tierColor = TIER_COLORS[loyalty?.tier || ''] || COLORS.textSecondary;

  return (
    <View style={styles.container}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
      >
        {/* Back */}
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          <Text style={styles.backText}>Customers</Text>
        </Pressable>

        {/* Profile Card */}
        <View style={styles.profileCard}>
          <View style={[styles.avatar, { backgroundColor: COLORS.accent }]}>
            <Text style={styles.avatarText}>
              {customer.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.profileName}>{customer.name}</Text>

          {loyalty?.tier && (
            <View style={[styles.tierBadge, { backgroundColor: tierColor + '22' }]}>
              <Text style={[styles.tierBadgeText, { color: tierColor }]}>
                {loyalty.tier} Tier
              </Text>
            </View>
          )}

          <View style={styles.profileMeta}>
            {customer.phone && (
              <Pressable style={styles.metaRow} onPress={() => Linking.openURL(`tel:${customer.phone}`)}>
                <Ionicons name="call" size={14} color={COLORS.success} />
                <Text style={[styles.metaValue, { color: COLORS.success }]}>{customer.phone}</Text>
              </Pressable>
            )}
            {customer.email && (
              <Pressable style={styles.metaRow} onPress={() => Linking.openURL(`mailto:${customer.email}`)}>
                <Ionicons name="mail" size={14} color={COLORS.accent} />
                <Text style={[styles.metaValue, { color: COLORS.accent }]}>{customer.email}</Text>
              </Pressable>
            )}
            {customer.address && (
              <View style={styles.metaRow}>
                <Ionicons name="location" size={14} color={COLORS.textSecondary} />
                <Text style={styles.metaValue}>{customer.address}</Text>
              </View>
            )}
          </View>

          {/* Stats */}
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>${(customer.total_spent || 0).toFixed(2)}</Text>
              <Text style={styles.statLabel}>Total Spent</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{customer.total_orders || 0}</Text>
              <Text style={styles.statLabel}>Orders</Text>
            </View>
            {loyalty && (
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: COLORS.warning }]}>
                  {loyalty.points_balance}
                </Text>
                <Text style={styles.statLabel}>Points</Text>
              </View>
            )}
          </View>

          <Pressable style={styles.editProfileBtn} onPress={openEdit}>
            <Ionicons name="pencil" size={16} color={COLORS.accent} />
            <Text style={styles.editProfileText}>Edit Info</Text>
          </Pressable>
        </View>

        {/* Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabRow}>
          {([
            { key: 'orders' as TabKey, label: 'Orders', count: orders.length },
            { key: 'loyalty' as TabKey, label: 'Loyalty', count: loyaltyTxns.length },
            { key: 'addresses' as TabKey, label: 'Addresses', count: addresses.length },
            { key: 'favorites' as TabKey, label: 'Favorites', count: favorites.length },
          ]).map((tab) => (
            <Pressable
              key={tab.key}
              style={[styles.tab, activeTab === tab.key && styles.tabActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
                {tab.label} ({tab.count})
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Tab Content */}
        <View style={styles.tabContent}>
          {activeTab === 'orders' && (
            <>
              {orders.length === 0 ? (
                <View style={styles.emptyTab}>
                  <Ionicons name="receipt" size={36} color={COLORS.textSecondary} />
                  <Text style={styles.emptyTabText}>No order history</Text>
                </View>
              ) : (
                orders.map((order) => (
                  <View key={order.id} style={styles.orderItem}>
                    <View style={styles.orderTop}>
                      <Text style={styles.orderNumber}>#{order.order_number}</Text>
                      <Text style={styles.orderDate}>
                        {new Date(order.created_at).toLocaleDateString()}
                      </Text>
                    </View>
                    <View style={styles.orderBottom}>
                      <Text style={styles.orderTotal}>
                        ${order.total_amount.toFixed(2)}
                      </Text>
                      {order.item_count != null && (
                        <Text style={styles.orderItems}>
                          {order.item_count} item{order.item_count !== 1 ? 's' : ''}
                        </Text>
                      )}
                      <View
                        style={[
                          styles.orderStatusBadge,
                          {
                            backgroundColor:
                              order.status === 'completed'
                                ? COLORS.success + '22'
                                : COLORS.textSecondary + '22',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: order.status === 'completed' ? COLORS.success : COLORS.textSecondary,
                            fontSize: 11,
                            fontWeight: '600',
                          }}
                        >
                          {order.status}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </>
          )}

          {activeTab === 'loyalty' && (
            <>
              {loyalty && (
                <View style={styles.loyaltyOverview}>
                  <View style={styles.loyaltyStat}>
                    <Text style={styles.loyaltyStatValue}>{loyalty.points_balance}</Text>
                    <Text style={styles.loyaltyStatLabel}>Balance</Text>
                  </View>
                  <View style={styles.loyaltyStat}>
                    <Text style={[styles.loyaltyStatValue, { color: tierColor }]}>
                      {loyalty.tier}
                    </Text>
                    <Text style={styles.loyaltyStatLabel}>Tier</Text>
                  </View>
                  <View style={styles.loyaltyStat}>
                    <Text style={styles.loyaltyStatValue}>{loyalty.total_points_earned}</Text>
                    <Text style={styles.loyaltyStatLabel}>Earned</Text>
                  </View>
                </View>
              )}

              <Pressable
                style={styles.adjustPointsBtn}
                onPress={() => setShowPointsModal(true)}
              >
                <Ionicons name="add-circle" size={18} color={COLORS.accent} />
                <Text style={styles.adjustPointsText}>Adjust Points</Text>
              </Pressable>

              <Text style={styles.subTitle}>Transaction History</Text>
              {loyaltyTxns.length === 0 ? (
                <View style={styles.emptyTab}>
                  <Text style={styles.emptyTabText}>No loyalty transactions</Text>
                </View>
              ) : (
                loyaltyTxns.map((txn) => (
                  <View key={txn.id} style={styles.txnItem}>
                    <View style={styles.txnLeft}>
                      <Ionicons
                        name={txn.points_change > 0 ? 'arrow-up' : 'arrow-down'}
                        size={16}
                        color={txn.points_change > 0 ? COLORS.success : COLORS.error}
                      />
                      <View>
                        <Text style={styles.txnType}>{txn.transaction_type}</Text>
                        {txn.notes && <Text style={styles.txnNotes}>{txn.notes}</Text>}
                        <Text style={styles.txnDate}>
                          {new Date(txn.created_at).toLocaleString()}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.txnPoints,
                        { color: txn.points_change > 0 ? COLORS.success : COLORS.error },
                      ]}
                    >
                      {txn.points_change > 0 ? '+' : ''}{txn.points_change}
                    </Text>
                  </View>
                ))
              )}
            </>
          )}

          {activeTab === 'addresses' && (
            <>
              <Pressable
                style={styles.addAddressBtn}
                onPress={() => setShowAddressModal(true)}
              >
                <Ionicons name="add" size={18} color={COLORS.accent} />
                <Text style={styles.addAddressText}>Add Address</Text>
              </Pressable>
              {addresses.length === 0 ? (
                <View style={styles.emptyTab}>
                  <Ionicons name="location" size={36} color={COLORS.textSecondary} />
                  <Text style={styles.emptyTabText}>No saved addresses</Text>
                </View>
              ) : (
                addresses.map((addr) => (
                  <View key={addr.id} style={styles.addressItem}>
                    {addr.label && (
                      <Text style={styles.addressLabel}>{addr.label}</Text>
                    )}
                    <Text style={styles.addressText}>{addr.address}</Text>
                    {addr.is_default && (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>Default</Text>
                      </View>
                    )}
                  </View>
                ))
              )}
            </>
          )}

          {activeTab === 'favorites' && (
            <>
              {favorites.length === 0 ? (
                <View style={styles.emptyTab}>
                  <Ionicons name="heart" size={36} color={COLORS.textSecondary} />
                  <Text style={styles.emptyTabText}>No favorite items yet</Text>
                </View>
              ) : (
                favorites.map((fav) => (
                  <View key={fav.id} style={styles.favItem}>
                    <View>
                      <Text style={styles.favName}>{fav.name}</Text>
                      <Text style={styles.favCount}>Ordered {fav.order_count} times</Text>
                    </View>
                    {fav.price != null && (
                      <Text style={styles.favPrice}>${fav.price.toFixed(2)}</Text>
                    )}
                  </View>
                ))
              )}
            </>
          )}
        </View>

        {/* Notes Section */}
        <View style={styles.notesSection}>
          <View style={styles.notesSectionHeader}>
            <Text style={styles.subTitle}>Notes</Text>
            <Pressable
              onPress={() => {
                if (editingNotes) {
                  saveNotes();
                } else {
                  setNotesValue(customer.notes || '');
                  setEditingNotes(true);
                }
              }}
            >
              <Text style={styles.notesEditBtn}>
                {editingNotes ? 'Save' : 'Edit'}
              </Text>
            </Pressable>
          </View>
          {editingNotes ? (
            <TextInput
              style={[styles.input, { minHeight: 80 }]}
              value={notesValue}
              onChangeText={setNotesValue}
              placeholder="Add notes..."
              placeholderTextColor={COLORS.textSecondary}
              multiline
              autoFocus
            />
          ) : (
            <Text style={styles.notesText}>
              {customer.notes || 'No notes'}
            </Text>
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Edit Customer Modal */}
      <Modal visible={showEditModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Customer</Text>
              <Pressable onPress={() => setShowEditModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                value={editForm.name}
                onChangeText={(v) => setEditForm({ ...editForm, name: v })}
                placeholderTextColor={COLORS.textSecondary}
              />
              <Text style={styles.fieldLabel}>Phone</Text>
              <TextInput
                style={styles.input}
                value={editForm.phone}
                onChangeText={(v) => setEditForm({ ...editForm, phone: v })}
                keyboardType="phone-pad"
                placeholderTextColor={COLORS.textSecondary}
              />
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={editForm.email}
                onChangeText={(v) => setEditForm({ ...editForm, email: v })}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholderTextColor={COLORS.textSecondary}
              />
              <Text style={styles.fieldLabel}>Address</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={editForm.address}
                onChangeText={(v) => setEditForm({ ...editForm, address: v })}
                multiline
                placeholderTextColor={COLORS.textSecondary}
              />
              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={editForm.notes}
                onChangeText={(v) => setEditForm({ ...editForm, notes: v })}
                multiline
                placeholderTextColor={COLORS.textSecondary}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowEditModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.footerBtn, styles.saveBtn]} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Save</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Points Modal */}
      <Modal visible={showPointsModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: 420 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Adjust Points</Text>
              <Pressable onPress={() => setShowPointsModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              <View style={styles.pointsTypeRow}>
                <Pressable
                  style={[styles.pointsTypeBtn, pointsType === 'add' && styles.pointsTypeBtnActive]}
                  onPress={() => setPointsType('add')}
                >
                  <Text style={[styles.pointsTypeBtnText, pointsType === 'add' && { color: COLORS.success }]}>
                    Add Points
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.pointsTypeBtn, pointsType === 'redeem' && styles.pointsTypeBtnActiveRedeem]}
                  onPress={() => setPointsType('redeem')}
                >
                  <Text style={[styles.pointsTypeBtnText, pointsType === 'redeem' && { color: COLORS.error }]}>
                    Redeem
                  </Text>
                </Pressable>
              </View>

              {loyalty && (
                <Text style={styles.pointsBalance}>
                  Balance: {loyalty.points_balance} pts
                </Text>
              )}

              <Text style={styles.fieldLabel}>Points</Text>
              <TextInput
                style={styles.input}
                value={pointsAmount}
                onChangeText={setPointsAmount}
                keyboardType="numeric"
                placeholder="Enter amount"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.fieldLabel}>Reason</Text>
              <TextInput
                style={styles.input}
                value={pointsReason}
                onChangeText={setPointsReason}
                placeholder="Optional reason"
                placeholderTextColor={COLORS.textSecondary}
              />
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowPointsModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, { backgroundColor: pointsType === 'add' ? COLORS.success : COLORS.error }]}
                onPress={handlePointsAdjust}
              >
                <Text style={styles.saveBtnText}>
                  {pointsType === 'add' ? 'Add' : 'Redeem'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Address Modal */}
      <Modal visible={showAddressModal} animationType="fade" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { maxHeight: 380 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Address</Text>
              <Pressable onPress={() => setShowAddressModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Label</Text>
              <TextInput
                style={styles.input}
                value={addressForm.label}
                onChangeText={(v) => setAddressForm({ ...addressForm, label: v })}
                placeholder="e.g. Home, Office"
                placeholderTextColor={COLORS.textSecondary}
              />
              <Text style={styles.fieldLabel}>Address *</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={addressForm.address}
                onChangeText={(v) => setAddressForm({ ...addressForm, address: v })}
                placeholder="Full address"
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowAddressModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.footerBtn, styles.saveBtn]} onPress={handleAddAddress}>
                <Text style={styles.saveBtnText}>Add</Text>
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

  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  backText: { color: COLORS.text, fontSize: 16 },

  profileCard: { backgroundColor: COLORS.card, marginHorizontal: 16, borderRadius: 16, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  avatar: { width: 60, height: 60, borderRadius: 30, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  avatarText: { color: '#fff', fontSize: 24, fontWeight: '700' },
  profileName: { color: COLORS.text, fontSize: 22, fontWeight: '700' },
  tierBadge: { paddingHorizontal: 14, paddingVertical: 4, borderRadius: 12, marginTop: 8 },
  tierBadgeText: { fontSize: 13, fontWeight: '600' },
  profileMeta: { marginTop: 14, gap: 8, width: '100%' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaValue: { color: COLORS.textSecondary, fontSize: 13 },

  statsRow: { flexDirection: 'row', gap: 10, marginTop: 16, width: '100%' },
  statBox: { flex: 1, backgroundColor: COLORS.background, borderRadius: 10, padding: 12, alignItems: 'center' },
  statValue: { color: COLORS.accent, fontSize: 16, fontWeight: '700' },
  statLabel: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },
  editProfileBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: COLORS.background, borderRadius: 8 },
  editProfileText: { color: COLORS.accent, fontSize: 14, fontWeight: '500' },

  tabRow: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, maxHeight: 52 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, marginRight: 8 },
  tabActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  tabText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: COLORS.accent },
  tabContent: { paddingHorizontal: 16, paddingTop: 8 },

  emptyTab: { alignItems: 'center', paddingVertical: 30 },
  emptyTabText: { color: COLORS.textSecondary, fontSize: 14, marginTop: 8 },

  // Orders
  orderItem: { backgroundColor: COLORS.card, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  orderTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  orderNumber: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  orderDate: { color: COLORS.textSecondary, fontSize: 12 },
  orderBottom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orderTotal: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },
  orderItems: { color: COLORS.textSecondary, fontSize: 12 },
  orderStatusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },

  // Loyalty
  loyaltyOverview: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  loyaltyStat: { flex: 1, backgroundColor: COLORS.card, borderRadius: 10, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  loyaltyStatValue: { color: COLORS.accent, fontSize: 18, fontWeight: '700' },
  loyaltyStatLabel: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },
  adjustPointsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 12, backgroundColor: COLORS.accent + '22', borderRadius: 10, marginBottom: 16 },
  adjustPointsText: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },
  subTitle: { color: COLORS.text, fontSize: 15, fontWeight: '600', marginBottom: 8 },
  txnItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  txnLeft: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, flex: 1 },
  txnType: { color: COLORS.text, fontSize: 13, fontWeight: '500' },
  txnNotes: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  txnDate: { color: COLORS.textSecondary, fontSize: 11, marginTop: 4 },
  txnPoints: { fontSize: 15, fontWeight: '700' },

  // Addresses
  addAddressBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 10, backgroundColor: COLORS.accent + '22', borderRadius: 10, marginBottom: 12 },
  addAddressText: { color: COLORS.accent, fontSize: 14, fontWeight: '500' },
  addressItem: { backgroundColor: COLORS.card, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  addressLabel: { color: COLORS.accent, fontSize: 12, fontWeight: '600', marginBottom: 4 },
  addressText: { color: COLORS.text, fontSize: 14 },
  defaultBadge: { backgroundColor: COLORS.success + '22', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginTop: 6, alignSelf: 'flex-start' },
  defaultBadgeText: { color: COLORS.success, fontSize: 11, fontWeight: '600' },

  // Favorites
  favItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  favName: { color: COLORS.text, fontSize: 14, fontWeight: '500' },
  favCount: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  favPrice: { color: COLORS.accent, fontSize: 14, fontWeight: '600' },

  // Notes
  notesSection: { marginHorizontal: 16, marginTop: 16 },
  notesSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  notesEditBtn: { color: COLORS.accent, fontSize: 14, fontWeight: '500' },
  notesText: { color: COLORS.textSecondary, fontSize: 14 },

  // Points modal
  pointsTypeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  pointsTypeBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  pointsTypeBtnActive: { backgroundColor: COLORS.success + '22', borderColor: COLORS.success },
  pointsTypeBtnActiveRedeem: { backgroundColor: COLORS.error + '22', borderColor: COLORS.error },
  pointsTypeBtnText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  pointsBalance: { color: COLORS.textSecondary, fontSize: 13, textAlign: 'center', marginBottom: 8 },

  // Modal (shared)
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
