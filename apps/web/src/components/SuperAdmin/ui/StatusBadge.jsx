import React from 'react';

const STATUS_COLORS = {
  // Subscription / tenant status
  active: 'bg-emerald-100 text-emerald-700',
  trial: 'bg-blue-100 text-blue-700',
  suspended: 'bg-amber-100 text-amber-700',
  cancelled: 'bg-red-100 text-red-700',

  // Marketplace
  pending: 'bg-amber-100 text-amber-700',

  // Ticket status
  open: 'bg-blue-100 text-blue-700',
  in_progress: 'bg-amber-100 text-amber-700',
  resolved: 'bg-emerald-100 text-emerald-700',
  closed: 'bg-gray-100 text-gray-700',

  // Priority
  critical: 'bg-red-100 text-red-700',
  high: 'bg-orange-100 text-orange-700',
  medium: 'bg-amber-100 text-amber-700',
  low: 'bg-blue-100 text-blue-700',

  // Plan
  basic: 'bg-gray-100 text-gray-700',
  pro: 'bg-indigo-100 text-indigo-700',
  enterprise: 'bg-violet-100 text-violet-700',
};

export default function StatusBadge({ status, size = 'sm', icon: Icon }) {
  const color = STATUS_COLORS[status] || 'bg-gray-100 text-gray-700';
  const sizeClass = size === 'xs' ? 'text-[10px]' : 'text-xs';

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${sizeClass} font-medium ${color}`}>
      {Icon && <Icon size={12} />}
      {status?.replace(/_/g, ' ')}
    </span>
  );
}
