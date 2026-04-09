import { Pool } from 'pg';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { flagConsumer } from './trustService';

// ─── Disposable email domain list (extend as needed) ────────────────────────
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'tempmail.com', 'throwam.com',
  'yopmail.com', 'trashmail.com', 'sharklasers.com', 'guerrillamailblock.com',
  'grr.la', 'guerrillamail.info', 'guerrillamail.biz', 'guerrillamail.de',
  'guerrillamail.net', 'guerrillamail.org', 'spam4.me', 'dispostable.com',
  'maildrop.cc', 'fakeinbox.com', 'getairmail.com', 'discard.email',
]);

function isDisposableDomain(email: string): boolean {
  const domain = email.split('@')[1]?.toLowerCase();
  return domain ? DISPOSABLE_DOMAINS.has(domain) : false;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface FraudCheckResult {
  flagged: boolean;
  reasons: string[];
}

// ─── checkClaimAbuse ─────────────────────────────────────────────────────────

/**
 * Check whether a consumer is abusing the claim system.
 * Returns { flagged, reasons } — caller decides whether to block.
 * The spec says: block on low trust score; flag (but do not block) on no-show rate.
 */
export async function checkClaimAbuse(
  pool: Pool,
  consumerId: number
): Promise<FraudCheckResult> {
  const reasons: string[] = [];

  const [trust, noShowRow, totalClaimsRow] = await Promise.all([
    dbGet(
      pool,
      'SELECT trust_score, restricted_until FROM consumer_trust WHERE consumer_id = $1',
      [consumerId]
    ),
    dbGet(
      pool,
      `SELECT COUNT(*) as cnt FROM claimed_offers
       WHERE consumer_id = $1 AND status = 'expired'`,
      [consumerId]
    ),
    dbGet(
      pool,
      `SELECT COUNT(*) as cnt FROM claimed_offers
       WHERE consumer_id = $1 AND status IN ('claimed', 'redeemed', 'expired')`,
      [consumerId]
    ),
  ]);

  // Trust score too low
  if (trust && trust.trust_score < 50) {
    reasons.push('trust_score_below_threshold');
  }

  // Restriction window active
  if (trust?.restricted_until && new Date(trust.restricted_until) > new Date()) {
    reasons.push('consumer_restricted');
  }

  // No-show rate > 50%
  const expired: number = parseInt(noShowRow?.cnt || '0', 10);
  const total: number = parseInt(totalClaimsRow?.cnt || '0', 10);
  if (total >= 4 && expired / total > 0.5) {
    reasons.push('no_show_rate_exceeds_50_percent');
    // Fire-and-forget flag
    flagConsumer(pool, consumerId, 'high_no_show_rate').catch(() => {});
  }

  return { flagged: reasons.length > 0, reasons };
}

// ─── checkMultiAccountSignals ─────────────────────────────────────────────────

/**
 * Detect multi-account signals during registration.
 * Non-blocking — always returns result, never throws.
 */
export async function checkMultiAccountSignals(
  pool: Pool,
  email: string,
  phone?: string,
  deviceFingerprint?: string
): Promise<FraudCheckResult> {
  const reasons: string[] = [];

  try {
    // Disposable email domain
    if (isDisposableDomain(email)) {
      reasons.push('disposable_email_domain');
    }

    // Same phone number on a different account
    if (phone) {
      const phoneMatch = await dbGet(
        pool,
        `SELECT id FROM consumers WHERE phone = $1 AND email != $2 LIMIT 1`,
        [phone, email.trim().toLowerCase()]
      );
      if (phoneMatch) {
        reasons.push('phone_already_used_by_another_account');
      }
    }

    // Device fingerprint used by multiple accounts
    if (deviceFingerprint) {
      const deviceAccounts = await dbAll(
        pool,
        `SELECT DISTINCT consumer_id FROM device_fingerprints WHERE fingerprint_hash = $1`,
        [deviceFingerprint]
      );
      if (deviceAccounts.length > 0) {
        reasons.push('device_fingerprint_linked_to_existing_account');
      }
    }
  } catch {
    // Non-blocking — swallow errors
  }

  return { flagged: reasons.length > 0, reasons };
}

// ─── checkRedemptionAnomaly ───────────────────────────────────────────────────

/**
 * Detect anomalous redemption patterns by a staff member at a venue.
 * Checks:
 *  1. Staff with >20 redemptions in the last hour
 *  2. Same consumer redeemed at the same venue >3 times this week
 */
export async function checkRedemptionAnomaly(
  pool: Pool,
  vendorUserId: number,
  venueId: number,
  consumerId?: number
): Promise<FraudCheckResult> {
  const reasons: string[] = [];

  try {
    // Redemption velocity: >20 by this staff member in last hour
    const recentByStaff = await dbGet(
      pool,
      `SELECT COUNT(*) as cnt FROM redemptions
       WHERE redeemed_by = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
      [vendorUserId]
    );
    const staffCount = parseInt(recentByStaff?.cnt || '0', 10);
    if (staffCount > 20) {
      reasons.push('staff_redemption_velocity_exceeded_20_per_hour');
    }

    // Same consumer at same venue >3 times this week
    if (consumerId != null) {
      const consumerWeekly = await dbGet(
        pool,
        `SELECT COUNT(*) as cnt FROM redemptions
         WHERE consumer_id = $1 AND venue_id = $2
           AND created_at > NOW() - INTERVAL '7 days'`,
        [consumerId, venueId]
      );
      const weeklyCount = parseInt(consumerWeekly?.cnt || '0', 10);
      if (weeklyCount >= 3) {
        reasons.push('consumer_redeemed_at_same_venue_more_than_3_times_this_week');
        flagConsumer(pool, consumerId, 'repeat_venue_redemption').catch(() => {});
      }
    }
  } catch {
    // Non-blocking
  }

  return { flagged: reasons.length > 0, reasons };
}

// ─── checkPriceInflation ──────────────────────────────────────────────────────

/**
 * Detect suspicious price inflation before an offer goes active.
 * Flags if a menu item's price increased >30% within the 24 hours before
 * the offer was created/activated.
 */
export async function checkPriceInflation(
  pool: Pool,
  venueId: number,
  menuItemId: number,
  newPriceCents: number
): Promise<FraudCheckResult> {
  const reasons: string[] = [];

  try {
    // Get oldest price recorded in the last 24 hours to compare against newPrice
    const oldestRecent = await dbGet(
      pool,
      `SELECT old_price_cents FROM price_change_log
       WHERE venue_id = $1 AND menu_item_id = $2
         AND created_at > NOW() - INTERVAL '24 hours'
       ORDER BY created_at ASC
       LIMIT 1`,
      [venueId, menuItemId]
    );

    if (oldestRecent && oldestRecent.old_price_cents > 0) {
      const increase =
        (newPriceCents - oldestRecent.old_price_cents) / oldestRecent.old_price_cents;
      if (increase > 0.3) {
        reasons.push('price_increased_more_than_30_percent_within_24_hours');
      }
    }
  } catch {
    // Non-blocking
  }

  return { flagged: reasons.length > 0, reasons };
}

// ─── recordDeviceFingerprint ──────────────────────────────────────────────────

/**
 * Upsert a device fingerprint for a consumer.
 * Flags the consumer if they now have >3 distinct devices on record.
 */
export async function recordDeviceFingerprint(
  pool: Pool,
  consumerId: number,
  fingerprint: string,
  platform?: string
): Promise<void> {
  try {
    // Upsert: update last_seen_at if the fingerprint already exists for this consumer,
    // otherwise insert a new row.
    const existing = await dbGet(
      pool,
      `SELECT id FROM device_fingerprints
       WHERE consumer_id = $1 AND fingerprint_hash = $2`,
      [consumerId, fingerprint]
    );

    if (existing) {
      await dbRun(
        pool,
        `UPDATE device_fingerprints SET last_seen_at = NOW()
         WHERE consumer_id = $1 AND fingerprint_hash = $2`,
        [consumerId, fingerprint]
      );
    } else {
      await dbRun(
        pool,
        `INSERT INTO device_fingerprints (consumer_id, fingerprint_hash, platform, last_seen_at)
         VALUES ($1, $2, $3, NOW())`,
        [consumerId, fingerprint, platform ?? null]
      );
    }

    // Check total distinct devices for this consumer
    const deviceCount = await dbGet(
      pool,
      `SELECT COUNT(*) as cnt FROM device_fingerprints WHERE consumer_id = $1`,
      [consumerId]
    );
    const cnt = parseInt(deviceCount?.cnt || '0', 10);
    if (cnt > 3) {
      await flagConsumer(pool, consumerId, 'more_than_3_devices');
    }
  } catch {
    // Non-blocking
  }
}
