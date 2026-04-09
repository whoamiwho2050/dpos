// apps/api/src/routes/posMarketplace.js
const express = require('express');
const marketplaceSync = require('../services/marketplaceSync');

module.exports = function posMarketplaceRoutes(db, { authenticateToken }) {
  const router = express.Router();

  function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
  }
  function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) reject(err); else resolve(this);
      });
    });
  }
  function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
  }

  // --- Validate + apply marketplace discount at POS checkout ---
  router.post('/api/pos/marketplace/redeem', authenticateToken, async (req, res) => {
    const { code, order_id, bill_amount_cents } = req.body;
    if (!code) return res.status(400).json({ error: 'code is required' });

    try {
      // Call marketplace API to process the redemption
      const result = await marketplaceSync.syncRedemption(code, bill_amount_cents || 0, order_id || null);
      if (!result || result.error) {
        return res.status(400).json({ error: result?.error || 'Redemption failed' });
      }

      // Apply discount to POS order if order_id provided
      if (order_id && result.discount_applied_cents) {
        await dbRun(
          `UPDATE orders SET discount_amount = COALESCE(discount_amount, 0) + ?,
           marketplace_redemption_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [result.discount_applied_cents / 100, result.redemption_id || null, order_id]
        );
      }

      res.json({
        success: true,
        discount_applied_cents: result.discount_applied_cents,
        redemption_id: result.redemption_id,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Receive marketplace takeaway order and inject into POS ---
  router.post('/api/pos/marketplace/inject-order', async (req, res) => {
    const syncKey = req.headers['x-sync-api-key'];
    if (syncKey !== (process.env.MARKETPLACE_SYNC_API_KEY || 'dev-sync-key')) {
      return res.status(401).json({ error: 'Invalid sync API key' });
    }

    const { marketplace_order_id, items, customer_name, customer_phone, pickup_time, special_instructions, discount_cents, total_cents } = req.body;

    try {
      const tenantId = req.tenantId || req.body.tenant_id;
      // Create order in POS
      const orderNumber = `MKT-${marketplace_order_id}`;
      const result = await dbRun(
        `INSERT INTO orders (order_number, order_type, status, customer_name, customer_phone,
         notes, source, total_amount, discount_amount, tenant_id, created_at)
         VALUES (?, 'takeaway', 'pending', ?, ?, ?, 'marketplace', ?, ?, ?, CURRENT_TIMESTAMP)`,
        [orderNumber, customer_name || 'Marketplace Customer', customer_phone || null,
         special_instructions || null, (total_cents || 0) / 100, (discount_cents || 0) / 100, tenantId]
      );
      const posOrderId = result.lastID;

      // Add order items
      if (items && items.length > 0) {
        for (const item of items) {
          await dbRun(
            `INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price, notes, tenant_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [posOrderId, item.pos_item_id || null, item.name, item.quantity || 1,
             (item.unit_price_cents || 0) / 100, item.notes || null, tenantId]
          );
        }
      }

      // Notify marketplace of the POS order ID
      await marketplaceSync.syncOrderStatus(posOrderId, 'confirmed', tenantId);

      res.status(201).json({
        success: true,
        pos_order_id: posOrderId,
        order_number: orderNumber,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Get active marketplace offers for this venue ---
  router.get('/api/pos/marketplace/active-offers', authenticateToken, async (req, res) => {
    try {
      const tenantId = req.tenantId ?? req.tenant?.id;
      const result = await marketplaceSync.getActiveOffers(tenantId);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Sync health status ---
  router.get('/api/pos/marketplace/sync-status', authenticateToken, async (req, res) => {
    res.json({
      pending_events: marketplaceSync.getPendingCount(),
      marketplace_api_url: process.env.MARKETPLACE_API_URL || 'http://localhost:4100',
      connected: true,
    });
  });

  return router;
};
