import { Tabs } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { CustomerAuthProvider } from '@/contexts/CustomerAuthContext';
import { CartProvider, useCart } from '@/contexts/CustomerCartContext';

// ─── Theme ───────────────────────────────────────────────────────────────────

const THEME = {
  bg: '#0f0f23',
  surface: '#1a1a3e',
  accent: '#6c63ff',
  border: '#2a2a52',
  textMuted: '#8888aa',
};

// ─── Tab Icons ───────────────────────────────────────────────────────────────

const ICONS: Record<string, string> = {
  Menu: '\u2630',      // ☰
  Cart: '\uD83D\uDED2', // 🛒
  Orders: '\uD83D\uDCCB', // 📋
  Profile: '\uD83D\uDC64', // 👤
};

function TabIcon({ label, color, showBadge }: { label: string; color: string; showBadge?: number }) {
  return (
    <View style={styles.iconWrap}>
      <Text style={[styles.iconText, { color }]}>{ICONS[label] || '?'}</Text>
      {showBadge !== undefined && showBadge > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{showBadge > 99 ? '99+' : showBadge}</Text>
        </View>
      )}
    </View>
  );
}

function CartTabIcon({ color }: { color: string }) {
  const { itemCount } = useCart();
  return <TabIcon label="Cart" color={color} showBadge={itemCount} />;
}

// ─── Layout ──────────────────────────────────────────────────────────────────

function CustomerTabs() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: THEME.surface,
          borderTopColor: THEME.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 10,
          paddingTop: 6,
          elevation: 0,
          shadowOpacity: 0,
        },
        tabBarActiveTintColor: THEME.accent,
        tabBarInactiveTintColor: THEME.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.2,
        },
      }}
    >
      <Tabs.Screen
        name="menu"
        options={{
          title: 'Menu',
          tabBarIcon: ({ color }) => <TabIcon label="Menu" color={color} />,
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: 'Cart',
          tabBarIcon: ({ color }) => <CartTabIcon color={color} />,
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'Orders',
          tabBarIcon: ({ color }) => <TabIcon label="Orders" color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => <TabIcon label="Profile" color={color} />,
        }}
      />
      {/* Hidden screens accessible via navigation but not shown in tabs */}
      <Tabs.Screen name="track" options={{ href: null }} />
      <Tabs.Screen name="checkout" options={{ href: null }} />
      <Tabs.Screen name="login" options={{ href: null }} />
      <Tabs.Screen name="register" options={{ href: null }} />
      <Tabs.Screen name="group" options={{ href: null }} />
      <Tabs.Screen name="pay" options={{ href: null }} />
    </Tabs>
  );
}

export default function CustomerLayout() {
  return (
    <CustomerAuthProvider>
      <CartProvider>
        <CustomerTabs />
      </CartProvider>
    </CustomerAuthProvider>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconText: {
    fontSize: 18,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: '#ff4757',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
});
