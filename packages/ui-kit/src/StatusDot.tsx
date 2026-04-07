import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { colors } from './theme';

type StatusType = 'online' | 'offline' | 'busy' | 'away';

export interface StatusDotProps {
  status: StatusType;
  size?: number;
  accessibilityLabel?: string;
}

const statusColors: Record<StatusType, string> = {
  online: colors.success,
  offline: '#888888',
  busy: colors.error,
  away: colors.warning,
};

export function StatusDot({
  status,
  size = 10,
  accessibilityLabel,
}: StatusDotProps) {
  return (
    <View
      style={[
        styles.dot,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: statusColors[status],
        },
      ]}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? `Status: ${status}`}
    />
  );
}

const styles = StyleSheet.create({
  dot: {} as ViewStyle,
});
