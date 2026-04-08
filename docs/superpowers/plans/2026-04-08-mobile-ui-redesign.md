# Mobile UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current monotonous dark purple theme, single-letter icons, and per-screen color definitions with a unified design system featuring refined dark zinc theme, Lucide icons, glassmorphic components, and floating tab bar.

**Architecture:** Foundation-first — build shared theme system and reusable UI components first, then update layout files with the floating tab bar, then migrate individual screens to use the new system. Each task is independently testable.

**Tech Stack:** Expo 52, React Native 0.76, TypeScript, expo-blur, lucide-react-native, expo-router

---

### Task 1: Install Dependencies

**Files:**
- Modify: `apps/mobile/package.json`

- [ ] **Step 1: Install lucide-react-native and expo-blur**

Run from the repo root:

```bash
cd apps/mobile && npx expo install lucide-react-native expo-blur
```

`react-native-svg` is already installed (required peer dep for lucide).

- [ ] **Step 2: Verify installation**

Run:

```bash
cd apps/mobile && npx expo doctor
```

Expected: No critical errors. `lucide-react-native` and `expo-blur` should appear in `package.json` dependencies.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/package.json package-lock.json
git commit -m "chore: add lucide-react-native and expo-blur dependencies"
```

---

### Task 2: Create Theme System

**Files:**
- Create: `apps/mobile/lib/theme.ts`

- [ ] **Step 1: Create the theme file**

```typescript
import { useColorScheme } from 'react-native';
import { createContext, useContext } from 'react';

// ─── Color Themes ────────────────────────────────────────────────────────────

export const darkColors = {
  background: '#09090b',
  surface: '#18181b',
  surfaceLight: '#27272a',
  border: '#27272a',
  borderLight: '#3f3f46',

  text: '#fafafa',
  textSecondary: '#a1a1aa',
  textMuted: '#71717a',

  accent: '#a78bfa',
  accentLight: '#c4b5fd',
  accentBg: 'rgba(167,139,250,0.15)',

  success: '#34d399',
  successBg: 'rgba(52,211,153,0.15)',
  warning: '#fbbf24',
  warningBg: 'rgba(251,191,36,0.15)',
  error: '#f87171',
  errorBg: 'rgba(248,113,113,0.15)',
  info: '#60a5fa',
  infoBg: 'rgba(96,165,250,0.15)',

  orderDineIn: '#a78bfa',
  orderTakeaway: '#fbbf24',
  orderDelivery: '#34d399',

  glassBg: 'rgba(255,255,255,0.05)',
  glassBorder: 'rgba(255,255,255,0.08)',
} as const;

export const lightColors = {
  background: '#fafafa',
  surface: '#ffffff',
  surfaceLight: '#f4f4f5',
  border: '#e4e4e7',
  borderLight: '#d4d4d8',

  text: '#09090b',
  textSecondary: '#52525b',
  textMuted: '#a1a1aa',

  accent: '#7c3aed',
  accentLight: '#a78bfa',
  accentBg: 'rgba(124,58,237,0.08)',

  success: '#16a34a',
  successBg: 'rgba(22,163,74,0.08)',
  warning: '#d97706',
  warningBg: 'rgba(217,119,6,0.08)',
  error: '#dc2626',
  errorBg: 'rgba(220,38,38,0.08)',
  info: '#2563eb',
  infoBg: 'rgba(37,99,235,0.08)',

  orderDineIn: '#7c3aed',
  orderTakeaway: '#d97706',
  orderDelivery: '#16a34a',

  glassBg: 'rgba(255,255,255,0.60)',
  glassBorder: 'rgba(0,0,0,0.06)',
} as const;

export type ThemeColors = typeof darkColors;

// ─── Typography ──────────────────────────────────────────────────────────────

export const typography = {
  displayLarge: { fontSize: 32, fontWeight: '800' as const, lineHeight: 38 },
  displayMedium: { fontSize: 24, fontWeight: '700' as const, lineHeight: 30 },
  headingLarge: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  headingMedium: { fontSize: 17, fontWeight: '700' as const, lineHeight: 22 },
  headingSmall: { fontSize: 15, fontWeight: '600' as const, lineHeight: 20 },
  bodyLarge: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  bodyMedium: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  bodySmall: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
  labelLarge: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  labelSmall: {
    fontSize: 11,
    fontWeight: '600' as const,
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
  },
  caption: { fontSize: 10, fontWeight: '500' as const, lineHeight: 14 },
} as const;

// ─── Spacing ─────────────────────────────────────────────────────────────────

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

// ─── Border Radius ───────────────────────────────────────────────────────────

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;

// ─── Glass blur intensity ────────────────────────────────────────────────────

export const glassBlur = 12;

// ─── Theme Context ───────────────────────────────────────────────────────────

type ThemeMode = 'dark' | 'adaptive';

export const ThemeModeContext = createContext<ThemeMode>('dark');

export function useTheme(): ThemeColors {
  const mode = useContext(ThemeModeContext);
  const systemScheme = useColorScheme();

  if (mode === 'dark') return darkColors;
  // adaptive: follow system preference, default to dark
  return systemScheme === 'light' ? lightColors : darkColors;
}

export function useIsDark(): boolean {
  const mode = useContext(ThemeModeContext);
  const systemScheme = useColorScheme();

  if (mode === 'dark') return true;
  return systemScheme !== 'light';
}
```

- [ ] **Step 2: Verify it compiles**

Run:

```bash
cd apps/mobile && npx tsc --noEmit lib/theme.ts 2>&1 | head -20
```

Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/lib/theme.ts
git commit -m "feat: add centralized theme system with dark/light colors, typography, spacing"
```

