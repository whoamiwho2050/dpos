import { Tabs } from 'expo-router';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
import { AdaptiveLayout } from '@/components/navigation/AdaptiveLayout';
import { STAFF_SIDEBAR_SECTIONS } from '@/components/navigation/TabletSidebar';
import { useIsTablet } from '@/lib/useDeviceType';
import { useAuth } from '@/contexts/AuthContext';
import { darkColors } from '@/lib/theme';
import type { IconName } from '@/components/ui/Icon';

const TAB_CONFIG: Record<string, { iconName: IconName; label: string }> = {
  pos: { iconName: 'Monitor', label: 'POS' },
  orders: { iconName: 'ClipboardList', label: 'Orders' },
  tables: { iconName: 'LayoutGrid', label: 'Tables' },
  dashboard: { iconName: 'TrendingUp', label: 'Dashboard' },
  more: { iconName: 'MoreHorizontal', label: 'More' },
};

export default function StaffLayout() {
  const isTablet = useIsTablet();
  const { user, logout, lockScreen } = useAuth();

  const tabs = (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: isTablet
          ? { display: 'none' }
          : { position: 'absolute', elevation: 0, borderTopWidth: 0 },
      }}
      tabBar={isTablet ? () => null : (props) => <FloatingTabBar {...props} tabConfig={TAB_CONFIG} />}
    >
      <Tabs.Screen name="pos" options={{ title: 'POS' }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders' }} />
      <Tabs.Screen name="tables" options={{ title: 'Tables' }} />
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
      {/* Hide sub-screens from tab bar */}
      <Tabs.Screen name="menu" options={{ href: null }} />
      <Tabs.Screen name="inventory" options={{ href: null }} />
      <Tabs.Screen name="customers" options={{ href: null }} />
      <Tabs.Screen name="staff" options={{ href: null }} />
      <Tabs.Screen name="kitchen" options={{ href: null }} />
      <Tabs.Screen name="reports" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="shifts" options={{ href: null }} />
      <Tabs.Screen name="deliveries" options={{ href: null }} />
      <Tabs.Screen name="gift-cards" options={{ href: null }} />
      <Tabs.Screen name="purchasing" options={{ href: null }} />
      <Tabs.Screen name="suppliers" options={{ href: null }} />
      <Tabs.Screen name="loyalty" options={{ href: null }} />
      <Tabs.Screen name="invoices" options={{ href: null }} />
      <Tabs.Screen name="checklists" options={{ href: null }} />
      <Tabs.Screen name="prep" options={{ href: null }} />
      <Tabs.Screen name="recipes" options={{ href: null }} />
      <Tabs.Screen name="printers" options={{ href: null }} />
      <Tabs.Screen name="terminals" options={{ href: null }} />
      <Tabs.Screen name="audit-logs" options={{ href: null }} />
      <Tabs.Screen name="campaigns" options={{ href: null }} />
      <Tabs.Screen name="marketplace-settings" options={{ href: null }} />
      <Tabs.Screen name="modifiers" options={{ href: null }} />
      <Tabs.Screen name="kitchen-items" options={{ href: null }} />
      <Tabs.Screen name="waste-log" options={{ href: null }} />
      <Tabs.Screen name="stock-transactions" options={{ href: null }} />
      <Tabs.Screen name="backup-restore" options={{ href: null }} />
      <Tabs.Screen name="support" options={{ href: null }} />
      <Tabs.Screen name="api-management" options={{ href: null }} />
    </Tabs>
  );

  return (
    <AdaptiveLayout
      sidebarSections={STAFF_SIDEBAR_SECTIONS}
      userName={user?.full_name || user?.username}
      userRole={user?.role}
      onLogout={logout}
      onLock={lockScreen}
      routePrefix="/(staff)/"
    >
      {tabs}
    </AdaptiveLayout>
  );
}
