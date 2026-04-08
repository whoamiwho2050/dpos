import React from 'react';
import { useTheme } from '@/lib/theme';
import { icons } from 'lucide-react-native';

export type IconName = keyof typeof icons;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, color, strokeWidth = 2 }: IconProps) {
  const theme = useTheme();
  const LucideIcon = icons[name];

  if (!LucideIcon) return null;

  return <LucideIcon size={size} color={color ?? theme.text} strokeWidth={strokeWidth} />;
}
