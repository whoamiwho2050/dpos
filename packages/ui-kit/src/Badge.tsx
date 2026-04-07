import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { colors, spacing, borderRadius, fontSize, fontWeight } from './theme';

type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral';
type BadgeSize = 'sm' | 'md';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  size?: BadgeSize;
  accessibilityLabel?: string;
}

const variantColors: Record<BadgeVariant, { bg: string; text: string }> = {
  success: { bg: `${colors.success}20`, text: colors.success },
  warning: { bg: `${colors.warning}20`, text: colors.warning },
  error: { bg: `${colors.error}20`, text: colors.error },
  info: { bg: `${colors.accent}20`, text: colors.accent },
  neutral: { bg: `${colors.textSecondary}20`, text: colors.textSecondary },
};

export function Badge({
  label,
  variant = 'neutral',
  size = 'md',
  accessibilityLabel,
}: BadgeProps) {
  const c = variantColors[variant];
  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: c.bg,
          paddingVertical: isSmall ? 2 : spacing.xs,
          paddingHorizontal: isSmall ? spacing.sm : spacing.md,
        },
      ]}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Text
        style={[
          styles.label,
          {
            color: c.text,
            fontSize: isSmall ? fontSize.xs : fontSize.sm,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: borderRadius.full,
    alignSelf: 'flex-start',
  } as ViewStyle,
  label: {
    fontWeight: fontWeight.semibold,
  } as TextStyle,
});