---

### Task 3: Create Icon Component

**Files:**
- Create: `apps/mobile/components/ui/Icon.tsx`

- [ ] **Step 1: Create the Icon wrapper**

```typescript
import React from 'react';
import { useTheme } from '@/lib/theme';
import { icons } from 'lucide-react-native';

export type IconName = keyof typeof icons;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, color, strokeWidth = 2 }: IconProps) {
  const theme = useTheme();
  const LucideIcon = icons[name];

  if (!LucideIcon) return null;

  return <LucideIcon size={size} color={color ?? theme.text} strokeWidth={strokeWidth} />;
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/components/ui/Icon.tsx
git commit -m "feat: add Icon component wrapping lucide-react-native"
```

---

### Task 4: Create GlassCard Component

**Files:**
- Create: `apps/mobile/components/ui/GlassCard.tsx`

- [ ] **Step 1: Create the GlassCard component**

```typescript
import React, { type ReactNode } from 'react';
import { View, Platform, StyleSheet, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme, useIsDark, spacing, radius, glassBlur } from '@/lib/theme';

interface GlassCardProps {
  children: ReactNode;
  style?: ViewStyle;
  intensity?: 'low' | 'medium' | 'high';
  noBorder?: boolean;
  noPadding?: boolean;
}

const OPACITY: Record<string, number> = {
  low: 0.03,
  medium: 0.05,
  high: 0.08,
};

export function GlassCard({
  children,
  style,
  intensity = 'medium',
  noBorder = false,
  noPadding = false,
}: GlassCardProps) {
  const theme = useTheme();
  const isDark = useIsDark();

  const cardStyle: ViewStyle = {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: noBorder ? 0 : 1,
    borderColor: theme.glassBorder,
    padding: noPadding ? 0 : spacing.lg,
  };

  // iOS: use native blur
  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={glassBlur * (OPACITY[intensity] / 0.05)}
        tint={isDark ? 'dark' : 'light'}
        style={[cardStyle, style]}
      >
        {children}
      </BlurView>
    );
  }

  // Android/Web: fallback to semi-transparent background
  return (
    <View
      style={[
        cardStyle,
        {
          backgroundColor: isDark
            ? `rgba(255,255,255,${OPACITY[intensity]})`
            : `rgba(255,255,255,${0.6 + OPACITY[intensity]})`,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/components/ui/GlassCard.tsx
git commit -m "feat: add GlassCard component with expo-blur on iOS, fallback on Android/Web"
```

---

### Task 5: Create Button Component

**Files:**
- Create: `apps/mobile/components/ui/Button.tsx`

- [ ] **Step 1: Create the Button component**

```typescript
import React from 'react';
import { Pressable, Text, View, StyleSheet, ActivityIndicator } from 'react-native';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { Icon, type IconName } from './Icon';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
}

const SIZES = {
  sm: { paddingVertical: 8, paddingHorizontal: 14, fontSize: 13 },
  md: { paddingVertical: 12, paddingHorizontal: 18, fontSize: 15 },
  lg: { paddingVertical: 16, paddingHorizontal: 24, fontSize: 17 },
} as const;

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  loading = false,
}: ButtonProps) {
  const theme = useTheme();
  const s = SIZES[size];

  const variants = {
    primary: {
      bg: theme.accent,
      text: '#09090b',
      border: 'transparent',
    },
    secondary: {
      bg: theme.glassBg,
      text: theme.accent,
      border: theme.glassBorder,
    },
    ghost: {
      bg: 'transparent',
      text: theme.accent,
      border: 'transparent',
    },
    danger: {
      bg: theme.errorBg,
      text: theme.error,
      border: 'transparent',
    },
  };

  const v = variants[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        {
          backgroundColor: v.bg,
          paddingVertical: s.paddingVertical,
          paddingHorizontal: s.paddingHorizontal,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: v.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.sm,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.text} />
      ) : (
        <>
          {icon && <Icon name={icon} size={s.fontSize} color={v.text} />}
          <Text style={{ color: v.text, fontSize: s.fontSize, fontWeight: '700' }}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/components/ui/Button.tsx
git commit -m "feat: add themed Button component with variants, sizes, and icon support"
```

---

### Task 6: Create Badge and StatusChip Components

**Files:**
- Create: `apps/mobile/components/ui/Badge.tsx`
- Create: `apps/mobile/components/ui/StatusChip.tsx`

- [ ] **Step 1: Create Badge**

```typescript
import React from 'react';
import { View, Text } from 'react-native';
import { useTheme, radius, spacing } from '@/lib/theme';

type BadgeColor = 'accent' | 'success' | 'warning' | 'error' | 'info' | 'muted';

interface BadgeProps {
  label: string;
  color: BadgeColor;
  size?: 'sm' | 'md';
}

export function Badge({ label, color, size = 'md' }: BadgeProps) {
  const theme = useTheme();

  const colorMap: Record<BadgeColor, { bg: string; text: string }> = {
    accent: { bg: theme.accentBg, text: theme.accent },
    success: { bg: theme.successBg, text: theme.success },
    warning: { bg: theme.warningBg, text: theme.warning },
    error: { bg: theme.errorBg, text: theme.error },
    info: { bg: theme.infoBg, text: theme.info },
    muted: { bg: theme.surfaceLight, text: theme.textMuted },
  };

  const c = colorMap[color];
  const isSmall = size === 'sm';

  return (
    <View
      style={{
        backgroundColor: c.bg,
        paddingHorizontal: isSmall ? 6 : 10,
        paddingVertical: isSmall ? 2 : 4,
        borderRadius: radius.full,
      }}
    >
      <Text
        style={{
          color: c.text,
          fontSize: isSmall ? 10 : 12,
          fontWeight: '700',
        }}
      >
        {label}
      </Text>
    </View>
  );
}
```

