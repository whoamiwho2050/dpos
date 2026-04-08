import React from 'react';
import { View, Text } from 'react-native';
import { useTheme, radius } from '@/lib/theme';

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
      <Text style={{ color: c.text, fontSize: isSmall ? 10 : 12, fontWeight: '700' }}>
        {label}
      </Text>
    </View>
  );
}
