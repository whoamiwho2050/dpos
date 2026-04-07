import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { colors, spacing, borderRadius, fontSize, fontWeight } from './theme';

export interface QuantityControlProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  accessibilityLabel?: string;
}

export function QuantityControl({
  value,
  onChange,
  min = 0,
  max = 999,
  accessibilityLabel = 'Quantity',
}: QuantityControlProps) {
  const atMin = value <= min;
  const atMax = value >= max;

  return (
    <View style={styles.container} accessibilityLabel={accessibilityLabel}>
      <TouchableOpacity
        onPress={() => onChange(Math.max(min, value - 1))}
        disabled={atMin}
        style={[styles.button, atMin && styles.buttonDisabled]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        accessibilityState={{ disabled: atMin }}
      >
        <Text style={[styles.buttonText, atMin && styles.buttonTextDisabled]}>−</Text>
      </TouchableOpacity>
      <View style={styles.valueContainer}>
        <Text style={styles.value} accessibilityRole="text">
          {value}
        </Text>
      </View>
      <TouchableOpacity
        onPress={() => onChange(Math.min(max, value + 1))}
        disabled={atMax}
        style={[styles.button, atMax && styles.buttonDisabled]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        accessibilityState={{ disabled: atMax }}
      >
        <Text style={[styles.buttonText, atMax && styles.buttonTextDisabled]}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  } as ViewStyle,
  button: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.card,
  } as ViewStyle,
  buttonDisabled: {
    opacity: 0.3,
  } as ViewStyle,
  buttonText: {
    color: colors.accent,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  } as TextStyle,
  buttonTextDisabled: {
    color: colors.textSecondary,
  } as TextStyle,
  valueContainer: {
    minWidth: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  } as ViewStyle,
  value: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  } as TextStyle,
});