- [ ] **Step 2: Create StatusChip**

```typescript
import React from 'react';
import { Badge } from './Badge';

type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

interface StatusChipProps {
  status: OrderStatus;
}

const STATUS_MAP: Record<OrderStatus, { label: string; color: 'warning' | 'accent' | 'success' | 'muted' | 'error' }> = {
  pending: { label: 'Pending', color: 'warning' },
  preparing: { label: 'Preparing', color: 'accent' },
  ready: { label: 'Ready', color: 'success' },
  completed: { label: 'Completed', color: 'muted' },
  cancelled: { label: 'Cancelled', color: 'error' },
};

export function StatusChip({ status }: StatusChipProps) {
  const config = STATUS_MAP[status] ?? { label: status, color: 'muted' as const };
  return <Badge label={config.label} color={config.color} />;
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/mobile/components/ui/Badge.tsx apps/mobile/components/ui/StatusChip.tsx
git commit -m "feat: add Badge and StatusChip components with semantic color mapping"
```

---

### Task 7: Create Input Component

**Files:**
- Create: `apps/mobile/components/ui/Input.tsx`

- [ ] **Step 1: Create the Input component**

```typescript
import React from 'react';
import { View, Text, TextInput, type TextInputProps } from 'react-native';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
}

export function Input({ label, error, style, ...props }: InputProps) {
  const theme = useTheme();

  return (
    <View style={{ gap: spacing.xs }}>
      {label && (
        <Text style={[typography.labelLarge, { color: theme.textSecondary }]}>
          {label}
        </Text>
      )}
      <TextInput
        placeholderTextColor={theme.textMuted}
        style={[
          {
            backgroundColor: theme.surfaceLight,
            borderWidth: 1,
            borderColor: error ? theme.error : theme.border,
            borderRadius: radius.md,
            padding: spacing.lg,
            color: theme.text,
            fontSize: 16,
          },
          style,
        ]}
        {...props}
      />
      {error && (
        <Text style={[typography.bodySmall, { color: theme.error }]}>
          {error}
        </Text>
      )}
    </View>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/components/ui/Input.tsx
git commit -m "feat: add themed Input component with label and error support"
```

---

### Task 8: Create Floating Tab Bar

**Files:**
- Create: `apps/mobile/components/navigation/FloatingTabBar.tsx`

- [ ] **Step 1: Create the FloatingTabBar component**

```typescript
import React from 'react';
import { View, Text, Pressable, Platform, StyleSheet } from 'react-native';
import { type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import { useTheme, useIsDark, spacing, radius, glassBlur } from '@/lib/theme';
import { Icon, type IconName } from '@/components/ui/Icon';

interface TabConfig {
  iconName: IconName;
  label: string;
}

interface FloatingTabBarProps extends BottomTabBarProps {
  tabConfig: Record<string, TabConfig>;
  badgeCounts?: Record<string, number>;
}

export function FloatingTabBar({
  state,
  descriptors,
  navigation,
  tabConfig,
  badgeCounts,
}: FloatingTabBarProps) {
  const theme = useTheme();
  const isDark = useIsDark();

  const visibleRoutes = state.routes.filter((route) => {
    const options = descriptors[route.key]?.options;
    return options?.href !== null;
  });

  const inner = (
    <View style={styles.inner}>
      {visibleRoutes.map((route) => {
        const options = descriptors[route.key]?.options;
        const isFocused = state.routes[state.index]?.key === route.key;
        const config = tabConfig[route.name];
        if (!config) return null;

        const badgeCount = badgeCounts?.[route.name] ?? 0;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={[
              styles.tab,
              isFocused && { backgroundColor: theme.accentBg, borderRadius: radius.xl },
            ]}
          >
            <View style={styles.iconWrap}>
              <Icon
                name={config.iconName}
                size={20}
                color={isFocused ? theme.accent : theme.textMuted}
              />
              {badgeCount > 0 && (
                <View style={[styles.badge, { backgroundColor: theme.error }]}>
                  <Text style={styles.badgeText}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </Text>
                </View>
              )}
            </View>
            {isFocused && (
              <Text
                style={[
                  styles.label,
                  { color: theme.accent },
                ]}
                numberOfLines={1}
              >
                {config.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  const containerStyle = [
    styles.container,
    { borderColor: theme.glassBorder },
  ];

  // iOS: use native blur
  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={glassBlur}
        tint={isDark ? 'dark' : 'light'}
        style={containerStyle}
      >
        {inner}
      </BlurView>
    );
  }

  // Android/Web: semi-transparent fallback
  return (
    <View
      style={[
        containerStyle,
        {
          backgroundColor: isDark
            ? 'rgba(24,24,27,0.92)'
            : 'rgba(255,255,255,0.88)',
        },
      ]}
    >
      {inner}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  inner: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    gap: 6,
  },
  iconWrap: {
    position: 'relative',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/components/navigation/FloatingTabBar.tsx
git commit -m "feat: add FloatingTabBar with glassmorphism, pill active indicator, Lucide icons"
```

---

### Task 9: Update Root Layout with ThemeProvider

**Files:**
- Modify: `apps/mobile/app/_layout.tsx`

