/** GitHub-dark inspired theme for super admin screens */
export const SA_COLORS = {
  background: '#0d1117',
  card: '#161b22',
  cardHover: '#1c2333',
  accent: '#58a6ff',
  accentMuted: '#388bfd33',
  text: '#f0f6fc',
  textSecondary: '#8b949e',
  border: '#30363d',
  success: '#3fb950',
  successMuted: '#3fb95022',
  warning: '#d29922',
  warningMuted: '#d2992222',
  error: '#f85149',
  errorMuted: '#f8514922',
  info: '#58a6ff',
  infoMuted: '#58a6ff22',
} as const;

export const SA_PLAN_COLORS: Record<string, { bg: string; text: string }> = {
  basic: { bg: '#8b949e33', text: '#8b949e' },
  pro: { bg: '#58a6ff22', text: '#58a6ff' },
  enterprise: { bg: '#bc8cff22', text: '#bc8cff' },
};

export const SA_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  active: { bg: '#3fb95022', text: '#3fb950' },
  trial: { bg: '#58a6ff22', text: '#58a6ff' },
  suspended: { bg: '#f8514922', text: '#f85149' },
  cancelled: { bg: '#8b949e33', text: '#8b949e' },
  past_due: { bg: '#d2992222', text: '#d29922' },
  open: { bg: '#58a6ff22', text: '#58a6ff' },
  in_progress: { bg: '#d2992222', text: '#d29922' },
  resolved: { bg: '#3fb95022', text: '#3fb950' },
  closed: { bg: '#8b949e33', text: '#8b949e' },
  expired: { bg: '#8b949e33', text: '#8b949e' },
};

export const SA_PRIORITY_COLORS: Record<string, { bg: string; text: string }> = {
  low: { bg: '#8b949e33', text: '#8b949e' },
  medium: { bg: '#58a6ff22', text: '#58a6ff' },
  high: { bg: '#d2992222', text: '#d29922' },
  critical: { bg: '#f8514922', text: '#f85149' },
};

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function formatCurrency(amount: number): string {
  return '$' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function daysUntil(dateStr: string): number {
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}
