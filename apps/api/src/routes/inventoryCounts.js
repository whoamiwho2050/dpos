const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const {
  withTransaction, versionedQuantityUpdate, trackCountAdjustment,
  dbAll, dbGet, dbRun
} = require('../services/bomService');

module.exports = (db, { authenticateToken, requirePermission, emitUpdate }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) return res.status(400).json({ error: 'Tenant context required' });
    req.tenantId = tid;
    next();
  });

  // ── LIST count sessions ──────────────────────────────────────────────────
  router.get('/api/inventory-counts', authenticateToken, async (req, res) => {
    try {
      const { status } = req.query;
      let query = `SELECT ic.*, u.username as created_by_name, ua.username as approved_by_name
        FROM inventory_counts ic
        LEFT JOIN users u ON ic.created_by = u.id
        LEFT JOIN users ua ON ic.approved_by = ua.id
        WHERE ic.tenant_id = ?`;
      const params = [req.tenantId];

      if (status) { query += ` AND ic.status = ?`; params.push(status); }
      query += ` ORDER BY ic.started_at DESC`;

      const rows = await dbAll(db, query, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── GET single count with lines ──────────────────────────────────────────
  router.get('/api/inventory-counts/:id', authenticateToken, async (req, res) => {
    try {
      const count = await dbGet(db,
        `SELECT ic.*, u.username as created_by_name, ua.username as approved_by_name
         FROM inventory_counts ic
         LEFT JOIN users u ON ic.created_by = u.id
         LEFT JOIN users ua ON ic.approved_by = ua.id
         WHERE ic.id = ? AND ic.tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });

      const lines = await dbAll(db,
        `SELECT cl.*, ki.name, ki.unit, ki.category, ki.item_type, ki.cost_per_unit,
                ki.quantity_on_hand as current_quantity,
                u.username as counted_by_name
         FROM inventory_count_lines cl
         JOIN kitchen_items ki ON cl.kitchen_item_id = ki.id
         LEFT JOIN users u ON cl.counted_by = u.id
         WHERE cl.count_id = ?
         ORDER BY ki.name`,
        [count.id]);

      res.json({ ...count, lines });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── CREATE count session ─────────────────────────────────────────────────
  router.post('/api/inventory-counts', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { scope_type, scope_value, notes } = req.body;

      const result = await withTransaction(db, async () => {
        const countResult = await dbRun(db,
          `INSERT INTO inventory_counts (tenant_id, status, scope_type, scope_value, created_by, notes)
           VALUES (?, 'in_progress', ?, ?, ?, ?)`,
          [req.tenantId, scope_type || 'all', scope_value || null, req.user?.id, notes || null]);

        const countId = countResult.lastID;

        let itemQuery = `SELECT id, quantity_on_hand FROM kitchen_items WHERE tenant_id = ? AND is_active = 1`;
        const itemParams = [req.tenantId];

        if (scope_type === 'category' && scope_value) {
          itemQuery += ` AND category = ?`;
          itemParams.push(scope_value);
        } else if (scope_type === 'station' && scope_value) {
          itemQuery += ` AND station_id = ?`;
          itemParams.push(scope_value);
        }

        const items = await dbAll(db, itemQuery, itemParams);

        for (const item of items) {
          await dbRun(db,
            `INSERT INTO inventory_count_lines (count_id, kitchen_item_id, system_quantity)
             VALUES (?, ?, ?)`,
            [countId, item.id, item.quantity_on_hand || 0]);
        }

        return countId;
      });

      const count = await dbGet(db, `SELECT * FROM inventory_counts WHERE id = ?`, [result]);
      res.status(201).json(count);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── UPDATE count lines (submit counted quantities) ───────────────────────
  router.put('/api/inventory-counts/:id/lines', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const count = await dbGet(db,
        `SELECT * FROM inventory_counts WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });
      if (count.status === 'approved') return res.status(400).json({ error: 'Count already approved' });

      const { lines } = req.body;
      if (!Array.isArray(lines)) return res.status(400).json({ error: 'lines array required' });

      for (const line of lines) {
        const existingLine = await dbGet(db,
          `SELECT * FROM inventory_count_lines WHERE count_id = ? AND kitchen_item_id = ?`,
          [count.id, line.kitchen_item_id]);

        if (!existingLine) continue;

        const systemQtyAdjusted = existingLine.system_quantity + (existingLine.adjustments_during_count || 0);
        const variance = line.counted_quantity - systemQtyAdjusted;
        const variancePct = systemQtyAdjusted !== 0 ? (variance / systemQtyAdjusted) * 100 : (line.counted_quantity > 0 ? 100 : 0);

        await dbRun(db,
          `UPDATE inventory_count_lines
           SET counted_quantity = ?, variance = ?, variance_pct = ?, notes = ?,
               counted_by = ?, counted_at = CURRENT_TIMESTAMP
           WHERE count_id = ? AND kitchen_item_id = ?`,
          [line.counted_quantity, Math.round(variance * 100) / 100, Math.round(variancePct * 10) / 10,
           line.notes || null, req.user?.id, count.id, line.kitchen_item_id]);
      }

      const uncounted = await dbGet(db,
        `SELECT COUNT(*) as cnt FROM inventory_count_lines WHERE count_id = ? AND counted_quantity IS NULL`,
        [count.id]);

      if (uncounted.cnt === 0) {
        await dbRun(db,
          `UPDATE inventory_counts SET status = 'pending_review' WHERE id = ?`, [count.id]);
      }

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── APPROVE count (apply adjustments) ────────────────────────────────────
  router.post('/api/inventory-counts/:id/approve', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const count = await dbGet(db,
        `SELECT * FROM inventory_counts WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });
      if (count.status === 'approved') return res.status(400).json({ error: 'Already approved' });

      const lines = await dbAll(db,
        `SELECT cl.*, ki.quantity_on_hand as current_quantity, ki.version, ki.name
         FROM inventory_count_lines cl
         JOIN kitchen_items ki ON cl.kitchen_item_id = ki.id
         WHERE cl.count_id = ? AND cl.counted_quantity IS NOT NULL`,
        [count.id]);

      await withTransaction(db, async () => {
        for (const line of lines) {
          const currentQty = line.current_quantity || 0;
          const countedQty = line.counted_quantity;

          if (currentQty === countedQty) continue;

          const quantityChange = countedQty - currentQty;

          await versionedQuantityUpdate(db, line.kitchen_item_id, countedQty, line.version);

          await dbRun(db,
            `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, notes, user_id, tenant_id)
             VALUES (?, ?, ?, ?, 'reconciliation', ?, 'count', ?, ?, ?)`,
            [line.kitchen_item_id, quantityChange, currentQty, countedQty,
             count.id, `Reconciliation: ${line.name}`, req.user?.id, req.tenantId]);
        }

        await dbRun(db,
          `UPDATE inventory_counts SET status = 'approved', approved_by = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [req.user?.id, count.id]);
      });

      const affectedIds = lines.map(l => l.kitchen_item_id);
      emitUpdate(req.tenantId, 'inventory:reconciliation-applied', { countId: count.id, affectedItemIds: affectedIds });

      res.json({ success: true, adjustedCount: lines.length });
    } catch (err) {
      if (err.name === 'VersionConflictError') {
        return res.status(409).json({
          error: 'conflict',
          message: 'Some items were modified during approval. Please refresh and try again.',
        });
      }
      res.status(500).json({ error: err.message });
    }
  });

  // ── REJECT count ─────────────────────────────────────────────────────────
  router.post('/api/inventory-counts/:id/reject', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { notes } = req.body;

      const count = await dbGet(db,
        `SELECT * FROM inventory_counts WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!count) return res.status(404).json({ error: 'Count session not found' });
      if (count.status === 'approved') return res.status(400).json({ error: 'Cannot reject an approved count' });

      await dbRun(db,
        `UPDATE inventory_counts SET status = 'rejected', notes = COALESCE(notes || ' | ', '') || ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [notes || 'Rejected', count.id]);

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
