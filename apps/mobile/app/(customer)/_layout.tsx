import { Tabs } from 'expo-router';
import { CustomerAuthProvider } from '@/contexts/CustomerAuthContext';
import { CartProvider, useCart } from '@/contexts/CustomerCartContext';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
import { ThemeModeContext, useTheme } from '@/lib/theme';
import type { IconName } from '@/components/ui/Icon';

const TAB_CONFIG: Record<string, { iconName: IconName; label: string }> = {
  menu: { iconName: 'UtensilsCrossed', label: 'Menu' },
  cart: { iconName: 'ShoppingCart', label: 'Cart' },
  history: { iconName: 'Clock', label: 'Orders' },
  profile: { iconName: 'User', label: 'Profile' },
};

function CustomerTabs() {
  const { itemCount } = useCart();
  const theme = useTheme();

  const badgeCounts: Record<string, number> = {
    cart: itemCount,
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { position: 'absolute', elevation: 0, borderTopWidth: 0 },
      }}
      tabBar={(props) => (
        <FloatingTabBar {...props} tabConfig={TAB_CONFIG} badgeCounts={badgeCounts} />
      )}
      sceneContainerStyle={{ backgroundColor: theme.background }}
    >
      <Tabs.Screen name="menu" options={{ title: 'Menu' }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart' }} />
      <Tabs.Screen name="history" options={{ title: 'Orders' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      {/* Hidden screens */}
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
    <ThemeModeContext.Provider value="adaptive">
      <CustomerAuthProvider>
        <CartProvider>
          <CustomerTabs />
        </CartProvider>
      </CustomerAuthProvider>
    </ThemeModeContext.Provider>
  );
}
