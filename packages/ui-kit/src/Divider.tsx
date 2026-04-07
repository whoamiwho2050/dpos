import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { colors, spacing } from './theme';

export interface DividerProps {
  direction?: 'horizontal' | 'vertical';
  color?: string;
  spacing?: number;
}

export function Divider({
  direction = 'horizontal',
  color = colors.border,
  spacing: dividerSpacing = spacing.md,
}: DividerProps) {
  const isHorizontal = direction === 'horizontal';

  return (
    <View
      style={[
        isHorizontal ? styles.horizontal : styles.vertical,
        {
          backgroundColor: color,
          marginVertical: isHorizontal ? dividerSpacing : 0,
          marginHorizontal: isHorizontal ? 0 : dividerSpacing,
        },
      ]}
      accessibilityRole="none"
    />
  );
}

const styles = StyleSheet.create({
  horizontal: {
    height: 1,
    width: '100%',
  } as ViewStyle,
  vertical: {
    width: 1,
    alignSelf: 'stretch',
  } as ViewStyle,
});
