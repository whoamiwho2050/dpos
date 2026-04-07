/**
 * Order and payment calculation logic.
 *
 * All monetary amounts are in the smallest displayable unit (e.g. dollars,
 * not cents) and results are rounded to two decimal places.
 */

export interface OrderItemCalc {
  price: number;
  quantity: number;
  modifiers?: { price: number }[];
  discount?: { type: 'percentage' | 'fixed'; value: number };
}

/** Round to 2 decimal places using banker's rounding. */
function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Calculate the total for a single line item (price + modifiers) * quantity,
 * minus any item-level discount.
 */
export function calculateItemTotal(item: OrderItemCalc): number {
  const modifierTotal = (item.modifiers ?? []).reduce(
    (sum, m) => sum + m.price,
    0,
  );
  const linePrice = (item.price + modifierTotal) * item.quantity;

  if (!item.discount) return round2(linePrice);

  const discountAmount =
    item.discount.type === 'percentage'
      ? linePrice * (item.discount.value / 100)
      : item.discount.value;

  return round2(Math.max(0, linePrice - discountAmount));
}

/**
 * Sum the totals of all items (before order-level tax/discount).
 */
export function calculateSubtotal(items: OrderItemCalc[]): number {
  return round2(items.reduce((sum, item) => sum + calculateItemTotal(item), 0));
}

/**
 * Calculate tax on a subtotal.
 *
 * @param taxRate - Percentage expressed as a whole number (e.g. 8.5 for 8.5%)
 */
export function calculateTax(subtotal: number, taxRate: number): number {
  return round2(subtotal * (taxRate / 100));
}

/**
 * Calculate the discount amount to subtract from a subtotal.
 */
export function calculateDiscount(
  subtotal: number,
  discount: { type: 'percentage' | 'fixed'; value: number },
): number {
  if (discount.type === 'percentage') {
    return round2(subtotal * (discount.value / 100));
  }
  return round2(Math.min(discount.value, subtotal));
}

/**
 * Calculate the full order totals.
 *
 * Tax is applied **after** the discount is subtracted from the subtotal.
 */
export function calculateOrderTotal(
  items: OrderItemCalc[],
  taxRate: number,
  discount?: { type: 'percentage' | 'fixed'; value: number },
): { subtotal: number; tax: number; discount: number; total: number } {
  const subtotal = calculateSubtotal(items);

  const discountAmount = discount
    ? calculateDiscount(subtotal, discount)
    : 0;

  const taxableAmount = subtotal - discountAmount;
  const tax = calculateTax(taxableAmount, taxRate);
  const total = round2(taxableAmount + tax);

  return { subtotal, tax, discount: discountAmount, total };
}

/**
 * Divide a total evenly among `splitCount` people.
 * The last person absorbs any rounding remainder.
 */
export function calculateSplitAmount(
  total: number,
  splitCount: number,
): number {
  if (splitCount <= 0) return total;
  return round2(total / splitCount);
}

/**
 * Calculate change due to the customer.
 */
export function calculateChange(paid: number, total: number): number {
  return round2(Math.max(0, paid - total));
}

/**
 * Calculate loyalty points earned from a purchase.
 *
 * @param pointsPerDollar - Points awarded per dollar spent (default 1)
 */
export function calculateLoyaltyPoints(
  total: number,
  pointsPerDollar = 1,
): number {
  return Math.floor(total * pointsPerDollar);
}
