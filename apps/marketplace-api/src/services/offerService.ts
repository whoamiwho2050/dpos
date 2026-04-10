import crypto from 'crypto';
import { Pool } from 'pg';
import { dbGet } from '../db/helpers';

export function generateQrToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function generateShortCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export async function validateOfferForClaiming(
  pool: Pool,
  offerId: number,
  consumerId: number
): Promise<{ valid: boolean; error?: string; offer?: any }> {
  const offer = await dbGet(pool, 'SELECT * FROM offers WHERE id = $1', [offerId]);
  if (!offer) return { valid: false, error: 'Offer not found' };
  if (offer.status !== 'active') return { valid: false, error: 'Offer is not active' };
  if (offer.valid_until && new Date(offer.valid_until) < new Date()) {
    return { valid: false, error: 'Offer has expired' };
  }
  if (offer.max_redemptions && offer.redemption_count >= offer.max_redemptions) {
    return { valid: false, error: 'Offer has reached maximum redemptions' };
  }

  // Check active claims limit (max 2 per consumer)
  const activeClaims = await dbGet(
    pool,
    `SELECT COUNT(*) as cnt FROM claimed_offers
     WHERE consumer_id = $1 AND status = 'claimed'`,
    [consumerId]
  );
  if (parseInt(activeClaims?.cnt || '0', 10) >= 2) {
    return { valid: false, error: 'Maximum 2 active claims allowed' };
  }

  return { valid: true, offer };
}

export function computeDiscountCents(
  offer: any,
  billAmountCents: number,
  timeslot?: any
): number {
  const discountValue = timeslot ? timeslot.discount_value : offer.discount_value;

  if (offer.discount_type === 'percent') {
    return Math.round(billAmountCents * (discountValue / 100));
  }
  if (offer.discount_type === 'fixed') {
    return Math.round(discountValue * 100); // discount_value stored as dollars
  }
  if (offer.discount_type === 'time_based' && timeslot) {
    return Math.round(billAmountCents * (discountValue / 100));
  }
  return 0;
}
