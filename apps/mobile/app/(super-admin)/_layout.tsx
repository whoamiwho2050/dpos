import { Tabs } from 'expo-router';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
import { AdaptiveLayout } from '@/components/navigation/AdaptiveLayout';
import { SUPER_ADMIN_SIDEBAR_SECTIONS } from '@/components/navigation/TabletSidebar';
import { useIsTablet } from '@/lib/useDeviceType';
import { darkColors } from '@/lib/theme';
import type { IconName } from '@/components/ui/Icon';

const TAB_CONFIG: Record<string, { iconName: IconName; label: string }> = {
  index: { iconName: 'LayoutDashboard', label: 'Dashboard' },
  tenants: { iconName: 'Building2', label: 'Tenants' },
  billing: { iconName: 'CreditCard', label: 'Billing' },
  system: { iconName: 'Activity', label: 'System' },
  more: { iconName: 'MoreHorizontal', label: 'More' },
};

export default function SuperAdminLayout() {
  const isTablet = useIsTablet();

  return (
    <AdaptiveLayout
      sidebarSections={SUPER_ADMIN_SIDEBAR_SECTIONS}
      routePrefix="/(super-admin)/"
    >
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: isTablet
            ? { display: 'none' }
            : { position: 'absolute', elevation: 0, borderTopWidth: 0 },
        }}
        tabBar={isTablet ? () => null : (props) => <FloatingTabBar {...props} tabConfig={TAB_CONFIG} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
        <Tabs.Screen name="tenants" options={{ title: 'Tenants' }} />
        <Tabs.Screen name="billing" options={{ title: 'Billing' }} />
        <Tabs.Screen name="system" options={{ title: 'System' }} />
        <Tabs.Screen name="more" options={{ title: 'More' }} />
        {/* Hide sub-screens */}
        <Tabs.Screen name="features" options={{ href: null }} />
        <Tabs.Screen name="announcements" options={{ href: null }} />
        <Tabs.Screen name="support" options={{ href: null }} />
        <Tabs.Screen name="admins" options={{ href: null }} />
        <Tabs.Screen name="audit" options={{ href: null }} />
      </Tabs>
    </AdaptiveLayout>
  );
}
