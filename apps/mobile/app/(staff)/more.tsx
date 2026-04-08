import React from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemePreference, typography, spacing, radius, type ThemePreference } from '@/lib/theme';
import { Icon } from '@/components/ui/Icon';

interface MoreItem {
  label: string;
  icon: string;
  route: string;
  color: string;
  category: string;
}

const MORE_ITEMS: MoreItem[] = [
  // Menu & Products
  { label: 'Menu', icon: 'M', route: '/(staff)/menu', color: '#6c63ff', category: 'Products' },
  { label: 'Modifiers', icon: 'Mo', route: '/(staff)/modifiers', color: '#7c73ff', category: 'Products' },
  { label: 'Recipes', icon: 'Re', route: '/(staff)/recipes', color: '#8c83ff', category: 'Products' },

  // Inventory & Stock
  { label: 'Inventory', icon: 'In', route: '/(staff)/inventory', color: '#00c853', category: 'Stock' },
  { label: 'Purchasing', icon: 'Pu', route: '/(staff)/purchasing', color: '#00b848', category: 'Stock' },
  { label: 'Suppliers', icon: 'Su', route: '/(staff)/suppliers', color: '#00a83d', category: 'Stock' },
  { label: 'Stock Txns', icon: 'Tx', route: '/(staff)/stock-transactions', color: '#009832', category: 'Stock' },

  // Kitchen
  { label: 'Kitchen', icon: 'Ki', route: '/(staff)/kitchen', color: '#ffa726', category: 'Kitchen' },
  { label: 'Prep Lists', icon: 'Pr', route: '/(staff)/prep', color: '#ff9800', category: 'Kitchen' },
  { label: 'Checklists', icon: 'Ch', route: '/(staff)/checklists', color: '#ff8f00', category: 'Kitchen' },
  { label: 'Kitchen Items', icon: 'KI', route: '/(staff)/kitchen-items', color: '#ff7700', category: 'Kitchen' },
  { label: 'Waste Log', icon: 'Wa', route: '/(staff)/waste-log', color: '#e65100', category: 'Kitchen' },

  // Customers & Marketing
  { label: 'Customers', icon: 'Cu', route: '/(staff)/customers', color: '#e040fb', category: 'CRM' },
  { label: 'Loyalty', icon: 'Lo', route: '/(staff)/loyalty', color: '#d500f9', category: 'CRM' },
  { label: 'Gift Cards', icon: 'GC', route: '/(staff)/gift-cards', color: '#aa00ff', category: 'CRM' },
  { label: 'Campaigns', icon: 'Ca', route: '/(staff)/campaigns', color: '#7c4dff', category: 'CRM' },

  // Staff & Operations
  { label: 'Staff', icon: 'St', route: '/(staff)/staff', color: '#26c6da', category: 'Ops' },
  { label: 'Shifts', icon: 'Sh', route: '/(staff)/shifts', color: '#00bcd4', category: 'Ops' },
  { label: 'Deliveries', icon: 'De', route: '/(staff)/deliveries', color: '#0097a7', category: 'Ops' },

  // Finance
  { label: 'Invoices', icon: 'Iv', route: '/(staff)/invoices', color: '#ffca28', category: 'Finance' },
  { label: 'Reports', icon: 'Rp', route: '/(staff)/reports', color: '#ffc107', category: 'Finance' },

  // System
  { label: 'Settings', icon: 'Se', route: '/(staff)/settings', color: '#78909c', category: 'System' },
  { label: 'Printers', icon: 'Pt', route: '/(staff)/printers', color: '#607d8b', category: 'System' },
  { label: 'Terminals', icon: 'Te', route: '/(staff)/terminals', color: '#546e7a', category: 'System' },
  { label: 'Audit Logs', icon: 'Au', route: '/(staff)/audit-logs', color: '#455a64', category: 'System' },
  { label: 'Marketplace', icon: 'Mk', route: '/(staff)/marketplace-settings', color: '#37474f', category: 'System' },

  // Advanced
  { label: 'Backup', icon: 'Bk', route: '/(staff)/backup-restore', color: '#5c6bc0', category: 'Advanced' },
  { label: 'Support', icon: 'Sp', route: '/(staff)/support', color: '#42a5f5', category: 'Advanced' },
  { label: 'API Keys', icon: 'AK', route: '/(staff)/api-management', color: '#66bb6a', category: 'Advanced' },
];

