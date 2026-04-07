import React from 'react';
import { View, Text, Image, StyleSheet, ViewStyle, TextStyle, ImageStyle } from 'react-native';
import { colors, fontSize, fontWeight, borderRadius } from './theme';

type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  name: string;
  imageUrl?: string;
  size?: AvatarSize;
  accessibilityLabel?: string;
}

const sizeMap: Record<AvatarSize, { container: number; font: number }> = {
  sm: { container: 32, font: fontSize.sm },
  md: { container: 40, font: fontSize.md },
  lg: { container: 56, font: fontSize.xxl },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return (parts[0]?.substring(0, 2) ?? '').toUpperCase();
}

function getColorFromName(name: string): string {
  const palette = [
    '#6c63ff', '#00c853', '#ffa726', '#ef5350',
    '#42a5f5', '#ab47bc', '#26a69a', '#ec407a',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length]!;
}

export function Avatar({
  name,
  imageUrl,
  size = 'md',
  accessibilityLabel,
}: AvatarProps) {
  const s = sizeMap[size];
  const containerSize = { width: s.container, height: s.container, borderRadius: s.container / 2 };

  if (imageUrl) {
    return (
      <Image
        source={{ uri: imageUrl }}
        style={[styles.image, containerSize as ImageStyle]}
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel ?? name}
      />
    );
  }

  return (
    <View
      style={[styles.fallback, containerSize, { backgroundColor: getColorFromName(name) }]}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? name}
    >
      <Text style={[styles.initials, { fontSize: s.font }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    resizeMode: 'cover',
  } as ImageStyle,
  fallback: {
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  initials: {
    color: '#ffffff',
    fontWeight: fontWeight.semibold,
  } as TextStyle,
});
