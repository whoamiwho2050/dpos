import React, { type ReactNode } from 'react';
import { View, Platform, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme, useIsDark, spacing, radius, glassBlur } from '@/lib/theme';

interface GlassCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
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
