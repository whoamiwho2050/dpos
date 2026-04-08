import { Tabs } from 'expo-router';
import { CustomerAuthProvider } from '@/contexts/CustomerAuthContext';
import { CartProvider, useCart } from '@/contexts/CustomerCartContext';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
import { AdaptiveLayout } from '@/components/navigation/AdaptiveLayout';
import { CUSTOMER_SIDEBAR_SECTIONS } from '@/components/navigation/TabletSidebar';
import { ThemeModeContext, useTheme } from '@/lib/theme';
import { useIsTablet } from '@/lib/useDeviceType';
import type { IconName } from '@/components/ui/Icon';

const TAB_CONFIG: Record<string, { iconName: IconName; label: string }> = {
  menu: { iconName: 'UtensilsCrossed', label: 'Menu' },
  cart: { iconName: 'ShoppingCart', label: 'Cart' },
  history: { iconName: 'Clock', label: 'Orders' },
  profile: { iconName: 'User', label: 'Profile' },
};

function CustomerTabs() {
  const { itemCount } = useCart();
  const isTablet = useIsTablet();

  const badgeCounts: Record<string, number> = {
    cart: itemCount,
  };

  return (
    <AdaptiveLayout
      sidebarSections={CUSTOMER_SIDEBAR_SECTIONS}
      badgeCounts={badgeCounts}
      routePrefix="/(customer)/"
    >
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: isTablet
            ? { display: 'none' }
            : { position: 'absolute', elevation: 0, borderTopWidth: 0 },
        }}
        tabBar={isTablet ? () => null : (props) => (
          <FloatingTabBar {...props} tabConfig={TAB_CONFIG} badgeCounts={badgeCounts} />
        )}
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
    </AdaptiveLayout>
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
