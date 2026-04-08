import React from 'react';
import { Badge } from './Badge';

type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

interface StatusChipProps {
  status: OrderStatus;
}

const STATUS_MAP: Record<OrderStatus, { label: string; color: 'warning' | 'accent' | 'success' | 'muted' | 'error' }> = {
  pending: { label: 'Pending', color: 'warning' },
  preparing: { label: 'Preparing', color: 'accent' },
  ready: { label: 'Ready', color: 'success' },
  completed: { label: 'Completed', color: 'muted' },
  cancelled: { label: 'Cancelled', color: 'error' },
};

export function StatusChip({ status }: StatusChipProps) {
  const config = STATUS_MAP[status] ?? { label: status, color: 'muted' as const };
  return <Badge label={config.label} color={config.color} />;
}
