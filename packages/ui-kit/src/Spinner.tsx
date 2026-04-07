import React from 'react';
import { ActivityIndicator, View, StyleSheet, ViewStyle } from 'react-native';
import { colors } from './theme';

type SpinnerSize = 'sm' | 'md' | 'lg';

export interface SpinnerProps {
  size?: SpinnerSize;
  color?: string;
}

const sizeMap: Record<SpinnerSize, { indicator: 'small' | 'large'; container: number }> = {
  sm: { indicator: 'small', container: 24 },
  md: { indicator: 'small', container: 36 },
  lg: { indicator: 'large', container: 48 },
};

export function Spinner({ size = 'md', color = colors.accent }: SpinnerProps) {
  const s = sizeMap[size];

  return (
    <View
      style={[styles.container, { width: s.container, height: s.container }]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
    >
      <ActivityIndicator size={s.indicator} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
});
