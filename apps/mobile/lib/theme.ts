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

export type ThemeColors = {
  [K in keyof typeof darkColors]: string;
};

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
  return systemScheme === 'light' ? lightColors : darkColors;
}

export function useIsDark(): boolean {
  const mode = useContext(ThemeModeContext);
  const systemScheme = useColorScheme();

  if (mode === 'dark') return true;
  return systemScheme !== 'light';
}
