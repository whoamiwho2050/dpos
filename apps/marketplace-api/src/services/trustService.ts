import { Pool } from 'pg';
import { dbGet, dbRun } from '../db/helpers';

/**
 * Recalculate and persist consumer trust score.
 *
 * Score starts at 100 and adjusts based on:
 *  -5  per no-show
 *  -20 per chargeback
 *  +0.5 per month of account age (max +10)
 *  +1  per successful redemption (max +15)
 */
export async function updateConsumerTrust(pool: Pool, consumerId: number): Promise<number> {
  const [trustRow, consumerRow, redemptionRow] = await Promise.all([
    dbGet(
      pool,
      'SELECT no_show_count, chargeback_count FROM consumer_trust WHERE consumer_id = $1',
      [consumerId]
    ),
    dbGet(pool, 'SELECT created_at FROM consumers WHERE id = $1', [consumerId]),
    dbGet(
      pool,
      `SELECT COUNT(*) as cnt FROM redemptions
       JOIN claimed_offers co ON redemptions.claimed_offer_id = co.id
       WHERE co.consumer_id = $1`,
      [consumerId]
    ),
  ]);

  if (!trustRow || !consumerRow) return 100;

  const noShows: number = trustRow.no_show_count ?? 0;
  const chargebacks: number = trustRow.chargeback_count ?? 0;

  const accountAgeMs = Date.now() - new Date(consumerRow.created_at).getTime();
  const accountAgeMonths = accountAgeMs / (1000 * 60 * 60 * 24 * 30.44);
  const ageBonus = Math.min(accountAgeMonths * 0.5, 10);

  const redemptionCount: number = parseInt(redemptionRow?.cnt || '0', 10);
  const redemptionBonus = Math.min(redemptionCount, 15);

  const score = Math.max(
    0,
    Math.min(100, 100 - noShows * 5 - chargebacks * 20 + ageBonus + redemptionBonus)
  );
  const rounded = Math.round(score * 100) / 100;

  await dbRun(
    pool,
    `UPDATE consumer_trust SET trust_score = $1, updated_at = NOW() WHERE consumer_id = $2`,
    [rounded, consumerId]
  );

  return rounded;
}

/**
 * Recalculate and persist venue trust score.
 *
 * Score starts at 100 and adjusts based on:
 *  +20 if ABN verified
 *  +up to 15 for review quality (avg_rating / 5 * 15)
 *  -5  per complaint (open dispute against the venue)
 */
export async function updateVenueTrust(pool: Pool, venueId: number): Promise<number> {
  const [trustRow, venueRow, complaintsRow] = await Promise.all([
    dbGet(pool, 'SELECT abn_verified FROM venue_trust WHERE venue_id = $1', [venueId]),
    dbGet(pool, 'SELECT avg_rating FROM venues WHERE id = $1', [venueId]),
    dbGet(
      pool,
      `SELECT COUNT(*) as cnt FROM disputes
       WHERE against_type = 'venue' AND against_id = $1 AND status != 'resolved'`,
      [venueId]
    ),
  ]);

  if (!trustRow) return 100;

  const abnBonus = trustRow.abn_verified ? 20 : 0;
  const avgRating: number = parseFloat(venueRow?.avg_rating || '0');
  const reviewBonus = (avgRating / 5) * 15;
  const complaintsCount: number = parseInt(complaintsRow?.cnt || '0', 10);
  const complaintPenalty = complaintsCount * 5;

  const score = Math.max(
    0,
    Math.min(100, 100 + abnBonus + reviewBonus - complaintPenalty)
  );
  const rounded = Math.round(score * 100) / 100;

  await dbRun(
    pool,
    `UPDATE venue_trust SET trust_score = $1, updated_at = NOW() WHERE venue_id = $2`,
    [rounded, venueId]
  );

  return rounded;
}

/**
 * Returns true if the consumer should be blocked from claiming deals.
 * Blocks when trust_score < 50 OR restricted_until is in the future.
 */
export async function isConsumerRestricted(pool: Pool, consumerId: number): Promise<boolean> {
  const trust = await dbGet(
    pool,
    'SELECT trust_score, restricted_until FROM consumer_trust WHERE consumer_id = $1',
    [consumerId]
  );
  if (!trust) return false;

  if (trust.trust_score < 50) return true;
  if (trust.restricted_until && new Date(trust.restricted_until) > new Date()) return true;

  return false;
}

/**
 * Returns true if the venue is currently suspended.
 */
export async function isVenueRestricted(pool: Pool, venueId: number): Promise<boolean> {
  const trust = await dbGet(
    pool,
    'SELECT suspended_until FROM venue_trust WHERE venue_id = $1',
    [venueId]
  );
  if (!trust) return false;

  return trust.suspended_until != null && new Date(trust.suspended_until) > new Date();
}

/**
 * Append a flag string to consumer_trust.flags array.
 * Creates the trust row if missing.
 */
export async function flagConsumer(
  pool: Pool,
  consumerId: number,
  flag: string,
  _reason?: string
): Promise<void> {
  await dbRun(
    pool,
    `INSERT INTO consumer_trust (consumer_id, flags)
     VALUES ($1, ARRAY[$2::TEXT])
     ON CONFLICT (consumer_id) DO UPDATE
       SET flags = array_append(consumer_trust.flags, $2::TEXT),
           updated_at = NOW()`,
    [consumerId, flag]
  );
}

/**
 * Append a flag string to venue_trust.flags array.
 * Creates the trust row if missing.
 */
export async function flagVenue(
  pool: Pool,
  venueId: number,
  flag: string,
  _reason?: string
): Promise<void> {
  await dbRun(
    pool,
    `INSERT INTO venue_trust (venue_id, flags)
     VALUES ($1, ARRAY[$2::TEXT])
     ON CONFLICT (venue_id) DO UPDATE
       SET flags = array_append(venue_trust.flags, $2::TEXT),
           updated_at = NOW()`,
    [venueId, flag]
  );
}
