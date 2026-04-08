import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme, useIsDark, typography, spacing, radius, glassBlur } from '@/lib/theme';
import { useScreenWidth } from '@/lib/useDeviceType';
import { Icon, type IconName } from '@/components/ui/Icon';

// ─── Nav Configuration ──────────────────────────────────────────────────────

interface NavItem {
  route: string;
  icon: IconName;
  label: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export const STAFF_SIDEBAR_SECTIONS: NavSection[] = [
  {
    title: 'Main',
    items: [
      { route: 'pos', icon: 'Monitor', label: 'POS' },
      { route: 'orders', icon: 'ClipboardList', label: 'Orders' },
      { route: 'tables', icon: 'LayoutGrid', label: 'Tables' },
      { route: 'dashboard', icon: 'TrendingUp', label: 'Dashboard' },
    ],
  },
  {
    title: 'Management',
    items: [
      { route: 'menu', icon: 'UtensilsCrossed', label: 'Menu' },
      { route: 'inventory', icon: 'Package', label: 'Inventory' },
      { route: 'kitchen', icon: 'ChefHat', label: 'Kitchen' },
      { route: 'staff', icon: 'Users', label: 'Staff' },
    ],
  },
  {
    title: 'CRM',
    items: [
      { route: 'customers', icon: 'UserRound', label: 'Customers' },
      { route: 'loyalty', icon: 'Heart', label: 'Loyalty' },
      { route: 'gift-cards', icon: 'Gift', label: 'Gift Cards' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { route: 'invoices', icon: 'Receipt', label: 'Invoices' },
      { route: 'reports', icon: 'BarChart3', label: 'Reports' },
    ],
  },
  {
    title: 'System',
    items: [
      { route: 'settings', icon: 'Settings', label: 'Settings' },
      { route: 'printers', icon: 'Printer', label: 'Printers' },
    ],
  },
];

export const CUSTOMER_SIDEBAR_SECTIONS: NavSection[] = [
  {
    title: 'Main',
    items: [
      { route: 'menu', icon: 'UtensilsCrossed', label: 'Menu' },
      { route: 'cart', icon: 'ShoppingCart', label: 'Cart' },
      { route: 'history', icon: 'Clock', label: 'Orders' },
      { route: 'profile', icon: 'User', label: 'Profile' },
    ],
  },
];

export const SUPER_ADMIN_SIDEBAR_SECTIONS: NavSection[] = [
  {
    title: 'Main',
    items: [
      { route: 'index', icon: 'LayoutDashboard', label: 'Dashboard' },
      { route: 'tenants', icon: 'Building2', label: 'Tenants' },
      { route: 'billing', icon: 'CreditCard', label: 'Billing' },
      { route: 'system', icon: 'Activity', label: 'System' },
    ],
  },
];

// ─── Component ──────────────────────────────────────────────────────────────

interface TabletSidebarProps {
  sections: NavSection[];
  activeRoute: string;
  onNavigate: (route: string) => void;
  userName?: string;
  userRole?: string;
  onLogout?: () => void;
  onLock?: () => void;
  badgeCounts?: Record<string, number>;
}

const COLLAPSED_WIDTH = 68;
const EXPANDED_WIDTH = 240;

export function TabletSidebar({
  sections,
  activeRoute,
  onNavigate,
  userName,
  userRole,
  onLogout,
  onLock,
  badgeCounts,
}: TabletSidebarProps) {
  const theme = useTheme();
  const isDark = useIsDark();
  const screenWidth = useScreenWidth();

  // Auto-expand on large screens (iPad Pro 12.9"+)
  const [expanded, setExpanded] = useState(screenWidth >= 1200);
  const width = expanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH;

  const content = (
    <View style={[styles.inner, { width }]}>
      {/* Header */}
      <View style={styles.header}>
        {expanded ? (
          <View style={styles.headerExpanded}>
            <Text style={[styles.brandText, { color: theme.accent }]}>tkawa POS</Text>
            <Pressable onPress={() => setExpanded(false)} hitSlop={8}>
              <Icon name="PanelLeftClose" size={18} color={theme.textMuted} />
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setExpanded(true)} style={styles.headerCollapsed} hitSlop={8}>
            <Text style={[styles.brandLetter, { color: theme.accent }]}>T</Text>
          </Pressable>
        )}
      </View>

      {/* Nav Items */}
      <ScrollView style={styles.navScroll} showsVerticalScrollIndicator={false}>
        {sections.map((section, sIdx) => (
          <View key={section.title}>
            {/* Section divider (skip first) */}
            {sIdx > 0 && <View style={[styles.divider, { backgroundColor: theme.border }]} />}

            {/* Section title (expanded only) */}
            {expanded && (
              <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
                {section.title}
              </Text>
            )}

            {section.items.map((item) => {
              const isActive = activeRoute === item.route;
              const badge = badgeCounts?.[item.route] ?? 0;

              return (
                <Pressable
                  key={item.route}
                  onPress={() => onNavigate(item.route)}
                  style={[
                    expanded ? styles.navItemExpanded : styles.navItemCollapsed,
                    isActive && { backgroundColor: theme.accentBg },
                  ]}
                >
                  <View style={styles.iconWrap}>
                    <Icon
                      name={item.icon}
                      size={20}
                      color={isActive ? theme.accent : theme.textMuted}
                    />
                    {badge > 0 && (
                      <View style={[styles.badge, { backgroundColor: theme.error }]}>
                        <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
                      </View>
                    )}
                  </View>
                  {expanded && (
                    <Text
                      style={[
                        styles.navLabel,
                        { color: isActive ? theme.accent : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {/* Footer — User Profile */}
      <View style={[styles.footer, { borderTopColor: theme.border }]}>
        {expanded ? (
          <View style={styles.userExpanded}>
            <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
              <Text style={[styles.avatarText, { color: theme.background }]}>
                {userName?.charAt(0) || '?'}
              </Text>
            </View>
            <View style={styles.userInfo}>
              <Text style={[styles.userName, { color: theme.text }]} numberOfLines={1}>
                {userName || 'Staff'}
              </Text>
              <Text style={[styles.userRole, { color: theme.textMuted }]} numberOfLines={1}>
                {userRole || ''}
              </Text>
            </View>
            <View style={styles.userActions}>
              {onLock && (
                <Pressable onPress={onLock} hitSlop={8}>
                  <Icon name="Lock" size={16} color={theme.warning} />
                </Pressable>
              )}
              {onLogout && (
                <Pressable onPress={onLogout} hitSlop={8}>
                  <Icon name="LogOut" size={16} color={theme.error} />
                </Pressable>
              )}
            </View>
          </View>
        ) : (
          <Pressable onPress={() => setExpanded(true)}>
            <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
              <Text style={[styles.avatarText, { color: theme.background }]}>
                {userName?.charAt(0) || '?'}
              </Text>
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );

  const containerStyle = [styles.container, { width, borderRightColor: theme.glassBorder }];

  if (Platform.OS === 'ios') {
    return (
      <BlurView intensity={glassBlur} tint={isDark ? 'dark' : 'light'} style={containerStyle}>
        {content}
      </BlurView>
    );
  }

  return (
    <View
      style={[
        containerStyle,
        { backgroundColor: isDark ? 'rgba(24,24,27,0.95)' : 'rgba(255,255,255,0.92)' },
      ]}
    >
      {content}
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    borderRightWidth: 1,
    height: '100%',
  },
  inner: {
    flex: 1,
  },
  header: {
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  headerExpanded: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  headerCollapsed: {
    alignItems: 'center',
  },
  brandText: {
    fontSize: 18,
    fontWeight: '800',
  },
  brandLetter: {
    fontSize: 22,
    fontWeight: '800',
  },
  navScroll: {
    flex: 1,
    paddingHorizontal: 8,
  },
  divider: {
    height: 1,
    marginVertical: 8,
    marginHorizontal: 4,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
  },
  navItemExpanded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 2,
  },
  navItemCollapsed: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: 12,
    alignSelf: 'center',
    marginBottom: 4,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  footer: {
    borderTopWidth: 1,
    padding: 12,
  },
  userExpanded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 13,
    fontWeight: '600',
  },
  userRole: {
    fontSize: 11,
    textTransform: 'capitalize',
  },
  userActions: {
    flexDirection: 'row',
    gap: 12,
  },
});
