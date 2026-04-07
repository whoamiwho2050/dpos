/**
 * Advanced Purchasing Routes
 *
 * Chef-workflow-driven ordering system with delivery windows,
 * email/PDF generation, and variance tracking.
 */

const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const { dbAll, dbGet, dbRun } = require('../services/bomService');
const schedulingService = require('../services/orderSchedulingService');
const emailService = require('../services/poEmailService');

module.exports = (db, { authenticateToken, requirePermission, emitUpdate }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) return res.status(400).json({ error: 'Tenant context required' });
    req.tenantId = tid;
    next();
  });

  // ━━━━━━━━━━━━━━━ DAILY ORDER DASHBOARD ━━━━━━━━━━━━━━━

  router.get('/api/purchasing/dashboard', authenticateToken, async (req, res) => {
    try {
      const dashboard = await schedulingService.getDailyOrderDashboard(db, req.tenantId);
      res.json(dashboard);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ━━━━━━━━━━━━━━━ SUPPLIER SCHEDULE ━━━━━━━━━━━━━━━

  router.get('/api/purchasing/supplier/:id/schedule', authenticateToken, async (req, res) => {
    try {
      const supplier = await dbGet(db, `SELECT * FROM suppliers WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId]);
      if (!supplier) return res.status(404).json({ error: 'Supplier not found' });

      const today = new Date().toISOString().slice(0, 10);
      const currentTime = new Date().toTimeString().slice(0, 5);

      // Get next 4 delivery windows
      const windows = [];
      let searchFrom = today;
      let searchTime = currentTime;
      for (let i = 0; i < 4; i++) {
        const win = await schedulingService.getNextDeliveryWindow(db, supplier, searchFrom, searchTime, req.tenantId);
        if (!win) break;
        windows.push(win);
        const nextDay = new Date(win.deliveryDate + 'T12:00:00');
        nextDay.setDate(nextDay.getDate() + 1);
        searchFrom = nextDay.toISOString().slice(0, 10);
        searchTime = '00:00';
      }

      // Get suggestions for first window
      let suggestions = [];
      if (windows.length >= 1) {
        suggestions = await schedulingService.calculateOrderQuantities(
          db, req.tenantId, supplier.id,
          windows[0].deliveryDate,
          windows.length >= 2 ? windows[1].deliveryDate : null
        );
      }

      res.json({ supplier, windows, suggestions });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Supplier's kitchen items
  router.get('/api/purchasing/supplier/:id/items', authenticateToken, async (req, res) => {
    try {
      const items = await dbAll(db,
        `SELECT id, name, unit, quantity_on_hand, min_threshold, cost_per_unit, category
         FROM kitchen_items WHERE supplier_id = ? AND item_type = 'purchased' AND is_active = 1 AND tenant_id = ?`,
        [req.params.id, req.tenantId]);
      res.json(items);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Supplier PO history
  router.get('/api/purchasing/supplier/:id/orders', authenticateToken, async (req, res) => {
    try {
      const orders = await dbAll(db,
        `SELECT po.*, (SELECT COUNT(*) FROM purchase_order_items WHERE po_id = po.id) as item_count
         FROM purchase_orders po WHERE po.supplier_id = ? AND po.tenant_id = ?
         ORDER BY po.created_at DESC LIMIT 20`,
        [req.params.id, req.tenantId]);
      res.json(orders);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Supplier performance
  router.get('/api/purchasing/supplier/:id/performance', authenticateToken, async (req, res) => {
    try {
      const sid = req.params.id;
      // On-time delivery rate
      const deliveries = await dbAll(db, `
        SELECT po.expected_delivery, po.delivery_date, po.received_at
        FROM purchase_orders po
        WHERE po.supplier_id = ? AND po.status IN ('received','reconciled') AND po.tenant_id = ?
      `, [sid, req.tenantId]);

      let onTime = 0, total = deliveries.length;
      deliveries.forEach(d => {
        const expected = d.delivery_date || d.expected_delivery;
        const actual = d.received_at ? d.received_at.slice(0, 10) : null;
        if (expected && actual && actual <= expected) onTime++;
      });

      // Fill rate
      const fillData = await dbGet(db, `
        SELECT COALESCE(SUM(poi.quantity_received), 0) as received, COALESCE(SUM(poi.quantity_ordered), 0) as ordered
        FROM purchase_order_items poi
        JOIN purchase_orders po ON poi.po_id = po.id
        WHERE po.supplier_id = ? AND po.status IN ('received','reconciled') AND po.tenant_id = ?
      `, [sid, req.tenantId]);

      // Price variance
      const variance = await dbGet(db, `
        SELECT AVG(ABS(poi.actual_unit_price - poi.unit_price) / NULLIF(poi.unit_price, 0) * 100) as avg_variance_pct
        FROM purchase_order_items poi
        JOIN purchase_orders po ON poi.po_id = po.id
        WHERE po.supplier_id = ? AND po.status IN ('received','reconciled') AND poi.actual_unit_price IS NOT NULL AND po.tenant_id = ?
      `, [sid, req.tenantId]);

      res.json({
        total_orders: total,
        on_time_rate: total > 0 ? Math.round(onTime / total * 100) : null,
        fill_rate: fillData.ordered > 0 ? Math.round(fillData.received / fillData.ordered * 100) : null,
        avg_price_variance_pct: variance?.avg_variance_pct ? Math.round(variance.avg_variance_pct * 10) / 10 : null,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ━━━━━━━━━━━━━━━ BUILD & SEND ORDERS ━━━━━━━━━━━━━━━

  // Build a new order (create draft PO from suggestions)
  router.post('/api/purchasing/build-order', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { supplier_id, delivery_date, items, notes } = req.body;
      if (!supplier_id || !items?.length) return res.status(400).json({ error: 'supplier_id and items required' });

      // Generate PO number
      const countRow = await dbGet(db, `SELECT COUNT(*) as cnt FROM purchase_orders WHERE tenant_id = ?`, [req.tenantId]);
      const poNum = `PO-${new Date().getFullYear()}-${String((countRow?.cnt || 0) + 1).padStart(4, '0')}`;

      const total = items.reduce((s, i) => s + (i.quantity || 0) * (i.unit_price || 0), 0);

      const r = await dbRun(db,
        `INSERT INTO purchase_orders (tenant_id, supplier_id, po_number, status, created_by, total_amount, notes, delivery_date, expected_delivery)
         VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
        [req.tenantId, supplier_id, poNum, req.user?.id, total, notes || null, delivery_date || null, delivery_date || null]);

      const poId = r.lastID;
      for (const item of items) {
        await dbRun(db,
          `INSERT INTO purchase_order_items (po_id, kitchen_item_id, stock_id, quantity_ordered, unit_price, notes)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [poId, item.kitchen_item_id, item.kitchen_item_id, item.quantity, item.unit_price || 0, item.notes || null]);
      }

      // Log status
      await dbRun(db, `INSERT INTO purchase_order_status_log (po_id, new_status, changed_by, notes) VALUES (?, 'draft', ?, 'Order created')`,
        [poId, req.user?.id]);

      const po = await dbGet(db, `SELECT * FROM purchase_orders WHERE id = ?`, [poId]);
      emitUpdate(req.tenantId, 'purchasing:order-created', po);
      res.status(201).json(po);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Send order to supplier
  router.post('/api/purchasing/send-order/:poId', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { method, notes } = req.body;
      const poId = req.params.poId;

      const po = await dbGet(db, `SELECT * FROM purchase_orders WHERE id = ? AND tenant_id = ?`, [poId, req.tenantId]);
      if (!po) return res.status(404).json({ error: 'PO not found' });

      if (method === 'email') {
        // Send via email
        try {
          const result = await emailService.sendPOToSupplier(db, poId, req.tenantId);
          res.json({ success: true, method: 'email', ...result });
        } catch (emailErr) {
          // Mark as sent anyway but note the email failure
          await dbRun(db, `UPDATE purchase_orders SET status = 'sent', sent_at = CURRENT_TIMESTAMP, sent_method = 'email', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [poId]);
          res.json({ success: true, method: 'email', email_error: emailErr.message });
        }
      } else {
        // Phone, WhatsApp, Portal — just mark as sent
        await dbRun(db,
          `UPDATE purchase_orders SET status = 'sent', sent_at = CURRENT_TIMESTAMP, sent_method = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [method || 'manual', poId]);
        await dbRun(db, `INSERT INTO purchase_order_status_log (po_id, old_status, new_status, changed_by, notes) VALUES (?, ?, 'sent', ?, ?)`,
          [poId, po.status, req.user?.id, `Sent via ${method}${notes ? ': ' + notes : ''}`]);
        res.json({ success: true, method });
      }

      emitUpdate(req.tenantId, 'purchasing:order-sent', { id: poId });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Preview order email
  router.get('/api/purchasing/preview/:poId', authenticateToken, async (req, res) => {
    try {
      const data = await emailService.renderPOEmail(db, req.params.poId, req.tenantId);
      res.json({ html: data.html, subject: data.subject, to: data.toEmail, total: data.total });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Plain text version (for clipboard/WhatsApp)
  router.get('/api/purchasing/plaintext/:poId', authenticateToken, async (req, res) => {
    try {
      const text = await emailService.renderPOPlainText(db, req.params.poId, req.tenantId);
      res.json({ text });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ━━━━━━━━━━━━━━━ RECEIVE & RECONCILE ━━━━━━━━━━━━━━━

  // Enhanced receive with variance tracking
  router.post('/api/purchasing/receive/:poId', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { items } = req.body; // [{ po_item_id, quantity_received, actual_unit_price?, substitution_notes? }]
      if (!items?.length) return res.status(400).json({ error: 'items required' });

      const po = await dbGet(db, `SELECT * FROM purchase_orders WHERE id = ? AND tenant_id = ?`, [req.params.poId, req.tenantId]);
      if (!po) return res.status(404).json({ error: 'PO not found' });

      let allReceived = true;
      let totalActual = 0;

      for (const item of items) {
        const poItem = await dbGet(db, `SELECT * FROM purchase_order_items WHERE id = ? AND po_id = ?`, [item.po_item_id, po.id]);
        if (!poItem) continue;

        const qtyReceived = parseFloat(item.quantity_received) || 0;
        const actualPrice = item.actual_unit_price !== undefined ? parseFloat(item.actual_unit_price) : poItem.unit_price;
        const qtyShort = Math.max(0, poItem.quantity_ordered - qtyReceived);
        const variance = (actualPrice - (poItem.unit_price || 0)) * qtyReceived;

        // Update PO item
        await dbRun(db,
          `UPDATE purchase_order_items SET quantity_received = ?, actual_unit_price = ?, quantity_short = ?, substitution_notes = ?, variance_amount = ? WHERE id = ?`,
          [qtyReceived, actualPrice, qtyShort, item.substitution_notes || null, variance, item.po_item_id]);

        totalActual += qtyReceived * actualPrice;

        if (qtyReceived < poItem.quantity_ordered) allReceived = false;

        // Update inventory
        const kiId = poItem.kitchen_item_id || poItem.stock_id;
        if (kiId) {
          const ki = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit FROM kitchen_items WHERE id = ?`, [kiId]);
          if (ki) {
            const before = ki.quantity_on_hand || 0;
            const after = before + qtyReceived;
            await dbRun(db, `UPDATE kitchen_items SET quantity_on_hand = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [after, ki.id]);

            // Update cost if actual price differs (weighted average)
            if (actualPrice && actualPrice !== ki.cost_per_unit && after > 0) {
              const newCost = ((before * (ki.cost_per_unit || 0)) + (qtyReceived * actualPrice)) / after;
              await dbRun(db, `UPDATE kitchen_items SET cost_per_unit = ?, computed_cost_per_unit = ? WHERE id = ?`,
                [Math.round(newCost * 100) / 100, Math.round(newCost * 100) / 100, ki.id]);
            }

            // Log transaction
            await dbRun(db,
              `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, cost_at_transaction, notes, user_id, tenant_id)
               VALUES (?, ?, ?, ?, 'purchase', ?, 'purchase_order', ?, ?, ?, ?)`,
              [ki.id, qtyReceived, before, after, po.id, actualPrice, `PO ${po.po_number}`, req.user?.id, req.tenantId]);
          }

          // Also update legacy stock
          await dbRun(db, `UPDATE stock SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [qtyReceived, kiId]).catch(() => {});
        }
      }

      // Update PO status
      const newStatus = allReceived ? 'received' : 'partially_received';
      await dbRun(db,
        `UPDATE purchase_orders SET status = ?, received_at = CURRENT_TIMESTAMP, actual_total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [newStatus, totalActual, po.id]);
      await dbRun(db, `INSERT INTO purchase_order_status_log (po_id, old_status, new_status, changed_by, notes) VALUES (?, ?, ?, ?, ?)`,
        [po.id, po.status, newStatus, req.user?.id, allReceived ? 'Fully received' : 'Partially received']);

      emitUpdate(req.tenantId, 'purchasing:order-received', { id: po.id, status: newStatus });
      res.json({ success: true, status: newStatus, actual_total: totalActual, all_received: allReceived });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Reconcile (final sign-off)
  router.post('/api/purchasing/reconcile/:poId', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const po = await dbGet(db, `SELECT * FROM purchase_orders WHERE id = ? AND tenant_id = ?`, [req.params.poId, req.tenantId]);
      if (!po) return res.status(404).json({ error: 'PO not found' });

      await dbRun(db,
        `UPDATE purchase_orders SET status = 'reconciled', reconciled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [po.id]);
      await dbRun(db, `INSERT INTO purchase_order_status_log (po_id, old_status, new_status, changed_by) VALUES (?, ?, 'reconciled', ?)`,
        [po.id, po.status, req.user?.id]);

      // Recalculate costs for affected items
      try {
        const bomService = require('../services/bomService');
        await bomService.recalculateAllCosts(db, req.tenantId);
      } catch { /* non-critical */ }

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ━━━━━━━━━━━━━━━ PRICE HISTORY ━━━━━━━━━━━━━━━

  router.get('/api/purchasing/price-history/:itemId', authenticateToken, async (req, res) => {
    try {
      const history = await dbAll(db, `
        SELECT poi.unit_price, poi.actual_unit_price, poi.quantity_ordered, poi.quantity_received,
               po.po_number, po.created_at, po.delivery_date, s.name as supplier_name
        FROM purchase_order_items poi
        JOIN purchase_orders po ON poi.po_id = po.id
        JOIN suppliers s ON s.id = po.supplier_id
        WHERE (poi.kitchen_item_id = ? OR poi.stock_id = ?) AND po.tenant_id = ?
          AND po.status IN ('received', 'reconciled', 'sent')
        ORDER BY po.created_at DESC LIMIT 10
      `, [req.params.itemId, req.params.itemId, req.tenantId]);
      res.json(history);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ━━━━━━━━━━━━━━━ AMEND ORDER ━━━━━━━━━━━━━━━

  router.post('/api/purchasing/amend/:poId', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { reason } = req.body;
      const oldPO = await dbGet(db, `SELECT * FROM purchase_orders WHERE id = ? AND tenant_id = ?`, [req.params.poId, req.tenantId]);
      if (!oldPO) return res.status(404).json({ error: 'PO not found' });

      // Copy items from old PO
      const oldItems = await dbAll(db, `SELECT * FROM purchase_order_items WHERE po_id = ?`, [oldPO.id]);

      // Create new PO as amendment
      const countRow = await dbGet(db, `SELECT COUNT(*) as cnt FROM purchase_orders WHERE tenant_id = ?`, [req.tenantId]);
      const poNum = `PO-${new Date().getFullYear()}-${String((countRow?.cnt || 0) + 1).padStart(4, '0')}`;

      const r = await dbRun(db,
        `INSERT INTO purchase_orders (tenant_id, supplier_id, po_number, status, created_by, total_amount, notes, delivery_date, expected_delivery, amended_from_po_id, amendment_count)
         VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)`,
        [req.tenantId, oldPO.supplier_id, poNum, req.user?.id, oldPO.total_amount, oldPO.notes, oldPO.delivery_date, oldPO.expected_delivery, oldPO.id, (oldPO.amendment_count || 0) + 1]);

      const newPoId = r.lastID;
      for (const item of oldItems) {
        await dbRun(db,
          `INSERT INTO purchase_order_items (po_id, kitchen_item_id, stock_id, quantity_ordered, unit_price, notes)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [newPoId, item.kitchen_item_id, item.stock_id, item.quantity_ordered, item.unit_price, item.notes]);
      }

      // Void old PO
      await dbRun(db, `UPDATE purchase_orders SET status = 'void', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [oldPO.id]);

      // Log
      await dbRun(db, `INSERT INTO purchase_order_amendments (po_id, amendment_number, reason, created_by) VALUES (?, ?, ?, ?)`,
        [newPoId, (oldPO.amendment_count || 0) + 1, reason || 'Amendment', req.user?.id]);

      const newPO = await dbGet(db, `SELECT * FROM purchase_orders WHERE id = ?`, [newPoId]);
      res.status(201).json(newPO);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