const THEME_OPTIONS: Array<{ key: ThemePreference; label: string; icon: string }> = [
  { key: 'light', label: 'Light', icon: '☀' },
  { key: 'dark', label: 'Dark', icon: '🌙' },
  { key: 'system', label: 'System', icon: '⚙' },
];

export default function MoreScreen() {
  const router = useRouter();
  const { user, logout, lockScreen } = useAuth();
  const theme = useTheme();
  const { preference, setPreference } = useThemePreference();

  const categories = [...new Set(MORE_ITEMS.map((item) => item.category))];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* User Info */}
        <View style={[styles.userCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
            <Text style={[styles.avatarText, { color: theme.background }]}>
              {user?.full_name?.charAt(0) || user?.username?.charAt(0) || '?'}
            </Text>
          </View>
          <View style={styles.userInfo}>
            <Text style={[styles.userName, { color: theme.text }]}>
              {user?.full_name || user?.username}
            </Text>
            <Text style={[styles.userRole, { color: theme.textMuted }]}>{user?.role}</Text>
          </View>
          <View style={styles.userActions}>
            <Pressable style={[styles.lockButton, { backgroundColor: theme.surfaceLight }]} onPress={lockScreen}>
              <Text style={[styles.lockButtonText, { color: theme.warning }]}>Lock</Text>
            </Pressable>
            <Pressable style={[styles.logoutButton, { backgroundColor: theme.surfaceLight }]} onPress={logout}>
              <Text style={[styles.logoutButtonText, { color: theme.error }]}>Logout</Text>
            </Pressable>
          </View>
        </View>

        {/* Theme Toggle */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>Appearance</Text>
          <View style={[styles.themeRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {THEME_OPTIONS.map((opt) => (
              <Pressable
                key={opt.key}
                style={[
                  styles.themeOption,
                  { borderColor: theme.border },
                  preference === opt.key && { backgroundColor: theme.accentBg, borderColor: theme.accent },
                ]}
                onPress={() => setPreference(opt.key)}
              >
                <Text style={{ fontSize: 18 }}>{opt.icon}</Text>
                <Text style={[
                  styles.themeOptionLabel,
                  { color: preference === opt.key ? theme.accent : theme.textSecondary },
                ]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Feature Grid by Category */}
        {categories.map((category) => (
          <View key={category} style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{category}</Text>
            <View style={styles.grid}>
              {MORE_ITEMS.filter((item) => item.category === category).map(
                (item) => (
                  <Pressable
                    key={item.label}
                    style={({ pressed }) => [
                      styles.tile,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                      pressed && { opacity: 0.7, borderColor: theme.accent },
                    ]}
                    onPress={() => router.push(item.route as any)}
                  >
                    <View
                      style={[
                        styles.tileIcon,
                        { backgroundColor: item.color + '22' },
                      ]}
                    >
                      <Text style={[styles.tileIconText, { color: item.color }]}>
                        {item.icon}
                      </Text>
                    </View>
                    <Text style={[styles.tileLabel, { color: theme.text }]}>{item.label}</Text>
                  </Pressable>
                )
              )}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09090b',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#6c63ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
  },
  userName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  userRole: {
    color: '#8888aa',
    fontSize: 13,
    textTransform: 'capitalize',
  },
  userActions: {
    flexDirection: 'row',
    gap: 8,
  },
  lockButton: {
    backgroundColor: '#2d2d44',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  lockButtonText: {
    color: '#ffa726',
    fontSize: 12,
    fontWeight: '600',
  },
  logoutButton: {
    backgroundColor: '#2d2d44',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  logoutButtonText: {
    color: '#ef5350',
    fontSize: 12,
    fontWeight: '600',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    color: '#8888aa',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    width: '31%',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
  },
  tilePressed: {
    opacity: 0.7,
    borderColor: '#6c63ff',
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  tileIconText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  tileLabel: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
  },
  themeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  themeOptionLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
});
