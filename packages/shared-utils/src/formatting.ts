/**
 * Formatting utilities shared across web, API, and mobile.
 */

/**
 * Format a numeric amount as a currency string.
 *
 * @param amount  - The value to format (e.g. 12.5)
 * @param currency - ISO 4217 code (default "USD")
 * @param locale   - BCP 47 locale (default "en-US")
 */
export function formatCurrency(
  amount: number,
  currency = 'USD',
  locale = 'en-US',
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(amount);
}

/**
 * Format a date value.
 *
 * @param date   - ISO string or Date object
 * @param format - 'short' (MM/DD/YYYY), 'long' (Month DD, YYYY), or 'iso' (YYYY-MM-DD)
 */
export function formatDate(
  date: string | Date,
  format: 'short' | 'long' | 'iso' = 'short',
): string {
  const d = typeof date === 'string' ? new Date(date) : date;

  switch (format) {
    case 'iso':
      return d.toISOString().slice(0, 10);
    case 'long':
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    case 'short':
    default:
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
  }
}

/**
 * Format a time value.
 *
 * @param date   - ISO string or Date object
 * @param format - '12h' or '24h'
 */
export function formatTime(
  date: string | Date,
  format: '12h' | '24h' = '12h',
): string {
  const d = typeof date === 'string' ? new Date(date) : date;

  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: format === '12h',
  });
}

/**
 * Format a full date-time string (short date + 12h time).
 */
export function formatDateTime(date: string | Date): string {
  return `${formatDate(date, 'short')} ${formatTime(date, '12h')}`;
}

/**
 * Format an order number with an optional prefix.
 *
 * @example formatOrderNumber(42)       // "#0042"
 * @example formatOrderNumber(42, 'ORD') // "ORD-0042"
 */
export function formatOrderNumber(
  orderNumber: string | number,
  prefix?: string,
): string {
  const num =
    typeof orderNumber === 'string'
      ? orderNumber.padStart(4, '0')
      : String(orderNumber).padStart(4, '0');

  return prefix ? `${prefix}-${num}` : `#${num}`;
}

/**
 * Format a phone number for display.
 *
 * Basic formatter: if the input is 10 digits, returns (XXX) XXX-XXXX.
 * Otherwise returns the input unchanged.
 */
export function formatPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

/**
 * Truncate text to `maxLength` and append an ellipsis if needed.
 */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + '\u2026';
}

/**
 * Convert a string to a URL-safe slug.
 *
 * @example slugify('Grilled Chicken Sandwich') // "grilled-chicken-sandwich"
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
