import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import { dbGet, dbAll, dbRun } from '../db/helpers';
import { requireVendor } from '../middleware/auth';

export default function vendorOrderRoutes(pool: Pool) {
  const router = Router();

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
        'SELECT * FROM takeaway_orders WHERE id = $1 AND venue_id = $2',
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
      res.json({ status });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
