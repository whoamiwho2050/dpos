import { Pool } from 'pg';
import { dbGet, dbRun } from '../db/helpers';

/**
 * Send a redemption confirmation push notification to a consumer.
 * Inserts a row into push_notifications — fire-and-forget.
 *
 * Message: "Your deal at [Venue] was redeemed — $X discount on $Y bill"
 */
export async function sendRedemptionConfirmation(
  pool: Pool,
  consumerId: number,
  venueId: number,
  discountCents: number,
  billCents: number
): Promise<void> {
  try {
    const venue = await dbGet(pool, 'SELECT name FROM venues WHERE id = $1', [venueId]);
    const venueName = venue?.name ?? 'the venue';

    const discountDollars = (discountCents / 100).toFixed(2);
    const billDollars = (billCents / 100).toFixed(2);

    const title = 'Redemption confirmed';
    const body = `Your deal at ${venueName} was redeemed — $${discountDollars} discount on $${billDollars} bill`;

    await dbRun(
      pool,
      `INSERT INTO push_notifications (consumer_id, type, title, body, data)
       VALUES ($1, 'order_status', $2, $3, $4)`,
      [
        consumerId,
        title,
        body,
        JSON.stringify({ venue_id: venueId, discount_cents: discountCents, bill_cents: billCents }),
      ]
    );
  } catch {
    // fire-and-forget
  }
}

/**
 * Send an order status update push notification to a consumer.
 * Inserts a row into push_notifications — fire-and-forget.
 */
export async function sendOrderStatusUpdate(
  pool: Pool,
  consumerId: number,
  orderId: number,
  status: string
): Promise<void> {
  try {
    const statusLabels: Record<string, string> = {
      pending: 'received',
      confirmed: 'confirmed',
      preparing: 'being prepared',
      ready: 'ready for pickup',
      collected: 'collected',
      cancelled: 'cancelled',
    };

    const statusLabel = statusLabels[status] ?? status;
    const title = 'Order update';
    const body = `Your order #${orderId} is now ${statusLabel}`;

    await dbRun(
      pool,
      `INSERT INTO push_notifications (consumer_id, type, title, body, data)
       VALUES ($1, 'order_status', $2, $3, $4)`,
      [
        consumerId,
        title,
        body,
        JSON.stringify({ order_id: orderId, status }),
      ]
    );
  } catch {
    // fire-and-forget
  }
}
