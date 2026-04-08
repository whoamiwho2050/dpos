import React, { type ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { useIsTablet } from '@/lib/useDeviceType';
import { useTheme } from '@/lib/theme';
import { TabletSidebar, type STAFF_SIDEBAR_SECTIONS } from './TabletSidebar';

interface AdaptiveLayoutProps {
  children: ReactNode;
  sidebarSections: typeof STAFF_SIDEBAR_SECTIONS;
  userName?: string;
  userRole?: string;
  onLogout?: () => void;
  onLock?: () => void;
  badgeCounts?: Record<string, number>;
  routePrefix: string; // e.g. '/(staff)/' to extract active route
}

export function AdaptiveLayout({
  children,
  sidebarSections,
  userName,
  userRole,
  onLogout,
  onLock,
  badgeCounts,
  routePrefix,
}: AdaptiveLayoutProps) {
  const isTablet = useIsTablet();
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();

  if (!isTablet) {
    // Phone: just render children (Tabs with FloatingTabBar)
    return <>{children}</>;
  }

  // Extract active route name from pathname
  // e.g. "/(staff)/pos" → "pos", "/(staff)/menu" → "menu"
  const activeRoute = pathname.replace(routePrefix, '').split('/')[0] || '';

  const handleNavigate = (route: string) => {
    router.push(`${routePrefix}${route}` as any);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <TabletSidebar
        sections={sidebarSections}
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        userName={userName}
        userRole={userRole}
        onLogout={onLogout}
        onLock={onLock}
        badgeCounts={badgeCounts}
      />
      <View style={styles.content}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
  },
  content: {
    flex: 1,
  },
});
