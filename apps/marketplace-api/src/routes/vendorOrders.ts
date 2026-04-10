import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import axios from 'axios';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { requireVendor } from '../middleware/auth';
import { config } from '../config';

export default function vendorOrderRoutes(pool: Pool) {
  const router = Router();

  async function injectOrderToPOS(order: any, items: any[], venue: any) {
    if (!venue.tkawa_tenant_id || !venue.is_tkawa_pos) return null;
    const posItems = items.map(item => ({
      pos_item_id: item.pos_item_id || null,
      name: item.name,
      quantity: item.quantity,
      unit_price_cents: item.unit_price_cents,
      notes: item.notes || null,
    }));
    try {
      const { data } = await axios.post(
        `${config.posApiBaseUrl}/api/pos/marketplace/inject-order`,
        {
          marketplace_order_id: order.id,
          tenant_id: venue.tkawa_tenant_id,
          items: posItems,
          customer_name: order.consumer_name || 'Marketplace Customer',
          customer_phone: order.consumer_phone || null,
          pickup_time: order.pickup_time || null,
          special_instructions: order.special_instructions || null,
          discount_cents: order.discount_cents || 0,
          total_cents: order.total_cents || 0,
        },
        { headers: { 'X-Sync-Api-Key': config.syncApiKey }, timeout: 8000 }
      );
      return data.pos_order_id || null;
    } catch (err: any) {
      console.error('[VendorOrders] Failed to inject order to POS:', err.message);
      return null;
    }
  }

  // --- List orders for venue ---
  router.get('/api/vendor/orders', requireVendor, async (req: Request, res: Response) => {
    try {
      const { status } = req.query;
      let sql = `SELECT o.*, c.name as consumer_name, c.phone as consumer_phone
                 FROM takeaway_orders o JOIN consumers c ON o.consumer_id = c.id
                 WHERE o.venue_id = $1`;
      const params: any[] = [req.vendorUser!.venue_id];

      if (status) {
        sql += ` AND o.status = $2`;
        params.push(status);
      }
      sql += ' ORDER BY o.created_at DESC LIMIT 50';

      const orders = await dbAll(pool, sql, params);
      res.json({ orders });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Order detail ---
  router.get('/api/vendor/orders/:id', requireVendor, async (req: Request, res: Response) => {
    try {
      const order = await dbGet(pool,
        `SELECT o.*, c.name as consumer_name, c.phone as consumer_phone
         FROM takeaway_orders o JOIN consumers c ON o.consumer_id = c.id
         WHERE o.id = $1 AND o.venue_id = $2`,
        [req.params.id, req.vendorUser!.venue_id]
      );
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      const items = await dbAll(pool, 'SELECT * FROM takeaway_order_items WHERE order_id = $1', [order.id]);
      res.json({ order: { ...order, items } });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Update order status ---
  // Allowed transitions: pending→confirmed, pending→cancelled,
  //                      confirmed→preparing, confirmed→cancelled,
  //                      preparing→ready, ready→collected
  router.put('/api/vendor/orders/:id/status', requireVendor, async (req: Request, res: Response) => {
    const { status } = req.body;
    const validTransitions: Record<string, string[]> = {
      pending: ['confirmed', 'cancelled'],
      confirmed: ['preparing', 'cancelled'],
      preparing: ['ready'],
      ready: ['collected'],
    };
    try {
      const order = await dbGet(pool,
        `SELECT o.*, c.name as consumer_name, c.phone as consumer_phone
         FROM takeaway_orders o JOIN consumers c ON o.consumer_id = c.id
         WHERE o.id = $1 AND o.venue_id = $2`,
        [req.params.id, req.vendorUser!.venue_id]
      );
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const allowed = validTransitions[order.status];
      if (!allowed || !allowed.includes(status)) {
        res.status(400).json({ error: `Cannot transition from ${order.status} to ${status}` });
        return;
      }

      await dbRun(pool,
        'UPDATE takeaway_orders SET status = $1, updated_at = NOW() WHERE id = $2',
        [status, req.params.id]
      );

      // When confirming, inject order into POS if venue is POS-linked
      if (status === 'confirmed') {
        const venue = await dbGet(pool,
          'SELECT id, tkawa_tenant_id, is_tkawa_pos FROM venues WHERE id = $1',
          [order.venue_id]
        );
        if (venue && venue.is_tkawa_pos) {
          const items = await dbAll(pool,
            `SELECT oi.*, mi.pos_item_id
             FROM takeaway_order_items oi
             LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
             WHERE oi.order_id = $1`,
            [order.id]
          );
          const posOrderId = await injectOrderToPOS(order, items, venue);
          if (posOrderId) {
            await dbRun(pool,
              'UPDATE takeaway_orders SET pos_order_id = $1 WHERE id = $2',
              [posOrderId, order.id]
            );
          }
        }
      }

      res.json({ status });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
