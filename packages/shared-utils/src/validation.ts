/**
 * Pure input-validation helpers.
 *
 * These intentionally have **no** framework dependency so they can be used
 * in Express middleware, React form validation, or React Native alike.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s\-().]{7,20}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Validate an email address (basic RFC-style check, not exhaustive).
 */
export function validateEmail(email: string): boolean {
  return EMAIL_RE.test(email);
}

/**
 * Validate a phone number (international or local formats).
 */
export function validatePhone(phone: string): boolean {
  return PHONE_RE.test(phone);
}

/**
 * Validate a password against common strength requirements.
 *
 * Rules:
 * - At least 8 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one digit
 */
export function validatePassword(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain at least one digit');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate a URL-safe slug (lowercase alphanumeric with hyphens).
 */
export function validateSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

/**
 * Validate that a currency amount is a finite non-negative number
 * with at most two decimal places.
 */
export function validateCurrency(amount: number): boolean {
  if (!Number.isFinite(amount) || amount < 0) return false;
  // Check at most 2 decimal places
  return Math.round(amount * 100) === amount * 100;
}

/**
 * Return an error message if `value` is empty / null / undefined, else null.
 */
export function validateRequired(
  value: unknown,
  fieldName: string,
): string | null {
  if (value === undefined || value === null || value === '') {
    return `${fieldName} is required`;
  }
  return null;
}

/**
 * Return an error message if `value` is shorter than `min`, else null.
 */
export function validateMinLength(
  value: string,
  min: number,
  fieldName: string,
): string | null {
  if (value.length < min) {
    return `${fieldName} must be at least ${min} characters`;
  }
  return null;
}

/**
 * Return an error message if `value` is longer than `max`, else null.
 */
export function validateMaxLength(
  value: string,
  max: number,
  fieldName: string,
): string | null {
  if (value.length > max) {
    return `${fieldName} must be at most ${max} characters`;
  }
  return null;
}

/**
 * Return an error message if `value` is not in the `allowed` list, else null.
 */
export function validateEnum(
  value: string,
  allowed: string[],
  fieldName: string,
): string | null {
  if (!allowed.includes(value)) {
    return `${fieldName} must be one of: ${allowed.join(', ')}`;
  }
  return null;
}
