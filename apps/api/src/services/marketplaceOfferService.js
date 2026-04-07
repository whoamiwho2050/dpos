/**
 * Offer validation and discount math (venue-funded discounts; platform commission on offer row).
 */

function parseTimeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function isWithinDailyWindow(now, dailyStart, dailyEnd) {
  const startM = parseTimeToMinutes(dailyStart);
  const endM = parseTimeToMinutes(dailyEnd);
  if (startM === null && endM === null) return true;
  if (startM === null || endM === null) return true;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (startM <= endM) return cur >= startM && cur <= endM;
  return cur >= startM || cur <= endM;
}

function computeDiscountCents(offer, billSubtotal) {
  const bill = Number(billSubtotal);
  if (!Number.isFinite(bill) || bill < 0) return 0;
  const minBill = offer.min_bill_amount != null ? Number(offer.min_bill_amount) : 0;
  if (bill < minBill) return 0;

  let discountDollars = 0;
  if (offer.discount_type === 'percent') {
    const pct = Number(offer.discount_value);
    discountDollars = bill * (pct / 100);
    if (offer.max_discount_amount != null) {
      discountDollars = Math.min(discountDollars, Number(offer.max_discount_amount));
    }
  } else {
    discountDollars = Math.min(Number(offer.discount_value), bill);
  }
  return Math.round(discountDollars * 100);
}

function validateOfferForRedemption(offer, now = new Date()) {
  if (!offer || offer.status !== 'active') {
    return { ok: false, error: 'Offer is not active' };
  }
  if (offer.starts_at) {
    const s = new Date(offer.starts_at);
    if (now < s) return { ok: false, error: 'Offer has not started' };
  }
  if (offer.ends_at) {
    const e = new Date(offer.ends_at);
    if (now > e) return { ok: false, error: 'Offer has expired' };
  }
  if (offer.daily_start_time || offer.daily_end_time) {
    if (!isWithinDailyWindow(now, offer.daily_start_time, offer.daily_end_time)) {
      return { ok: false, error: 'Outside valid hours for this offer' };
    }
  }
  if (offer.capacity_total != null) {
    const cap = Number(offer.capacity_total);
    const used = Number(offer.capacity_used || 0);
    if (used >= cap) return { ok: false, error: 'Offer capacity reached' };
  }
  return { ok: true };
}

module.exports = {
  computeDiscountCents,
  validateOfferForRedemption,
  parseTimeToMinutes,
};
