import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TextInput,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import axios from 'axios';
import { config } from '@/lib/config';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Address {
  id: number;
  label: string;
  address: string;
  is_default: boolean;
}

interface LoyaltyInfo {
  points: number;
  tier: string;
  history: Array<{ id: number; points: number; description: string; created_at: string }>;
  rewards: Array<{ id: number; name: string; points_required: number }>;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function CustomerProfileScreen() {
  const router = useRouter();
  const { isAuthenticated, customer, token, logout, updateProfile, refreshProfile } = useCustomerAuth();
  const theme = useTheme();

  // Edit mode
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [saving, setSaving] = useState(false);

  // Addresses
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [newAddressLabel, setNewAddressLabel] = useState('');
  const [newAddress, setNewAddress] = useState('');

  // Loyalty
  const [loyalty, setLoyalty] = useState<LoyaltyInfo | null>(null);

  // Favorites
  const [favorites, setFavorites] = useState<Array<{ id: number; name: string; price: number }>>([]);

  // Notifications
  const [notifOrders, setNotifOrders] = useState(true);
  const [notifPromos, setNotifPromos] = useState(true);
  const [notifLoyalty, setNotifLoyalty] = useState(true);

  const styles = createStyles(theme);

  // ─── Load Data ────────────────────────────────────────────────────────

  useEffect(() => {
    if (!isAuthenticated || !token) return;

    const headers = { Authorization: `Bearer ${token}` };

    // Addresses
    axios.get(`${config.apiUrl}/customer/addresses`, { headers, timeout: config.requestTimeoutMs })
      .then(res => setAddresses(res.data?.addresses || res.data || []))
      .catch(() => {});

    // Loyalty
    axios.get(`${config.apiUrl}/customer/loyalty`, { headers, timeout: config.requestTimeoutMs })
      .then(res => setLoyalty(res.data))
      .catch(() => {});

    // Favorites
    axios.get(`${config.apiUrl}/customer/favorites`, { headers, timeout: config.requestTimeoutMs })
      .then(res => setFavorites(res.data?.favorites || res.data || []))
      .catch(() => {});
  }, [isAuthenticated, token]);

  // ─── Edit Profile ─────────────────────────────────────────────────────

  const startEditing = useCallback(() => {
    setEditName(customer?.name || '');
    setEditEmail(customer?.email || '');
    setEditPhone(customer?.phone || '');
    setEditing(true);
  }, [customer]);

  const saveProfile = useCallback(async () => {
    setSaving(true);
    try {
      await updateProfile({ name: editName, email: editEmail, phone: editPhone });
      setEditing(false);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }, [editName, editEmail, editPhone, updateProfile]);

  // ─── Add Address ──────────────────────────────────────────────────────

  const handleAddAddress = useCallback(async () => {
    if (!newAddress.trim()) return;
    try {
      const res = await axios.post(
        `${config.apiUrl}/customer/addresses`,
        { label: newAddressLabel || 'Home', address: newAddress },
        { headers: { Authorization: `Bearer ${token}` }, timeout: config.requestTimeoutMs }
      );
      setAddresses(prev => [...prev, res.data.address || res.data]);
      setShowAddAddress(false);
      setNewAddressLabel('');
      setNewAddress('');
    } catch {
      Alert.alert('Error', 'Failed to add address');
    }
  }, [newAddressLabel, newAddress, token]);

  const handleDeleteAddress = useCallback(async (id: number) => {
    try {
      await axios.delete(`${config.apiUrl}/customer/addresses/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: config.requestTimeoutMs,
      });
      setAddresses(prev => prev.filter(a => a.id !== id));
    } catch {
      Alert.alert('Error', 'Failed to remove address');
    }
  }, [token]);

  // ─── Logout ───────────────────────────────────────────────────────────

  const handleLogout = useCallback(() => {
    Alert.alert('Sign Out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  }, [logout]);

  const handleDeleteAccount = useCallback(() => {
    Alert.alert(
      'Delete Account',
      'This action is permanent and cannot be undone. All your data will be removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await axios.delete(`${config.apiUrl}/customer/account`, {
                headers: { Authorization: `Bearer ${token}` },
                timeout: config.requestTimeoutMs,
              });
              await logout();
            } catch {
              Alert.alert('Error', 'Failed to delete account');
            }
          },
        },
      ]
    );
  }, [token, logout]);

  // ─── Not Authenticated ────────────────────────────────────────────────

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.avatarSection}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>?</Text>
            </View>
            <Text style={styles.guestName}>Guest</Text>
            <Text style={styles.guestSubtitle}>Sign in to save your preferences</Text>
          </View>

          <Pressable
            style={styles.primaryBtn}
            onPress={() => router.push('/(customer)/login')}
          >
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => router.push('/(customer)/register')}
          >
            <Text style={styles.secondaryBtnText}>Create Account</Text>
          </Pressable>

          {/* Menu Items for guests */}
          <View style={styles.menuSection}>
            {['Help & Support', 'About'].map(label => (
              <Pressable key={label} style={styles.menuItem}>
                <Text style={styles.menuItemText}>{label}</Text>
                <Text style={styles.menuItemArrow}>{'\u203A'}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ─── Authenticated ────────────────────────────────────────────────────

  const tierColors: Record<string, string> = {
    bronze: '#cd7f32',
    silver: '#c0c0c0',
    gold: '#ffd700',
    platinum: '#e5e4e2',
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profile Header */}
        <View style={styles.avatarSection}>
          <View style={styles.avatarAuth}>
            <Text style={styles.avatarAuthText}>
              {customer?.name?.charAt(0)?.toUpperCase() || 'U'}
            </Text>
          </View>
          {editing ? (
            <View style={styles.editForm}>
              <TextInput
                style={styles.input}
                placeholder="Name"
                placeholderTextColor={theme.textMuted}
                value={editName}
                onChangeText={setEditName}
              />
              <TextInput
                style={styles.input}
                placeholder="Email"
                placeholderTextColor={theme.textMuted}
                value={editEmail}
                onChangeText={setEditEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Phone"
                placeholderTextColor={theme.textMuted}
                value={editPhone}
                onChangeText={setEditPhone}
                keyboardType="phone-pad"
              />
              <View style={styles.editActions}>
                <Pressable style={styles.cancelBtn} onPress={() => setEditing(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                  onPress={saveProfile}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.saveBtnText}>Save</Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <Text style={styles.profileName}>{customer?.name}</Text>
              <Text style={styles.profileEmail}>{customer?.email}</Text>
              {customer?.phone && <Text style={styles.profilePhone}>{customer.phone}</Text>}
              <Pressable style={styles.editBtn} onPress={startEditing}>
                <Text style={styles.editBtnText}>Edit Profile</Text>
              </Pressable>
            </>
          )}
        </View>

        {/* Loyalty Section */}
        {loyalty && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{'\u2B50'} Loyalty</Text>
            <View style={styles.loyaltyCard}>
              <View style={styles.loyaltyHeader}>
                <View>
                  <Text style={styles.loyaltyPoints}>{loyalty.points || 0}</Text>
                  <Text style={styles.loyaltyLabel}>Points</Text>
                </View>
                {loyalty.tier && (
                  <View style={[styles.tierBadge, { backgroundColor: (tierColors[loyalty.tier.toLowerCase()] || theme.accent) + '30' }]}>
                    <Text style={[styles.tierText, { color: tierColors[loyalty.tier.toLowerCase()] || theme.accent }]}>
                      {loyalty.tier}
                    </Text>
                  </View>
                )}
              </View>

              {/* Available Rewards */}
              {loyalty.rewards && loyalty.rewards.length > 0 && (
                <View style={styles.rewardsSection}>
                  <Text style={styles.rewardsTitle}>Available Rewards</Text>
                  {loyalty.rewards.map(reward => (
                    <View key={reward.id} style={styles.rewardRow}>
                      <Text style={styles.rewardName}>{reward.name}</Text>
                      <Text style={styles.rewardCost}>{reward.points_required} pts</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Points History */}
              {loyalty.history && loyalty.history.length > 0 && (
                <View style={styles.historySection}>
                  <Text style={styles.historyTitle}>Recent Activity</Text>
                  {loyalty.history.slice(0, 5).map(entry => (
                    <View key={entry.id} style={styles.historyRow}>
                      <View>
                        <Text style={styles.historyDesc}>{entry.description}</Text>
                        <Text style={styles.historyDate}>
                          {new Date(entry.created_at).toLocaleDateString()}
                        </Text>
                      </View>
                      <Text style={[styles.historyPoints, entry.points > 0 && { color: theme.success }]}>
                        {entry.points > 0 ? '+' : ''}{entry.points}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        )}

        {/* Saved Addresses */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{'\uD83D\uDCCD'} Saved Addresses</Text>
            <Pressable onPress={() => setShowAddAddress(!showAddAddress)}>
              <Text style={styles.addLink}>{showAddAddress ? 'Cancel' : '+ Add'}</Text>
            </Pressable>
          </View>

          {showAddAddress && (
            <View style={styles.addAddressForm}>
              <TextInput
                style={styles.input}
                placeholder="Label (e.g., Home, Work)"
                placeholderTextColor={theme.textMuted}
                value={newAddressLabel}
                onChangeText={setNewAddressLabel}
              />
              <TextInput
                style={styles.input}
                placeholder="Address"
                placeholderTextColor={theme.textMuted}
                value={newAddress}
                onChangeText={setNewAddress}
              />
              <Pressable style={styles.saveBtn} onPress={handleAddAddress}>
                <Text style={styles.saveBtnText}>Save Address</Text>
              </Pressable>
            </View>
          )}

          {addresses.length === 0 && !showAddAddress && (
            <Text style={styles.emptyText}>No saved addresses</Text>
          )}

          {addresses.map(addr => (
            <View key={addr.id} style={styles.addressCard}>
              <View style={styles.addressInfo}>
                <Text style={styles.addressLabel}>{addr.label}</Text>
                <Text style={styles.addressText}>{addr.address}</Text>
                {addr.is_default && (
                  <View style={styles.defaultBadge}>
                    <Text style={styles.defaultBadgeText}>Default</Text>
                  </View>
                )}
              </View>
              <Pressable onPress={() => handleDeleteAddress(addr.id)}>
                <Text style={styles.deleteLink}>{'\uD83D\uDDD1'}</Text>
              </Pressable>
            </View>
          ))}
        </View>

        {/* Favorites */}
        {favorites.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{'\u2764'} Favorites</Text>
            {favorites.map(fav => (
              <View key={fav.id} style={styles.favoriteItem}>
                <Text style={styles.favoriteName}>{fav.name}</Text>
                <Text style={styles.favoritePrice}>${Number(fav.price).toFixed(2)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Payment Methods Placeholder */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{'\uD83D\uDCB3'} Payment Methods</Text>
          <View style={styles.placeholderCard}>
            <Text style={styles.placeholderText}>Payment methods coming soon</Text>
          </View>
        </View>

        {/* Notification Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{'\uD83D\uDD14'} Notifications</Text>
          <View style={styles.toggleCard}>
            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>Order updates</Text>
              <Switch
                value={notifOrders}
                onValueChange={setNotifOrders}
                trackColor={{ false: theme.border, true: theme.accent + '80' }}
                thumbColor={notifOrders ? theme.accent : theme.textMuted}
              />
            </View>
            <View style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>Promotions</Text>
              <Switch
                value={notifPromos}
                onValueChange={setNotifPromos}
                trackColor={{ false: theme.border, true: theme.accent + '80' }}
                thumbColor={notifPromos ? theme.accent : theme.textMuted}
              />
            </View>
            <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.toggleLabel}>Loyalty rewards</Text>
              <Switch
                value={notifLoyalty}
                onValueChange={setNotifLoyalty}
                trackColor={{ false: theme.border, true: theme.accent + '80' }}
                thumbColor={notifLoyalty ? theme.accent : theme.textMuted}
              />
            </View>
          </View>
        </View>

        {/* Sign Out */}
        <Pressable style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutBtnText}>Sign Out</Text>
        </Pressable>

        {/* Delete Account */}
        <Pressable style={styles.deleteAccountBtn} onPress={handleDeleteAccount}>
          <Text style={styles.deleteAccountBtnText}>Delete Account</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  content: { padding: 16, paddingBottom: 60 },

  // Avatar
  avatarSection: { alignItems: 'center', marginBottom: 24, paddingTop: 12 },
  avatar: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: theme.surface,
    justifyContent: 'center', alignItems: 'center', marginBottom: 12,
    borderWidth: 2, borderColor: theme.border,
  },
  avatarText: { color: theme.textMuted, fontSize: 32 },
  avatarAuth: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: theme.accent,
    justifyContent: 'center', alignItems: 'center', marginBottom: 12,
  },
  avatarAuthText: { color: '#fff', fontSize: 32, fontWeight: '800' },

  guestName: { color: theme.text, fontSize: 22, fontWeight: '800' },
  guestSubtitle: { color: theme.textMuted, fontSize: 14, marginTop: 4 },

  profileName: { color: theme.text, fontSize: 22, fontWeight: '800' },
  profileEmail: { color: theme.textSecondary, fontSize: 14, marginTop: 4 },
  profilePhone: { color: theme.textMuted, fontSize: 13, marginTop: 2 },

  editBtn: {
    marginTop: 12, paddingHorizontal: 20, paddingVertical: 8,
    backgroundColor: theme.surface, borderRadius: 10, borderWidth: 1, borderColor: theme.border,
  },
  editBtnText: { color: theme.accent, fontSize: 14, fontWeight: '600' },

  // Edit Form
  editForm: { width: '100%', gap: 10, marginTop: 12 },
  input: {
    backgroundColor: theme.surface, borderRadius: 10, padding: 14,
    color: theme.text, fontSize: 15, borderWidth: 1, borderColor: theme.border,
  },
  editActions: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  cancelBtn: {
    paddingHorizontal: 20, paddingVertical: 10, backgroundColor: theme.surface,
    borderRadius: 10, borderWidth: 1, borderColor: theme.border,
  },
  cancelBtnText: { color: theme.textMuted, fontSize: 14, fontWeight: '600' },
  saveBtn: {
    paddingHorizontal: 24, paddingVertical: 10, backgroundColor: theme.accent,
    borderRadius: 10,
  },
  saveBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  // Buttons
  primaryBtn: {
    backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center', marginBottom: 10,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: theme.surface, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: theme.border,
  },
  secondaryBtnText: { color: theme.accent, fontSize: 16, fontWeight: '700' },

  // Menu Items (guest)
  menuSection: { borderRadius: 12, overflow: 'hidden' },
  menuItem: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: theme.surfaceLight, padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  menuItemText: { color: theme.text, fontSize: 15 },
  menuItemArrow: { color: theme.textMuted, fontSize: 20 },

  // Sections
  section: { marginBottom: 24 },
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10,
  },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '700', marginBottom: 10 },
  addLink: { color: theme.accent, fontSize: 14, fontWeight: '600' },

  // Loyalty
  loyaltyCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, padding: 18, borderWidth: 1, borderColor: theme.border,
  },
  loyaltyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  loyaltyPoints: { color: theme.accent, fontSize: 36, fontWeight: '800' },
  loyaltyLabel: { color: theme.textMuted, fontSize: 13 },
  tierBadge: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 10 },
  tierText: { fontSize: 14, fontWeight: '800', textTransform: 'capitalize' },

  rewardsSection: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border },
  rewardsTitle: { color: theme.text, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  rewardRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6,
  },
  rewardName: { color: theme.textSecondary, fontSize: 14 },
  rewardCost: { color: theme.accent, fontSize: 14, fontWeight: '600' },

  historySection: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border },
  historyTitle: { color: theme.text, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  historyRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6,
  },
  historyDesc: { color: theme.textSecondary, fontSize: 13 },
  historyDate: { color: theme.textMuted, fontSize: 11, marginTop: 2 },
  historyPoints: { color: theme.text, fontSize: 14, fontWeight: '700' },

  // Addresses
  addAddressForm: { gap: 10, marginBottom: 12 },
  emptyText: { color: theme.textMuted, fontSize: 14, fontStyle: 'italic' },
  addressCard: {
    flexDirection: 'row', backgroundColor: theme.surfaceLight, borderRadius: 12, padding: 14,
    marginBottom: 8, borderWidth: 1, borderColor: theme.border, alignItems: 'center',
  },
  addressInfo: { flex: 1 },
  addressLabel: { color: theme.text, fontSize: 14, fontWeight: '700' },
  addressText: { color: theme.textSecondary, fontSize: 13, marginTop: 2 },
  defaultBadge: {
    backgroundColor: theme.accent + '30', paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 6, alignSelf: 'flex-start', marginTop: 4,
  },
  defaultBadgeText: { color: theme.accent, fontSize: 10, fontWeight: '700' },
  deleteLink: { fontSize: 18, padding: 8 },

  // Favorites
  favoriteItem: {
    flexDirection: 'row', justifyContent: 'space-between',
    backgroundColor: theme.surfaceLight, borderRadius: 10, padding: 14, marginBottom: 6,
    borderWidth: 1, borderColor: theme.border,
  },
  favoriteName: { color: theme.text, fontSize: 14, fontWeight: '600' },
  favoritePrice: { color: theme.accent, fontSize: 14, fontWeight: '700' },

  // Placeholder
  placeholderCard: {
    backgroundColor: theme.surface, borderRadius: 12, padding: 24,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border, borderStyle: 'dashed',
  },
  placeholderText: { color: theme.textMuted, fontSize: 14 },

  // Toggles
  toggleCard: {
    backgroundColor: theme.surfaceLight, borderRadius: 14, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.border,
  },
  toggleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border,
  },
  toggleLabel: { color: theme.text, fontSize: 15 },

  // Logout
  logoutBtn: {
    backgroundColor: theme.surface, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center', borderWidth: 1, borderColor: theme.border, marginBottom: 12,
  },
  logoutBtnText: { color: theme.error, fontSize: 16, fontWeight: '700' },

  // Delete Account
  deleteAccountBtn: { paddingVertical: 12, alignItems: 'center' },
  deleteAccountBtnText: { color: theme.textMuted, fontSize: 13, textDecorationLine: 'underline' },
});