- [ ] **Step 1: Wrap the root layout with ThemeModeContext**

The root layout currently wraps AuthProvider → SocketProvider → SyncProvider → Stack. We add ThemeModeContext as the outermost provider with default `'dark'`. Individual group layouts will override this.

Replace the full file content of `apps/mobile/app/_layout.tsx`:

```typescript
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/contexts/AuthContext';
import { SyncProvider } from '@/contexts/SyncContext';
import { SocketProvider } from '@/contexts/SocketContext';
import { ThemeModeContext } from '@/lib/theme';

export default function RootLayout() {
  return (
    <ThemeModeContext.Provider value="dark">
      <AuthProvider>
        <SocketProvider>
          <SyncProvider>
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(staff)" />
              <Stack.Screen name="(customer)" />
              <Stack.Screen name="(super-admin)" />
            </Stack>
          </SyncProvider>
        </SocketProvider>
      </AuthProvider>
    </ThemeModeContext.Provider>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/_layout.tsx
git commit -m "feat: wrap root layout with ThemeModeContext defaulting to dark"
```

---

### Task 10: Update Staff Layout with FloatingTabBar

**Files:**
- Modify: `apps/mobile/app/(staff)/_layout.tsx`

- [ ] **Step 1: Replace full file content**

Replace `apps/mobile/app/(staff)/_layout.tsx` with:

```typescript
import { Tabs } from 'expo-router';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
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
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { position: 'absolute', elevation: 0, borderTopWidth: 0 },
      }}
      tabBar={(props) => <FloatingTabBar {...props} tabConfig={TAB_CONFIG} />}
      sceneContainerStyle={{ backgroundColor: darkColors.background }}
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
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(staff\)/_layout.tsx
git commit -m "feat: update staff layout with FloatingTabBar and Lucide icons"
```

---

### Task 11: Update Customer Layout with FloatingTabBar and Adaptive Theme

**Files:**
- Modify: `apps/mobile/app/(customer)/_layout.tsx`

- [ ] **Step 1: Replace full file content**

Replace `apps/mobile/app/(customer)/_layout.tsx` with:

```typescript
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
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(customer\)/_layout.tsx
git commit -m "feat: update customer layout with FloatingTabBar and adaptive theme"
```

---

### Task 12: Update Super Admin Layout with FloatingTabBar

**Files:**
- Modify: `apps/mobile/app/(super-admin)/_layout.tsx`

- [ ] **Step 1: Replace full file content**

Replace `apps/mobile/app/(super-admin)/_layout.tsx` with:

```typescript
import { Tabs } from 'expo-router';
import { FloatingTabBar } from '@/components/navigation/FloatingTabBar';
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
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { position: 'absolute', elevation: 0, borderTopWidth: 0 },
      }}
      tabBar={(props) => <FloatingTabBar {...props} tabConfig={TAB_CONFIG} />}
      sceneContainerStyle={{ backgroundColor: darkColors.background }}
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
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(super-admin\)/_layout.tsx
git commit -m "feat: update super-admin layout with FloatingTabBar and Lucide icons"
```

---

### Task 13: Redesign Login Screen

**Files:**
- Modify: `apps/mobile/app/(auth)/login.tsx`

- [ ] **Step 1: Replace full file content**

Replace `apps/mobile/app/(auth)/login.tsx` with:

```typescript
import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Link } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Icon } from '@/components/ui/Icon';

export default function LoginScreen() {
  const { login, isLoading, error, clearError } = useAuth();
  const theme = useTheme();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  async function handleLogin() {
    if (!username.trim() || !password.trim()) return;
    try {
      await login(username.trim(), password);
    } catch {
      // Error is handled via context state
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Logo */}
        <View style={styles.logoSection}>
          <GlassCard
            intensity="high"
            style={{
              width: 80,
              height: 80,
              borderRadius: 24,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 0,
            }}
          >
            <Text style={[styles.logoText, { color: theme.accent }]}>T</Text>
          </GlassCard>
          <Text style={[typography.displayMedium, { color: theme.text, marginTop: spacing.lg }]}>
            tkawa POS
          </Text>
          <Text style={[typography.bodyMedium, { color: theme.textMuted, marginTop: spacing.xs }]}>
            Restaurant Management System
          </Text>
        </View>

        {/* Form */}
        <GlassCard style={styles.formCard}>
          {error && (
            <Pressable
              style={[styles.errorBanner, { backgroundColor: theme.errorBg }]}
              onPress={clearError}
            >
              <Icon name="AlertCircle" size={16} color={theme.error} />
              <Text style={[typography.bodyMedium, { color: theme.error, flex: 1 }]}>
                {error}
              </Text>
              <Text style={[typography.bodySmall, { color: theme.error, opacity: 0.7 }]}>
                Dismiss
              </Text>
            </Pressable>
          )}

          <Input
            label="Username or Email"
            value={username}
            onChangeText={setUsername}
            placeholder="Enter username or email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            editable={!isLoading}
          />

          <Input
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            secureTextEntry
            returnKeyType="done"
            onSubmitEditing={handleLogin}
            editable={!isLoading}
          />

          <Button
            label="Log In"
            onPress={handleLogin}
            variant="primary"
            size="lg"
            loading={isLoading}
            disabled={!username.trim() || !password.trim()}
          />

          <View style={styles.links}>
            <Link href="/(auth)/terminal-setup" asChild>
              <Pressable>
                <Text style={[typography.labelLarge, { color: theme.accent }]}>
                  Set Up Terminal
                </Text>
              </Pressable>
            </Link>

            <Link href="/(auth)/signup" asChild>
              <Pressable>
                <Text style={[typography.labelLarge, { color: theme.accent }]}>
                  Create Account
                </Text>
              </Pressable>
            </Link>
          </View>
        </GlassCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  logoSection: {
    alignItems: 'center',
    marginBottom: 48,
  },
  logoText: {
    fontSize: 36,
    fontWeight: '800',
  },
  formCard: {
    gap: 16,
  },
  errorBanner: {
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(auth\)/login.tsx
git commit -m "feat: redesign login screen with glass cards, themed inputs, and new color system"
```

