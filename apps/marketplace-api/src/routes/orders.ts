import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll } from '../db/helpers';
import { requireConsumer } from '../middleware/auth';

export default function orderRoutes(pool: Pool) {
  const router = Router();

  // --- Create takeaway order ---
  router.post('/api/orders', requireConsumer, async (req: Request, res: Response) => {
    const { venue_id, payment_method, pickup_time, special_instructions, claimed_offer_id, items } = req.body;

    if (!venue_id || !items || items.length === 0) {
      return res.status(400).json({ error: 'venue_id and at least one item are required' });
    }
    if (!payment_method || !['wallet', 'stripe'].includes(payment_method)) {
      return res.status(400).json({ error: 'payment_method must be wallet or stripe' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Calculate totals
      let subtotalCents = 0;
      const orderItems: any[] = [];

      for (const item of items) {
        const menuItem = await client.query(
          `SELECT id, name, price_cents, marketplace_price_cents, is_available, is_visible_marketplace
           FROM menu_items WHERE id = $1 AND venue_id = $2`,
          [item.menu_item_id, venue_id]
        );
        if (!menuItem.rows[0]) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: `Menu item ${item.menu_item_id} not found` });
        }
        if (!menuItem.rows[0].is_available || !menuItem.rows[0].is_visible_marketplace) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: `Menu item ${menuItem.rows[0].name} is not available` });
        }

        const priceCents = menuItem.rows[0].marketplace_price_cents || menuItem.rows[0].price_cents;
        const qty = item.quantity || 1;
        subtotalCents += priceCents * qty;

        orderItems.push({
          menu_item_id: item.menu_item_id,
          name: menuItem.rows[0].name,
          quantity: qty,
          unit_price_cents: priceCents,
          modifiers: JSON.stringify(item.modifiers || []),
          notes: item.notes || null,
        });
      }

      // Validate and apply claimed offer discount
      let discountCents = 0;
      let validClaimedOfferId: number | null = null;

      if (claimed_offer_id) {
        const claimed = await client.query(
          `SELECT co.id, co.offer_id, co.status, o.discount_type, o.discount_value
           FROM claimed_offers co
           JOIN offers o ON o.id = co.offer_id
           WHERE co.id = $1 AND co.consumer_id = $2 AND co.status = 'claimed'`,
          [claimed_offer_id, req.consumer!.id]
        );
        if (claimed.rows[0]) {
          validClaimedOfferId = claimed.rows[0].id;
          const { discount_type, discount_value } = claimed.rows[0];
          if (discount_type === 'percent') {
            discountCents = Math.round(subtotalCents * (parseFloat(discount_value) / 100));
          } else if (discount_type === 'fixed') {
            discountCents = Math.min(parseInt(discount_value, 10) || 0, subtotalCents);
          }
        }
        // If claimed_offer_id is invalid, silently ignore it rather than FK error
      }

      const totalCents = Math.max(0, subtotalCents - discountCents);

      // Create order
      const orderResult = await client.query(
        `INSERT INTO takeaway_orders
         (venue_id, consumer_id, claimed_offer_id, status, subtotal_cents, discount_cents, total_cents, payment_method, pickup_time, special_instructions)
         VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8, $9) RETURNING id`,
        [venue_id, req.consumer!.id, validClaimedOfferId, subtotalCents, discountCents, totalCents, payment_method, pickup_time || null, special_instructions || null]
      );
      const orderId = orderResult.rows[0].id;

      // Create order items
      for (const oi of orderItems) {
        await client.query(
          `INSERT INTO takeaway_order_items (order_id, menu_item_id, name, quantity, unit_price_cents, modifiers, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [orderId, oi.menu_item_id, oi.name, oi.quantity, oi.unit_price_cents, oi.modifiers, oi.notes]
        );
      }

      await client.query('COMMIT');

      // Fetch complete order
      const order = await dbGet(
        pool,
        `SELECT o.*, v.name as venue_name FROM takeaway_orders o JOIN venues v ON o.venue_id = v.id WHERE o.id = $1`,
        [orderId]
      );
      const fetchedItems = await dbAll(pool, 'SELECT * FROM takeaway_order_items WHERE order_id = $1', [orderId]);

      res.status(201).json({ order: { ...order, items: fetchedItems } });
    } catch (err: any) {
      await client.query('ROLLBACK');
      res.status(500).json({ error: err.message });
    } finally {
      client.release();
    }
  });

  // --- Order detail ---
  router.get('/api/orders/:id', requireConsumer, async (req: Request, res: Response) => {
    try {
      const order = await dbGet(
        pool,
        `SELECT o.*, v.name as venue_name, v.slug as venue_slug, v.image_url as venue_image
         FROM takeaway_orders o JOIN venues v ON o.venue_id = v.id
         WHERE o.id = $1 AND o.consumer_id = $2`,
        [req.params.id, req.consumer!.id]
      );
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      const items = await dbAll(pool, 'SELECT * FROM takeaway_order_items WHERE order_id = $1', [order.id]);
      res.json({ order: { ...order, items } });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Order history ---
  router.get('/api/orders', requireConsumer, async (req: Request, res: Response) => {
    try {
      const orders = await dbAll(
        pool,
        `SELECT o.id, o.status, o.total_cents, o.pickup_time, o.created_at,
                v.name as venue_name, v.slug as venue_slug, v.image_url as venue_image
         FROM takeaway_orders o JOIN venues v ON o.venue_id = v.id
         WHERE o.consumer_id = $1 ORDER BY o.created_at DESC`,
        [req.consumer!.id]
      );
      res.json({ orders });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
