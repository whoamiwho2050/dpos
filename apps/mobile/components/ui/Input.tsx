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