---

### Task 14: Redesign Staff Dashboard

**Files:**
- Modify: `apps/mobile/app/(staff)/dashboard.tsx`

- [ ] **Step 1: Replace the COLORS constant and StatCard sub-component**

In `apps/mobile/app/(staff)/dashboard.tsx`, replace the `COLORS` constant (lines 66-78) with a theme import, and update the component to use theme + glass cards.

Replace the entire file. The file is large, so the key changes are:

1. Remove the `COLORS` constant
2. Import and use `useTheme`, `GlassCard`, `Badge`, `Icon`, `typography`, `spacing`, `radius` from the theme system
3. Replace all `COLORS.xxx` references with `theme.xxx`
4. Replace `StatCard` sub-component to use `GlassCard`
5. Replace single-letter quick action icons with `Icon` component
6. Add `paddingBottom: 80` to `scrollContent` for floating tab bar clearance

The full replacement file content:

```typescript
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { SyncStatus } from '@/components/common/SyncStatus';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { GlassCard } from '@/components/ui/GlassCard';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Badge } from '@/components/ui/Badge';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface DashboardStats {
  todayRevenue: number;
  yesterdayRevenue: number;
  orderCount: number;
  yesterdayOrderCount: number;
  avgOrderValue: number;
  yesterdayAvgOrderValue: number;
  covers: number;
  yesterdayCovers: number;
  activeOrders: number;
  tablesOccupied: number;
  totalTables: number;
  staffOnDuty: number;
}

interface TopItem {
  name: string;
  quantity: number;
  revenue: number;
}

interface HourlySale {
  hour: number;
  revenue: number;
  orders: number;
}

interface DailyRevenue {
  date: string;
  revenue: number;
  label: string;
}

interface LowStockItem {
  id: number;
  name: string;
  current_quantity: number;
  threshold: number;
  unit: string;
}

type DateRange = 'today' | 'week' | 'month';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function getPercentChange(current: number, previous: number): { value: number; isUp: boolean } {
  if (previous === 0) return { value: current > 0 ? 100 : 0, isUp: current > 0 };
  const change = ((current - previous) / previous) * 100;
  return { value: Math.abs(Math.round(change)), isUp: change >= 0 };
}

function formatCurrency(amount: number): string {
  return '$' + (amount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function DashboardScreen() {
  const api = useApi();
  const router = useRouter();
  const theme = useTheme();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>('today');

  const [stats, setStats] = useState<DashboardStats>({
    todayRevenue: 0, yesterdayRevenue: 0,
    orderCount: 0, yesterdayOrderCount: 0,
    avgOrderValue: 0, yesterdayAvgOrderValue: 0,
    covers: 0, yesterdayCovers: 0,
    activeOrders: 0, tablesOccupied: 0, totalTables: 0, staffOnDuty: 0,
  });

  const [topItems, setTopItems] = useState<TopItem[]>([]);
  const [hourlySales, setHourlySales] = useState<HourlySale[]>([]);
  const [dailyRevenue, setDailyRevenue] = useState<DailyRevenue[]>([]);
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);

  const fetchAll = useCallback(async () => {
    try {
      const [statsRes, topRes, hourlyRes, weeklyRes, stockRes] = await Promise.all([
        api.get('/dashboard/stats').catch(() => ({ data: null })),
        api.get('/dashboard/top-items').catch(() => ({ data: [] })),
        api.get('/dashboard/hourly-sales').catch(() => ({ data: [] })),
        api.get('/dashboard/weekly-revenue').catch(() => ({ data: [] })),
        api.get('/stock-items?below_threshold=true').catch(() => ({ data: [] })),
      ]);

      if (statsRes.data) {
        setStats({
          todayRevenue: parseFloat(statsRes.data.today_revenue) || 0,
          yesterdayRevenue: parseFloat(statsRes.data.yesterday_revenue) || 0,
          orderCount: statsRes.data.order_count || 0,
          yesterdayOrderCount: statsRes.data.yesterday_order_count || 0,
          avgOrderValue: parseFloat(statsRes.data.avg_order_value) || 0,
          yesterdayAvgOrderValue: parseFloat(statsRes.data.yesterday_avg_order_value) || 0,
          covers: statsRes.data.covers || 0,
          yesterdayCovers: statsRes.data.yesterday_covers || 0,
          activeOrders: statsRes.data.active_orders || 0,
          tablesOccupied: statsRes.data.tables_occupied || 0,
          totalTables: statsRes.data.total_tables || 0,
          staffOnDuty: statsRes.data.staff_on_duty || 0,
        });
      }

      if (Array.isArray(topRes.data)) setTopItems(topRes.data.slice(0, 5));
      if (Array.isArray(hourlyRes.data)) setHourlySales(hourlyRes.data);

      if (Array.isArray(weeklyRes.data)) {
        setDailyRevenue(
          weeklyRes.data.map((d: any) => ({
            date: d.date,
            revenue: parseFloat(d.revenue) || 0,
            label: d.label || new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
          }))
        );
      } else {
        const days: DailyRevenue[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          days.push({
            date: d.toISOString().slice(0, 10),
            revenue: 0,
            label: DAY_LABELS[d.getDay() === 0 ? 6 : d.getDay() - 1],
          });
        }
        setDailyRevenue(days);
      }

      if (Array.isArray(stockRes.data)) setLowStockItems(stockRes.data.slice(0, 10));
    } catch {
      // Individual calls have their own catches
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchAll(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, [fetchAll]);

  const revenueChange = getPercentChange(stats.todayRevenue, stats.yesterdayRevenue);
  const ordersChange = getPercentChange(stats.orderCount, stats.yesterdayOrderCount);
  const avgChange = getPercentChange(stats.avgOrderValue, stats.yesterdayAvgOrderValue);
  const coversChange = getPercentChange(stats.covers, stats.yesterdayCovers);

  const maxDailyRevenue = Math.max(...dailyRevenue.map((d) => d.revenue), 1);
  const maxHourlyRevenue = Math.max(...hourlySales.map((h) => h.revenue), 1);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[typography.bodyMedium, { color: theme.textMuted }]}>Loading dashboard...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <OfflineBanner />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[typography.displayMedium, { color: theme.text }]}>Dashboard</Text>
            <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </Text>
          </View>
          <SyncStatus />
        </View>

        {/* Date Range */}
        <View style={styles.dateRangeBar}>
          {(['today', 'week', 'month'] as DateRange[]).map((range) => (
            <Pressable
              key={range}
              style={[
                styles.dateRangeTab,
                { backgroundColor: theme.surface, borderColor: theme.border },
                dateRange === range && { backgroundColor: theme.accent, borderColor: theme.accent },
              ]}
              onPress={() => setDateRange(range)}
            >
              <Text style={[
                typography.labelLarge,
                { color: theme.textMuted },
                dateRange === range && { color: '#09090b' },
              ]}>
                {range === 'today' ? 'Today' : range === 'week' ? 'This Week' : 'This Month'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Revenue Hero */}
        <GlassCard intensity="high" style={{ backgroundColor: theme.accent, borderColor: 'transparent' }}>
          <Text style={[typography.headingSmall, { color: 'rgba(255,255,255,0.7)' }]}>Today's Revenue</Text>
          <Text style={[typography.displayLarge, { color: '#fff', marginTop: 4 }]}>{formatCurrency(stats.todayRevenue)}</Text>
          <View style={styles.changeRow}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: revenueChange.isUp ? '#a5d6a7' : '#ef9a9a' }}>
              {revenueChange.isUp ? '\u25B2' : '\u25BC'} {revenueChange.value}%
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12 }}>vs yesterday</Text>
          </View>
        </GlassCard>

        {/* Stats Grid */}
        <View style={styles.statsGrid}>
          {[
            { label: 'Orders', value: String(stats.orderCount), change: ordersChange },
            { label: 'Avg. Order', value: formatCurrency(stats.avgOrderValue), change: avgChange },
            { label: 'Covers', value: String(stats.covers), change: coversChange },
            { label: 'Active', value: String(stats.activeOrders), highlight: true },
          ].map((stat) => (
            <GlassCard
              key={stat.label}
              style={[
                styles.statCard,
                stat.highlight && { borderColor: theme.accent },
              ]}
            >
              <Text style={[typography.headingMedium, { color: theme.text }]}>{stat.value}</Text>
              <Text style={[typography.caption, { color: theme.textSecondary, marginTop: 3 }]}>{stat.label}</Text>
              {stat.change && (
                <Text style={[typography.caption, { color: stat.change.isUp ? theme.success : theme.error, marginTop: 3 }]}>
                  {stat.change.isUp ? '\u25B2' : '\u25BC'} {stat.change.value}%
                </Text>
              )}
            </GlassCard>
          ))}
        </View>

        {/* Revenue Chart */}
        <GlassCard>
          <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.lg }]}>
            Revenue - Last 7 Days
          </Text>
          <View style={styles.chartContainer}>
            {dailyRevenue.map((day, idx) => {
              const barHeight = maxDailyRevenue > 0 ? (day.revenue / maxDailyRevenue) * 90 : 0;
              const isToday = idx === dailyRevenue.length - 1;
              return (
                <View key={day.date} style={styles.chartBarWrapper}>
                  <Text style={[typography.caption, { color: theme.textMuted }]}>
                    {day.revenue > 0 ? `$${Math.round(day.revenue)}` : ''}
                  </Text>
                  <View
                    style={[
                      styles.chartBar,
                      {
                        height: Math.max(barHeight, 4),
                        backgroundColor: isToday ? theme.accent : theme.surfaceLight,
                        borderRadius: radius.sm,
                      },
                    ]}
                  />
                  <Text style={[typography.caption, { color: isToday ? theme.accent : theme.textMuted }]}>
                    {day.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </GlassCard>

        {/* Hourly Sales */}
        {hourlySales.length > 0 && (
          <GlassCard>
            <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.lg }]}>
              Hourly Sales - Today
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.hourlyContainer}>
                {hourlySales.map((h) => {
                  const barHeight = maxHourlyRevenue > 0 ? (h.revenue / maxHourlyRevenue) * 70 : 0;
                  return (
                    <View key={h.hour} style={styles.hourlyBarWrapper}>
                      <View
                        style={{
                          width: 20,
                          height: Math.max(barHeight, 2),
                          borderRadius: radius.sm,
                          backgroundColor: theme.success,
                        }}
                      />
                      <Text style={[typography.caption, { color: theme.textMuted }]}>{h.hour}:00</Text>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </GlassCard>
        )}

        {/* Top Selling Items */}
        <GlassCard>
          <Text style={[typography.headingSmall, { color: theme.text, marginBottom: spacing.md }]}>
            Top Selling Items
          </Text>
          {topItems.length === 0 ? (
            <Text style={[typography.bodyMedium, { color: theme.textMuted, textAlign: 'center', paddingVertical: spacing.lg }]}>
              No sales data yet
            </Text>
          ) : (
            topItems.map((item, idx) => (
              <View
                key={idx}
                style={[styles.topItemRow, { borderBottomColor: theme.border }]}
              >
                <View style={[styles.topItemRank, { backgroundColor: theme.accentBg }]}>
                  <Text style={[typography.labelLarge, { color: theme.accent }]}>{idx + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.headingSmall, { color: theme.text }]}>{item.name}</Text>
                  <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>{item.quantity} sold</Text>
                </View>
                <Text style={[typography.headingSmall, { color: theme.success }]}>{formatCurrency(item.revenue)}</Text>
              </View>
            ))
          )}
        </GlassCard>

        {/* Quick Stats */}
        <View style={styles.quickStatsRow}>
          <GlassCard style={styles.quickStatCard}>
            <Text style={[typography.displayMedium, { color: theme.text }]}>{stats.staffOnDuty}</Text>
            <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: spacing.xs }]}>Staff on Duty</Text>
          </GlassCard>
          <GlassCard style={styles.quickStatCard}>
            <Text style={[typography.displayMedium, { color: theme.text }]}>
              {stats.tablesOccupied}/{stats.totalTables}
            </Text>
            <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: spacing.xs }]}>Tables</Text>
          </GlassCard>
        </View>

        {/* Low Stock Alerts */}
        {lowStockItems.length > 0 && (
          <GlassCard style={{ borderColor: theme.warning }}>
            <View style={styles.alertHeader}>
              <Text style={[typography.headingSmall, { color: theme.warning }]}>Low Stock Alerts</Text>
              <Badge label={String(lowStockItems.length)} color="warning" size="sm" />
            </View>
            {lowStockItems.map((item) => (
              <View key={item.id} style={[styles.stockRow, { borderBottomColor: theme.border }]}>
                <View>
                  <Text style={[typography.headingSmall, { color: theme.text }]}>{item.name}</Text>
                  <Text style={[typography.bodySmall, { color: theme.textSecondary, marginTop: 2 }]}>
                    Threshold: {item.threshold} {item.unit}
                  </Text>
                </View>
                <Badge label={`${item.current_quantity} ${item.unit}`} color="error" />
              </View>
            ))}
          </GlassCard>
        )}

        {/* Quick Actions */}
        <Text style={[typography.headingLarge, { color: theme.text, marginBottom: spacing.md }]}>
          Quick Actions
        </Text>
        <View style={styles.actionsGrid}>
          {([
            { label: 'New Order', icon: 'Plus' as IconName, color: theme.accent, route: '/(staff)/pos' },
            { label: 'Kitchen', icon: 'ChefHat' as IconName, color: theme.warning, route: '/(staff)/kitchen' },
            { label: 'Tables', icon: 'LayoutGrid' as IconName, color: theme.success, route: '/(staff)/tables' },
            { label: 'Orders', icon: 'ClipboardList' as IconName, color: theme.info, route: '/(staff)/orders' },
          ]).map((action) => (
            <Pressable
              key={action.label}
              style={({ pressed }) => [{ opacity: pressed ? 0.8 : 1, width: '48%' }]}
              onPress={() => router.push(action.route as any)}
            >
              <GlassCard style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <View style={{
                  width: 40, height: 40, borderRadius: radius.md,
                  backgroundColor: action.color + '22',
                  justifyContent: 'center', alignItems: 'center',
                }}>
                  <Icon name={action.icon} size={20} color={action.color} />
                </View>
                <Text style={[typography.headingSmall, { color: theme.text }]}>{action.label}</Text>
              </GlassCard>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  scrollContent: { padding: 16, paddingBottom: 80, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  dateRangeBar: { flexDirection: 'row', gap: 8 },
  dateRangeTab: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', borderWidth: 1 },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  statsGrid: { flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, alignItems: 'center' },
  chartContainer: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', height: 120 },
  chartBarWrapper: { alignItems: 'center', gap: 4, flex: 1 },
  chartBar: { width: 24, minHeight: 4 },
  hourlyContainer: { flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 6, paddingRight: 16 },
  hourlyBarWrapper: { alignItems: 'center', gap: 4, width: 32 },
  topItemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, gap: 12 },
  topItemRank: { width: 26, height: 26, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
  quickStatsRow: { flexDirection: 'row', gap: 10 },
  quickStatCard: { flex: 1, alignItems: 'center' },
  alertHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  stockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1 },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
```

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(staff\)/dashboard.tsx
git commit -m "feat: redesign staff dashboard with glass cards, Lucide icons, and new theme"
```

---

### Task 15: Update Customer Menu Screen Theme

**Files:**
- Modify: `apps/mobile/app/(customer)/menu.tsx`

- [ ] **Step 1: Replace the theme constant and update styles**

In `apps/mobile/app/(customer)/menu.tsx`:

1. Replace the `T` theme constant (lines 25-38) with `useTheme` import
2. Add imports for `useTheme`, `typography`, `spacing`, `radius` from `@/lib/theme` and `Icon` from `@/components/ui/Icon`
3. Replace all `T.xxx` references with `theme.xxx` equivalents
4. Replace emoji search icon with `<Icon name="Search" />`
5. Replace emoji cart icon with `<Icon name="ShoppingCart" />`
6. Add `paddingBottom: 80` to list content for floating tab bar clearance
7. Update the `container` style from `backgroundColor: T.bg` to `backgroundColor: theme.background`
8. Update all color values in the `StyleSheet.create` block to use theme values

The key edits to make (use Edit tool for each):

- Remove the `T` constant block (lines 25-38)
- Add at top of file after existing imports:
  ```typescript
  import { useTheme, typography, spacing, radius } from '@/lib/theme';
  import { Icon } from '@/components/ui/Icon';
  ```
- Inside the component function, add: `const theme = useTheme();`
- Replace all references: `T.bg` → `theme.background`, `T.surface` → `theme.surface`, `T.card` → `theme.surface`, `T.accent` → `theme.accent`, `T.border` → `theme.border`, `T.text` → `theme.text`, `T.textSecondary` → `theme.textSecondary`, `T.textMuted` → `theme.textMuted`, `T.success` → `theme.success`, `T.error` → `theme.error`, `T.warning` → `theme.warning`
- Replace `T.accentLight` → `theme.accentLight`
- In the styles, move color values that reference `T.xxx` from the static StyleSheet into inline styles that reference `theme.xxx`
- Replace the search emoji `{'\uD83D\uDD0D'}` with `<Icon name="Search" size={16} color={theme.textMuted} />`
- Replace the cart emoji `{'\uD83D\uDED2'}` with `<Icon name="ShoppingCart" size={18} color="#fff" />`
- Change list `paddingBottom: 100` to `paddingBottom: 120` for floating tab bar

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(customer\)/menu.tsx
git commit -m "feat: update customer menu screen to use centralized theme and Lucide icons"
```

