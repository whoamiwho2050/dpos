import React from 'react';
import {
  View, Text, ScrollView, StyleSheet, SafeAreaView, Pressable,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SA_COLORS } from '@/lib/superAdminTheme';

interface MenuItem {
  label: string;
  description: string;
  icon: string;
  route: string;
  color: string;
}

const MENU_ITEMS: MenuItem[] = [
  {
    label: 'Feature Flags',
    description: 'Manage features per plan and tenant overrides',
    icon: 'F',
    route: '/(super-admin)/features',
    color: SA_COLORS.accent,
  },
  {
    label: 'Announcements',
    description: 'Send platform-wide announcements',
    icon: 'A',
    route: '/(super-admin)/announcements',
    color: SA_COLORS.warning,
  },
  {
    label: 'Support Tickets',
    description: 'View and respond to tenant support requests',
    icon: 'S',
    route: '/(super-admin)/support',
    color: SA_COLORS.success,
  },
  {
    label: 'Admin Management',
    description: 'Manage super admin accounts and access',
    icon: 'U',
    route: '/(super-admin)/admins',
    color: '#bc8cff',
  },
  {
    label: 'Audit Log',
    description: 'View platform activity and admin actions',
    icon: 'L',
    route: '/(super-admin)/audit',
    color: SA_COLORS.textSecondary,
  },
];

export default function MoreScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.screenTitle}>More</Text>
        <Text style={styles.screenSub}>Platform management tools</Text>

        {MENU_ITEMS.map(item => (
          <Pressable
            key={item.route}
            style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: SA_COLORS.cardHover }]}
            onPress={() => router.push(item.route as any)}
          >
            <View style={[styles.menuIcon, { backgroundColor: item.color + '22' }]}>
              <Text style={[styles.menuIconText, { color: item.color }]}>{item.icon}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Text style={styles.menuDesc}>{item.description}</Text>
            </View>
            <Text style={styles.chevron}>{'>'}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  scrollContent: { padding: 16, paddingBottom: 40 },
  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2, marginBottom: 20 },

  menuItem: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 16, marginBottom: 8,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  menuIcon: {
    width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center',
  },
  menuIconText: { fontSize: 18, fontWeight: 'bold' },
  menuLabel: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700' },
  menuDesc: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  chevron: { color: SA_COLORS.textSecondary, fontSize: 18 },
});
