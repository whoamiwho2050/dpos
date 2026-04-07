import React from 'react';
import { Text, StyleSheet, TextStyle } from 'react-native';
import { colors, fontSize as themeFontSize, fontWeight } from './theme';

type PriceSize = 'sm' | 'md' | 'lg' | 'xl';

export interface PriceDisplayProps {
  amount: number;
  currency?: string;
  size?: PriceSize;
  crossed?: boolean;
  color?: string;
  accessibilityLabel?: string;
}

const sizeMap: Record<PriceSize, number> = {
  sm: themeFontSize.sm,
  md: themeFontSize.lg,
  lg: themeFontSize.xxl,
  xl: themeFontSize.display,
};

function formatPrice(amount: number, currency: string): string {
  const symbols: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    JPY: '¥',
    KES: 'KSh',
  };
  const symbol = symbols[currency] ?? currency + ' ';
  const formatted = Math.abs(amount).toFixed(2);
  const prefix = amount < 0 ? '-' : '';
  return `${prefix}${symbol}${formatted}`;
}

export function PriceDisplay({
  amount,
  currency = 'USD',
  size = 'md',
  crossed = false,
  color = colors.text,
  accessibilityLabel,
}: PriceDisplayProps) {
  const formatted = formatPrice(amount, currency);

  return (
    <Text
      style={[
        styles.price,
        {
          fontSize: sizeMap[size],
          color: crossed ? colors.textSecondary : color,
          textDecorationLine: crossed ? 'line-through' : 'none',
        },
      ]}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? `${formatted}`}
    >
      {formatted}
    </Text>
  );
}

const styles = StyleSheet.create({
  price: {
    fontWeight: fontWeight.semibold,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
});
