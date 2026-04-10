import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Share,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import * as api from '@/lib/api';

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [loyalty, setLoyalty] = useState<{ points_balance: number; lifetime_points: number } | null>(null);
  const [referral, setReferral] = useState<{ code: string | null; uses_count: number } | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const [loyaltyRes, referralRes] = await Promise.all([
        api.getLoyalty(),
        api.getReferral(),
      ]);
      setLoyalty(loyaltyRes);
      setReferral(referralRes);
    } catch {
      // silently fail
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchData().finally(() => setLoading(false));
    }, [fetchData])
  );

  const handleShareReferral = async () => {
    if (!referral?.code) return;
    try {
      await Share.share({
        message: `Join TKawa Marketplace and get amazing deals at local venues! Use my referral code: ${referral.code}`,
      });
    } catch {
      // share cancelled
    }
  };

  const handleLogout = () => {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: logout },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {/* Profile Header */}
      <View style={styles.profileHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.name ? user.name[0].toUpperCase() : user?.email?.[0].toUpperCase() || '?'}
          </Text>
        </View>
        <Text style={styles.name}>{user?.name || 'Set your name'}</Text>
        <Text style={styles.email}>{user?.email}</Text>
        {user?.phone && <Text style={styles.phone}>{user.phone}</Text>}
      </View>

      {/* Loyalty Points */}
      <View style={styles.loyaltyCard}>
        <View style={styles.loyaltyRow}>
          <View style={styles.loyaltyItem}>
            <Text style={styles.loyaltyValue}>{loyalty?.points_balance ?? 0}</Text>
            <Text style={styles.loyaltyLabel}>Points Balance</Text>
          </View>
          <View style={styles.loyaltyDivider} />
          <View style={styles.loyaltyItem}>
            <Text style={styles.loyaltyValue}>{loyalty?.lifetime_points ?? 0}</Text>
            <Text style={styles.loyaltyLabel}>Lifetime Points</Text>
          </View>
        </View>
      </View>

      {/* Referral Code */}
      {referral?.code && (
        <View style={styles.referralCard}>
          <Text style={styles.referralTitle}>Your Referral Code</Text>
          <Text style={styles.referralCode}>{referral.code}</Text>
          <Text style={styles.referralUses}>{referral.uses_count} referrals</Text>
          <Pressable style={styles.shareButton} onPress={handleShareReferral}>
            <Text style={styles.shareButtonText}>Share Code</Text>
          </Pressable>
        </View>
      )}

      {/* Menu Items */}
      <View style={styles.menuSection}>
        <Pressable style={styles.menuItem} onPress={() => router.push('/orders')}>
          <Text style={styles.menuItemText}>Order History</Text>
          <Text style={styles.menuItemArrow}>{'>'}</Text>
        </Pressable>

        <Pressable style={styles.menuItem} onPress={() => router.push('/notifications')}>
          <Text style={styles.menuItemText}>Notifications</Text>
          <Text style={styles.menuItemArrow}>{'>'}</Text>
        </Pressable>

        <Pressable style={styles.menuItem} onPress={() => router.push('/(tabs)/my-deals')}>
          <Text style={styles.menuItemText}>My Deals</Text>
          <Text style={styles.menuItemArrow}>{'>'}</Text>
        </Pressable>

        <Pressable style={styles.menuItem} onPress={() => router.push('/(tabs)/wallet')}>
          <Text style={styles.menuItemText}>Wallet</Text>
          <Text style={styles.menuItemArrow}>{'>'}</Text>
        </Pressable>
      </View>

      {/* Settings */}
      <View style={styles.menuSection}>
        <Text style={styles.menuSectionTitle}>Settings</Text>

        <Pressable
          style={styles.menuItem}
          onPress={() =>
            Alert.alert('Edit Profile', 'Profile editing would open here in production.')
          }
        >
          <Text style={styles.menuItemText}>Edit Profile</Text>
          <Text style={styles.menuItemArrow}>{'>'}</Text>
        </Pressable>

        <Pressable
          style={styles.menuItem}
          onPress={() =>
            Alert.alert('Notification Settings', 'Notification preferences would open here.')
          }
        >
          <Text style={styles.menuItemText}>Notification Preferences</Text>
          <Text style={styles.menuItemArrow}>{'>'}</Text>
        </Pressable>
      </View>

      {/* Logout */}
      <Pressable style={styles.logoutButton} onPress={handleLogout}>
        <Text style={styles.logoutText}>Log Out</Text>
      </Pressable>

      <Text style={styles.version}>TKawa Marketplace v1.0.0</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8fa',
  },
  scrollContent: {
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f8fa',
  },
  profileHeader: {
    alignItems: 'center',
    paddingVertical: 24,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FF6B35',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
  },
  name: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  email: {
    fontSize: 14,
    color: '#888',
    marginTop: 2,
  },
  phone: {
    fontSize: 14,
    color: '#888',
    marginTop: 1,
  },
  loyaltyCard: {
    margin: 16,
    padding: 20,
    backgroundColor: '#1a1a2e',
    borderRadius: 14,
  },
  loyaltyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  loyaltyItem: {
    flex: 1,
    alignItems: 'center',
  },
  loyaltyDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#333',
  },
  loyaltyValue: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FF6B35',
  },
  loyaltyLabel: {
    fontSize: 12,
    color: '#aaa',
    marginTop: 2,
  },
  referralCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 20,
    backgroundColor: '#FFF0E8',
    borderRadius: 14,
    alignItems: 'center',
  },
  referralTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#888',
    marginBottom: 6,
  },
  referralCode: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FF6B35',
    letterSpacing: 4,
  },
  referralUses: {
    fontSize: 13,
    color: '#888',
    marginTop: 4,
  },
  shareButton: {
    marginTop: 12,
    backgroundColor: '#FF6B35',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  shareButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  menuSection: {
    backgroundColor: '#fff',
    marginBottom: 16,
    paddingVertical: 4,
  },
  menuSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#aaa',
    textTransform: 'uppercase',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  menuItemText: {
    fontSize: 15,
    color: '#1a1a2e',
  },
  menuItemArrow: {
    fontSize: 16,
    color: '#ccc',
  },
  logoutButton: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#fff',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e74c3c',
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#e74c3c',
  },
  version: {
    textAlign: 'center',
    fontSize: 12,
    color: '#ccc',
    marginTop: 20,
  },
});
