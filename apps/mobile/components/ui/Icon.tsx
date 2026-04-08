import React from 'react';
import { useTheme } from '@/lib/theme';
import {
  Monitor,
  ClipboardList,
  LayoutGrid,
  TrendingUp,
  MoreHorizontal,
  UtensilsCrossed,
  ShoppingCart,
  Clock,
  User,
  LayoutDashboard,
  Building2,
  CreditCard,
  Activity,
  Search,
  AlertCircle,
  Plus,
  ChefHat,
  ShoppingBag,
  Trash2,
  PenLine,
  Check,
  Package,
  Users,
  UserRound,
  Heart,
  Gift,
  Receipt,
  BarChart3,
  Settings,
  Printer,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideProps,
} from 'lucide-react-native';

const ICON_MAP = {
  Monitor,
  ClipboardList,
  LayoutGrid,
  TrendingUp,
  MoreHorizontal,
  UtensilsCrossed,
  ShoppingCart,
  Clock,
  User,
  LayoutDashboard,
  Building2,
  CreditCard,
  Activity,
  Search,
  AlertCircle,
  Plus,
  ChefHat,
  ShoppingBag,
  Trash2,
  PenLine,
  Check,
  Package,
  Users,
  UserRound,
  Heart,
  Gift,
  Receipt,
  BarChart3,
  Settings,
  Printer,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} as const;

export type IconName = keyof typeof ICON_MAP;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, color, strokeWidth = 2 }: IconProps) {
  const theme = useTheme();
  const LucideIcon = ICON_MAP[name];

  if (!LucideIcon) return null;

  return <LucideIcon size={size} color={color ?? theme.text} strokeWidth={strokeWidth} />;
}
