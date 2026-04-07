import { Tabs } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { SA_COLORS } from '@/lib/superAdminTheme';

function TabIcon({ label, color, focused }: { label: string; color: string; focused: boolean }) {
  const icons: Record<string, string> = {
    Dashboard: 'D',
    Tenants: 'T',
    Billing: '$',
    System: 'S',
    More: '...',
  };

  return (
    <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
      <Text style={[styles.iconText, { color }]}>{icons[label] || '?'}</Text>
    </View>
  );
}

export default function SuperAdminLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: SA_COLORS.card,
          borderTopColor: SA_COLORS.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 4,
        },
        tabBarActiveTintColor: SA_COLORS.accent,
        tabBarInactiveTintColor: SA_COLORS.textSecondary,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon label="Dashboard" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="tenants"
        options={{
          title: 'Tenants',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon label="Tenants" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="billing"
        options={{
          title: 'Billing',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon label="Billing" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="system"
        options={{
          title: 'System',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon label="System" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon label="More" color={color} focused={focused} />
          ),
        }}
      />
      {/* Hide sub-screens from tab bar */}
      <Tabs.Screen name="features" options={{ href: null }} />
      <Tabs.Screen name="announcements" options={{ href: null }} />
      <Tabs.Screen name="support" options={{ href: null }} />
      <Tabs.Screen name="admins" options={{ href: null }} />
      <Tabs.Screen name="audit" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    width: 28,
    height: 28,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconContainerActive: {
    backgroundColor: SA_COLORS.accentMuted,
  },
  iconText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
});