---

### Task 16: Update Customer Cart Screen Theme

**Files:**
- Modify: `apps/mobile/app/(customer)/cart.tsx`

- [ ] **Step 1: Replace the theme constant and update styles**

In `apps/mobile/app/(customer)/cart.tsx`:

1. Replace the `T` constant (lines 22-34) with `useTheme` import
2. Add imports: `useTheme`, `typography`, `spacing`, `radius` from `@/lib/theme` and `Icon` from `@/components/ui/Icon`
3. Inside the component, add `const theme = useTheme();`
4. Replace all `T.xxx` references with `theme.xxx` (same mapping as Task 15)
5. Replace emoji icons with Lucide `<Icon>` components
6. Add `paddingBottom: 80` for floating tab bar clearance

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(customer\)/cart.tsx
git commit -m "feat: update customer cart screen to use centralized theme and Lucide icons"
```

---

### Task 17: Update Staff Orders Screen Theme

**Files:**
- Modify: `apps/mobile/app/(staff)/orders.tsx`

- [ ] **Step 1: Replace the COLORS constant and add theme imports**

In `apps/mobile/app/(staff)/orders.tsx`:

1. Replace the `COLORS` constant (lines 54-69) with `useTheme` import
2. Replace the `STATUS_CONFIG` constant (lines 71-79) with `StatusChip` component usage
3. Add imports: `useTheme`, `typography`, `spacing`, `radius` from `@/lib/theme`, `Icon` from `@/components/ui/Icon`, `StatusChip` from `@/components/ui/StatusChip`, `GlassCard` from `@/components/ui/GlassCard`
4. Inside the component, add `const theme = useTheme();`
5. Replace all `COLORS.xxx` with `theme.xxx`
6. Replace status badge rendering with `<StatusChip status={order.status} />`
7. Add `paddingBottom: 80` for floating tab bar clearance

- [ ] **Step 2: Commit**

```bash
git add apps/mobile/app/\(staff\)/orders.tsx
git commit -m "feat: update staff orders screen with theme, GlassCard, and StatusChip"
```

---

### Task 18: Verify and Fix TypeScript

**Files:**
- All modified files

- [ ] **Step 1: Run TypeScript check**

```bash
cd apps/mobile && npx tsc --noEmit 2>&1 | head -50
```

Expected: No errors. If there are errors, fix them.

- [ ] **Step 2: Run linter**

```bash
cd apps/mobile && npm run lint 2>&1 | head -30
```

Expected: No new errors introduced.

- [ ] **Step 3: Commit any fixes**

If fixes were needed:

```bash
git add -A apps/mobile/
git commit -m "fix: resolve TypeScript and lint errors from UI redesign"
```

---

### Task 19: Test the App

- [ ] **Step 1: Start the dev server and verify it launches**

```bash
cd apps/mobile && npx expo start --clear 2>&1 | head -20
```

Expected: Dev server starts without build errors.

- [ ] **Step 2: Visual verification checklist**

Open the app on a device/simulator and verify:

1. Login screen shows glass card with themed inputs
2. Staff tab bar is floating with Lucide icons (Monitor, ClipboardList, LayoutGrid, TrendingUp, MoreHorizontal)
3. Staff dashboard shows glass cards with refined dark zinc colors
4. Customer tab bar is floating with proper icons (UtensilsCrossed, ShoppingCart, Clock, User)
5. Customer menu respects system light/dark preference
6. Super admin tab bar uses Lucide icons
7. No layout overlap between floating tab bar and screen content
8. Cart badge shows on customer tab bar

- [ ] **Step 3: Final commit**

```bash
git add -A apps/mobile/
git commit -m "feat: complete mobile UI redesign — refined dark theme, glassmorphism, floating tab bar"
```
