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

    const { marketplace_order_id, items, customer_name, customer_phone, pickup_time,
            special_instructions, discount_cents, total_cents, tenant_id } = req.body;

    if (!tenant_id) return res.status(400).json({ error: 'tenant_id is required' });

    try {
      const orderNumber = `MKT-${marketplace_order_id}`;

      // Check for duplicate injection
      const existing = await dbGet(
        'SELECT id FROM orders WHERE order_number = ? AND tenant_id = ?',
        [orderNumber, tenant_id]
      );
      if (existing) {
        return res.json({ success: true, pos_order_id: existing.id, order_number: orderNumber, already_existed: true });
      }

      // Calculate subtotal from items
      let subtotal = 0;
      for (const item of (items || [])) {
        subtotal += ((item.unit_price_cents || 0) / 100) * (item.quantity || 1);
      }
      const discount = (discount_cents || 0) / 100;
      const total = total_cents ? total_cents / 100 : subtotal - discount;

      // Create POS order (discount_reason used for special instructions since orders table has no notes column)
      const result = await dbRun(
        `INSERT INTO orders (order_number, order_type, status, customer_name, customer_phone,
         discount_reason, source, subtotal, total_amount, discount_amount, tenant_id, created_at, updated_at)
         VALUES (?, 'takeaway', 'pending', ?, ?, ?, 'marketplace', ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [orderNumber, customer_name || 'Marketplace Customer', customer_phone || null,
         special_instructions ? `[Marketplace] ${special_instructions}` : null, subtotal, total, discount, tenant_id]
      );
      const posOrderId = result.lastID;

      // Add order items and deduct stock
      for (const item of (items || [])) {
        const posItemId = item.pos_item_id || null;
        const unitPrice = (item.unit_price_cents || 0) / 100;
        const qty = item.quantity || 1;

        await dbRun(
          `INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [posOrderId, posItemId, qty, unitPrice * qty, item.notes || null, tenant_id]
        );

        // Stock deduction: try BOM first, then legacy ingredients
        if (posItemId) {
          try {
            const bomService = require('../services/bomService');
            if (bomService && bomService.deductForSale) {
              await bomService.deductForSale(db, posItemId, qty, posOrderId, tenant_id, null);
            }
          } catch {
            // Fallback: legacy menu_item_ingredients
            const ingredients = await dbAll(
              'SELECT stock_id, quantity_required FROM menu_item_ingredients WHERE menu_item_id = ?',
              [posItemId]
            );
            for (const ing of ingredients) {
              const deductQty = ing.quantity_required * qty;
              await dbRun(
                'UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?',
                [deductQty, ing.stock_id, tenant_id]
              );
            }
          }
        }
      }

      // Emit WebSocket events for kitchen display and order list
      const emitUpdate = req.app?.get?.('emitUpdate');
      if (emitUpdate) {
        const order = await dbGet('SELECT * FROM orders WHERE id = ?', [posOrderId]);
        emitUpdate('order:created', { ...order, tenant_id }, { tenantId: tenant_id });
        emitUpdate('orders:updated', null, { tenantId: tenant_id });
      }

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
