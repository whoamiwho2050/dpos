export function formatDate(dateStr, style = 'date') {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return 'Invalid date';

  if (style === 'datetime') return d.toLocaleString();
  if (style === 'iso') return d.toISOString().slice(0, 10);
  return d.toLocaleDateString();
}
