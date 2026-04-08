import React from 'react';
import { Pressable, Text, ActivityIndicator } from 'react-native';
import { useTheme, radius, spacing } from '@/lib/theme';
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
    primary: { bg: theme.accent, text: '#09090b', border: 'transparent' },
    secondary: { bg: theme.glassBg, text: theme.accent, border: theme.glassBorder },
    ghost: { bg: 'transparent', text: theme.accent, border: 'transparent' },
    danger: { bg: theme.errorBg, text: theme.error, border: 'transparent' },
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
          flexDirection: 'row' as const,
          alignItems: 'center' as const,
          justifyContent: 'center' as const,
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
