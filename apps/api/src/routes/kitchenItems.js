const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const {
  explodeBOM, calculateCost, recalculateAllCosts, wouldCreateCycle,
  checkAvailability, menuItemFoodCost, completePrepProduction,
  calculateRawMaterialDemand,
  withTransaction, versionedQuantityUpdate, trackCountAdjustment, VersionConflictError,
  dbAll, dbGet, dbRun
} = require('../services/bomService');

module.exports = (db, { authenticateToken, requirePermission, emitUpdate }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({ error: 'Tenant context required' });
    }
    req.tenantId = tid;
    next();
  });

  // ── LIST kitchen items ────────────────────────────────────────────────────
  router.get('/api/kitchen-items', async (req, res) => {
    try {
      const { item_type, category, search, is_active, station_id } = req.query;
      let query = `SELECT ki.*, ks.name as station_name, s.name as supplier_name
        FROM kitchen_items ki
        LEFT JOIN kitchen_stations ks ON ki.station_id = ks.id
        LEFT JOIN suppliers s ON ki.supplier_id = s.id
        WHERE ki.tenant_id = ?`;
      const params = [req.tenantId];

      if (item_type) { query += ` AND ki.item_type = ?`; params.push(item_type); }
      if (category) { query += ` AND ki.category = ?`; params.push(category); }
      if (station_id) { query += ` AND ki.station_id = ?`; params.push(station_id); }
      if (is_active !== undefined) { query += ` AND ki.is_active = ?`; params.push(is_active === 'true' ? 1 : 0); }
      if (search) { query += ` AND ki.name LIKE ?`; params.push(`%${search}%`); }

      query += ` ORDER BY ki.item_type, ki.name`;
      const rows = await dbAll(db, query, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── GET single kitchen item with BOM ──────────────────────────────────────
  router.get('/api/kitchen-items/:id', async (req, res) => {
    try {
      const item = await dbGet(db,
        `SELECT ki.*, ks.name as station_name, s.name as supplier_name
         FROM kitchen_items ki
         LEFT JOIN kitchen_stations ks ON ki.station_id = ks.id
         LEFT JOIN suppliers s ON ki.supplier_id = s.id
         WHERE ki.id = ? AND ki.tenant_id = ?`,
        [req.params.id, req.tenantId]);

      if (!item) return res.status(404).json({ error: 'Kitchen item not found' });

      // Get BOM children
      const bom = await dbAll(db,
        `SELECT b.*, ki.name as child_name, ki.unit as child_unit, ki.item_type as child_type,
                ki.cost_per_unit as child_cost, ki.computed_cost_per_unit as child_computed_cost
         FROM kitchen_item_bom b
         JOIN kitchen_items ki ON b.child_id = ki.id
         WHERE b.parent_id = ?
         ORDER BY b.sort_order`,
        [item.id]);

      // Get menu items using this kitchen item
      const menuItems = await dbAll(db,
        `SELECT mc.*, mi.name as menu_item_name, mi.price as menu_item_price
         FROM menu_item_components mc
         JOIN menu_items mi ON mc.menu_item_id = mi.id
         WHERE mc.kitchen_item_id = ?`,
        [item.id]);

      // Get parent items (where this item is a BOM child)
      const usedIn = await dbAll(db,
        `SELECT b.*, ki.name as parent_name, ki.item_type as parent_type
         FROM kitchen_item_bom b
         JOIN kitchen_items ki ON b.parent_id = ki.id
         WHERE b.child_id = ?`,
        [item.id]);

      res.json({ ...item, bom, menuItems, usedIn });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── CREATE kitchen item ───────────────────────────────────────────────────
  router.post('/api/kitchen-items', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const {
        name, description, category, item_type,
        unit, quantity_on_hand, min_threshold, par_level, track_inventory,
        cost_per_unit, supplier_id, barcode, lead_time_days,
        yield_quantity, yield_unit, yield_loss_pct, prep_time_mins,
        station_id, shelf_life_hours, difficulty,
        instructions, chef_notes, allergens, image_url,
        track_expiry, expiry_alert_days,
        bom // optional: [{ child_id, quantity, unit, notes, waste_factor, sort_order }]
      } = req.body;

      if (!name || !item_type) {
        return res.status(400).json({ error: 'name and item_type are required' });
      }

      const result = await dbRun(db,
        `INSERT INTO kitchen_items (
          tenant_id, name, description, category, item_type,
          unit, quantity_on_hand, min_threshold, par_level, track_inventory,
          cost_per_unit, supplier_id, barcode, lead_time_days,
          yield_quantity, yield_unit, yield_loss_pct, prep_time_mins,
          station_id, shelf_life_hours, difficulty,
          instructions, chef_notes, allergens, image_url,
          track_expiry, expiry_alert_days
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.tenantId, name, description, category || null, item_type,
         unit || 'each', quantity_on_hand || 0, min_threshold || 0, par_level || 0, track_inventory !== false ? 1 : 0,
         cost_per_unit || 0, supplier_id || null, barcode || null, lead_time_days || 7,
         yield_quantity || 1, yield_unit || null, yield_loss_pct || 0, prep_time_mins || null,
         station_id || null, shelf_life_hours || null, difficulty || 'medium',
         instructions || null, chef_notes || null, allergens || null, image_url || null,
         track_expiry ? 1 : 0, expiry_alert_days || 7]);

      const newId = result.lastID;

      // Add BOM entries if provided
      if (bom && Array.isArray(bom) && bom.length > 0) {
        for (const entry of bom) {
          const hasCycle = await wouldCreateCycle(db, newId, entry.child_id);
          if (hasCycle) continue; // skip entries that would create cycles

          await dbRun(db,
            `INSERT OR IGNORE INTO kitchen_item_bom (parent_id, child_id, quantity, unit, notes, waste_factor, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [newId, entry.child_id, entry.quantity, entry.unit || null, entry.notes || null,
             entry.waste_factor || 0, entry.sort_order || 0]);
        }
        // Calculate cost
        await calculateCost(db, newId);
      }

      // Record initial inventory transaction
      if (quantity_on_hand > 0) {
        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_type, notes, user_id, tenant_id)
           VALUES (?, ?, 0, ?, 'initial', 'setup', 'Initial stock', ?, ?)`,
          [newId, quantity_on_hand, quantity_on_hand, req.user?.id, req.tenantId]);
      }

      const created = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [newId]);
      emitUpdate(req.tenantId, 'kitchen-item-created', created);
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── UPDATE kitchen item ───────────────────────────────────────────────────
  router.put('/api/kitchen-items/:id', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const item = await dbGet(db,
        `SELECT * FROM kitchen_items WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);
      if (!item) return res.status(404).json({ error: 'Kitchen item not found' });

      const fields = [
        'name', 'description', 'category', 'item_type',
        'unit', 'min_threshold', 'par_level', 'track_inventory',
        'cost_per_unit', 'supplier_id', 'barcode', 'lead_time_days',
        'yield_quantity', 'yield_unit', 'yield_loss_pct', 'prep_time_mins',
        'station_id', 'shelf_life_hours', 'difficulty',
        'instructions', 'chef_notes', 'allergens', 'image_url',
        'track_expiry', 'expiry_date', 'expiry_alert_days', 'is_active',
        'allow_negative_stock'
      ];

      const setClauses = [];
      const params = [];
      for (const field of fields) {
        if (req.body[field] !== undefined) {
          setClauses.push(`${field} = ?`);
          params.push(req.body[field]);
        }
      }

      if (setClauses.length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      setClauses.push('updated_at = CURRENT_TIMESTAMP');
      params.push(req.params.id, req.tenantId);

      await dbRun(db,
        `UPDATE kitchen_items SET ${setClauses.join(', ')} WHERE id = ? AND tenant_id = ?`,
        params);

      // Recalculate cost if cost-affecting fields changed
      if (req.body.cost_per_unit !== undefined || req.body.yield_quantity !== undefined) {
        await calculateCost(db, item.id);
        // Also recalculate parents
        const parents = await dbAll(db,
          `SELECT parent_id FROM kitchen_item_bom WHERE child_id = ?`, [item.id]);
        for (const p of parents) {
          await calculateCost(db, p.parent_id);
        }
      }

      const updated = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [req.params.id]);
      emitUpdate(req.tenantId, 'kitchen-item-updated', updated);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── DELETE (soft) kitchen item ────────────────────────────────────────────
  router.delete('/api/kitchen-items/:id', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      // Check if used in any BOM
      const usedInBOM = await dbGet(db,
        `SELECT COUNT(*) as cnt FROM kitchen_item_bom WHERE child_id = ?`, [req.params.id]);
      if (usedInBOM && usedInBOM.cnt > 0) {
        return res.status(400).json({ error: 'Cannot delete: item is used as a component in other items. Remove it from those BOMs first.' });
      }

      await dbRun(db,
        `UPDATE kitchen_items SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);

      emitUpdate(req.tenantId, 'kitchen-item-deleted', { id: parseInt(req.params.id) });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── ADJUST inventory (restock, waste, adjustment) ─────────────────────────
  router.post('/api/kitchen-items/:id/adjust', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { quantity_change, transaction_type, reason_code, notes, version } = req.body;
      if (quantity_change === undefined) return res.status(400).json({ error: 'quantity_change required' });

      const item = await dbGet(db,
        `SELECT * FROM kitchen_items WHERE id = ? AND tenant_id = ?`,
        [req.params.id, req.tenantId]);
      if (!item) return res.status(404).json({ error: 'Kitchen item not found' });

      const qtyBefore = item.quantity_on_hand || 0;
      const qtyAfter = qtyBefore + quantity_change;

      // Negative stock guard
      if (qtyAfter < 0 && !item.allow_negative_stock) {
        return res.status(422).json({
          error: 'insufficient_stock',
          item: { id: item.id, name: item.name },
          available: qtyBefore,
          requested: Math.abs(quantity_change),
        });
      }

      const wentNegative = qtyAfter < 0;
      const expectedVersion = version != null ? version : item.version;
      const idempotencyKey = `adjust:${item.id}:${Date.now()}:${req.user?.id || 0}`;

      await withTransaction(db, async () => {
        await versionedQuantityUpdate(db, item.id, qtyAfter, expectedVersion);

        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reason_code, notes, user_id, tenant_id, went_negative, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, quantity_change, qtyBefore, qtyAfter,
           transaction_type || 'adjustment', reason_code || null, notes || null,
           req.user?.id, req.tenantId, wentNegative ? 1 : 0, idempotencyKey]);

        // Track against active count sessions
        await trackCountAdjustment(db, item.id, quantity_change, req.tenantId);
      });

      // Sync to legacy stock table for backward compat
      if (item.item_type === 'purchased') {
        await dbRun(db, `UPDATE stock SET quantity = ? WHERE id = ?`, [qtyAfter, item.id]).catch(() => {});
      }

      const updated = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [item.id]);
      emitUpdate(req.tenantId, 'kitchen-item-updated', updated);
      res.json(updated);
    } catch (err) {
      if (err instanceof VersionConflictError) {
        return res.status(409).json({
          error: 'conflict',
          message: 'Item was modified by another user',
          current: err.currentItem,
        });
      }
      res.status(500).json({ error: err.message });
    }
  });

  // ── BOM MANAGEMENT ────────────────────────────────────────────────────────

  // Add BOM entry
  router.post('/api/kitchen-items/:id/bom', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const parentId = parseInt(req.params.id);
      const { child_id, quantity, unit, notes, waste_factor, sort_order, is_optional } = req.body;

      if (!child_id || !quantity) {
        return res.status(400).json({ error: 'child_id and quantity required' });
      }

      // Validate parent exists and is produced/phantom
      const parent = await dbGet(db,
        `SELECT * FROM kitchen_items WHERE id = ? AND tenant_id = ?`, [parentId, req.tenantId]);
      if (!parent) return res.status(404).json({ error: 'Parent item not found' });
      if (parent.item_type === 'purchased') {
        return res.status(400).json({ error: 'Purchased items cannot have a BOM' });
      }

      // Cycle check
      const hasCycle = await wouldCreateCycle(db, parentId, child_id);
      if (hasCycle) {
        return res.status(400).json({ error: 'Adding this component would create a circular dependency' });
      }

      await dbRun(db,
        `INSERT OR REPLACE INTO kitchen_item_bom (parent_id, child_id, quantity, unit, notes, waste_factor, sort_order, is_optional)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [parentId, child_id, quantity, unit || null, notes || null,
         waste_factor || 0, sort_order || 0, is_optional ? 1 : 0]);

      // Recalculate cost
      await calculateCost(db, parentId);

      const bom = await dbAll(db,
        `SELECT b.*, ki.name as child_name, ki.unit as child_unit, ki.item_type as child_type,
                ki.cost_per_unit as child_cost, ki.computed_cost_per_unit as child_computed_cost
         FROM kitchen_item_bom b
         JOIN kitchen_items ki ON b.child_id = ki.id
         WHERE b.parent_id = ?
         ORDER BY b.sort_order`, [parentId]);

      emitUpdate(req.tenantId, 'kitchen-item-updated', { id: parentId });
      res.json(bom);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Remove BOM entry
  router.delete('/api/kitchen-items/:id/bom/:childId', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      await dbRun(db,
        `DELETE FROM kitchen_item_bom WHERE parent_id = ? AND child_id = ?`,
        [req.params.id, req.params.childId]);

      await calculateCost(db, parseInt(req.params.id));
      emitUpdate(req.tenantId, 'kitchen-item-updated', { id: parseInt(req.params.id) });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── COST ENDPOINTS ────────────────────────────────────────────────────────

  // Calculate cost for a single item
  router.get('/api/kitchen-items/:id/cost', async (req, res) => {
    try {
      const cost = await calculateCost(db, parseInt(req.params.id));
      const item = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [req.params.id]);

      // Get full BOM breakdown
      const leafItems = await explodeBOM(db, parseInt(req.params.id), item.yield_quantity || 1, { ignoreOnHand: true });

      res.json({
        costPerUnit: Math.round(cost * 100) / 100,
        yieldQuantity: item.yield_quantity || 1,
        totalBatchCost: Math.round(cost * (item.yield_quantity || 1) * 100) / 100,
        ingredients: leafItems.map(l => ({
          kitchenItemId: l.kitchenItemId,
          name: l.name,
          unit: l.unit,
          quantity: Math.round(l.quantity * 1000) / 1000,
          costPerUnit: l.costPerUnit,
          totalCost: Math.round(l.quantity * l.costPerUnit * 100) / 100
        }))
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Recalculate all costs
  router.post('/api/kitchen-items/recalculate-costs', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      await recalculateAllCosts(db, req.tenantId);
      res.json({ success: true, message: 'All costs recalculated' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── MENU ITEM COMPONENTS ──────────────────────────────────────────────────

  // Get components for a menu item
  router.get('/api/menu-items/:menuItemId/components', async (req, res) => {
    try {
      const components = await dbAll(db,
        `SELECT mc.*, ki.name, ki.unit, ki.item_type, ki.cost_per_unit, ki.computed_cost_per_unit
         FROM menu_item_components mc
         JOIN kitchen_items ki ON mc.kitchen_item_id = ki.id
         WHERE mc.menu_item_id = ?`,
        [req.params.menuItemId]);

      const foodCost = await menuItemFoodCost(db, parseInt(req.params.menuItemId));
      res.json({ components, ...foodCost });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Set components for a menu item (replace all)
  router.put('/api/menu-items/:menuItemId/components', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { components } = req.body; // [{ kitchen_item_id, quantity }]
      if (!Array.isArray(components)) {
        return res.status(400).json({ error: 'components array required' });
      }

      await dbRun(db, `DELETE FROM menu_item_components WHERE menu_item_id = ?`, [req.params.menuItemId]);

      for (const comp of components) {
        await dbRun(db,
          `INSERT INTO menu_item_components (menu_item_id, kitchen_item_id, quantity)
           VALUES (?, ?, ?)`,
          [req.params.menuItemId, comp.kitchen_item_id, comp.quantity || 1]);
      }

      const result = await dbAll(db,
        `SELECT mc.*, ki.name, ki.unit, ki.item_type
         FROM menu_item_components mc
         JOIN kitchen_items ki ON mc.kitchen_item_id = ki.id
         WHERE mc.menu_item_id = ?`,
        [req.params.menuItemId]);

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── BOM EXPLOSION (read-only, for UI tree view) ───────────────────────────
  router.get('/api/kitchen-items/:id/explode', async (req, res) => {
    try {
      const qty = parseFloat(req.query.quantity) || 1;
      const leafItems = await explodeBOM(db, parseInt(req.params.id), qty, { ignoreOnHand: true });
      res.json(leafItems);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── AVAILABILITY CHECK ────────────────────────────────────────────────────
  router.get('/api/kitchen-items/:id/availability', async (req, res) => {
    try {
      const qty = parseFloat(req.query.quantity) || 1;
      const result = await checkAvailability(db, parseInt(req.params.id), qty);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── DEMAND-DRIVEN REORDER SUGGESTIONS ─────────────────────────────────────
  router.get('/api/kitchen-items/reorder-suggestions', async (req, res) => {
    try {
      const lookbackDays = parseInt(req.query.days) || 30;
      const suggestions = await calculateRawMaterialDemand(db, req.tenantId, lookbackDays);

      const summary = {
        total: suggestions.length,
        needsReorder: suggestions.filter(s => s.urgency !== 'low').length,
        critical: suggestions.filter(s => s.urgency === 'critical').length,
        highPriority: suggestions.filter(s => s.urgency === 'high').length
      };

      res.json({ suggestions, summary });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── INVENTORY TRANSACTIONS ────────────────────────────────────────────────
  router.get('/api/kitchen-items/:id/transactions', async (req, res) => {
    try {
      const { limit, offset, transaction_type } = req.query;
      let query = `SELECT it.*, u.username
        FROM inventory_transactions it
        LEFT JOIN users u ON it.user_id = u.id
        WHERE it.kitchen_item_id = ? AND it.tenant_id = ?`;
      const params = [req.params.id, req.tenantId];

      if (transaction_type) { query += ` AND it.transaction_type = ?`; params.push(transaction_type); }
      query += ` ORDER BY it.created_at DESC`;
      if (limit) { query += ` LIMIT ?`; params.push(parseInt(limit)); }
      if (offset) { query += ` OFFSET ?`; params.push(parseInt(offset)); }

      const rows = await dbAll(db, query, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── PREP PRODUCTION (complete a prep task) ────────────────────────────────
  router.post('/api/kitchen-items/:id/prep', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { quantity } = req.body;
      if (!quantity || quantity <= 0) return res.status(400).json({ error: 'quantity required and must be positive' });

      const result = await completePrepProduction(db, parseInt(req.params.id), quantity, req.tenantId, req.user?.id);
      emitUpdate(req.tenantId, 'kitchen-item-prepped', result);
      res.json(result);
    } catch (err) {
      if (err instanceof VersionConflictError) {
        return res.status(409).json({
          error: 'conflict',
          message: 'Item was modified by another user',
          current: err.currentItem,
        });
      }
      if (err.statusCode === 422) {
        return res.status(422).json({
          error: 'insufficient_stock',
          message: err.message,
          shortages: err.shortages,
        });
      }
      res.status(500).json({ error: err.message });
    }
  });

  // ── MENU ITEM FOOD COST ───────────────────────────────────────────────────
  router.get('/api/menu-items/:menuItemId/food-cost', async (req, res) => {
    try {
      const menuItem = await dbGet(db, `SELECT * FROM menu_items WHERE id = ?`, [req.params.menuItemId]);
      if (!menuItem) return res.status(404).json({ error: 'Menu item not found' });

      const costData = await menuItemFoodCost(db, parseInt(req.params.menuItemId));
      const margin = menuItem.price > 0 ? ((menuItem.price - costData.totalCost) / menuItem.price * 100) : 0;

      res.json({
        ...costData,
        menuItemPrice: menuItem.price,
        margin: Math.round(margin * 10) / 10,
        foodCostPct: Math.round((costData.totalCost / (menuItem.price || 1)) * 1000) / 10
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ━━━━━━━━━━━━━━━ ADVANCED PAR LEVELS ━━━━━━━━━━━━━━━

  const parLevelService = require('../services/parLevelService');

  // ── Day-of-week par schedules ──

  // Get par schedule for an item (all 7 days)
  router.get('/api/kitchen-items/:id/par-schedule', async (req, res) => {
    try {
      const schedule = await dbAll(db,
        `SELECT * FROM par_level_schedules WHERE kitchen_item_id = ? AND tenant_id = ? ORDER BY day_of_week`,
        [req.params.id, req.tenantId]);
      const item = await dbGet(db, `SELECT par_level, name FROM kitchen_items WHERE id = ?`, [req.params.id]);
      res.json({ item_name: item?.name, base_par: item?.par_level || 0, schedule });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Set par schedule for an item (bulk upsert all 7 days)
  router.put('/api/kitchen-items/:id/par-schedule', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { schedule } = req.body; // [{ day_of_week: 0-6, par_level, min_prep?, max_prep?, notes? }]
      if (!Array.isArray(schedule)) return res.status(400).json({ error: 'schedule array required' });

      for (const entry of schedule) {
        if (entry.par_level === null || entry.par_level === undefined) {
          // Delete this day's override (use base par)
          await dbRun(db, `DELETE FROM par_level_schedules WHERE kitchen_item_id = ? AND day_of_week = ?`,
            [req.params.id, entry.day_of_week]);
        } else {
          await dbRun(db, `
            INSERT INTO par_level_schedules (tenant_id, kitchen_item_id, day_of_week, par_level, min_prep, max_prep, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(kitchen_item_id, day_of_week) DO UPDATE SET
              par_level = excluded.par_level, min_prep = excluded.min_prep,
              max_prep = excluded.max_prep, notes = excluded.notes, updated_at = CURRENT_TIMESTAMP`,
            [req.tenantId, req.params.id, entry.day_of_week, entry.par_level,
             entry.min_prep || 0, entry.max_prep || null, entry.notes || null]);
        }
      }

      const updated = await dbAll(db,
        `SELECT * FROM par_level_schedules WHERE kitchen_item_id = ? ORDER BY day_of_week`, [req.params.id]);
      res.json(updated);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Resolve effective par for a specific date (considering day + occasions)
  router.get('/api/kitchen-items/:id/effective-par', async (req, res) => {
    try {
      const date = req.query.date || new Date().toISOString().slice(0, 10);
      const result = await parLevelService.resolveParLevel(db, parseInt(req.params.id), date, req.tenantId);
      res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Auto-suggest day-of-week pars from historical sales data
  router.get('/api/kitchen-items/suggest-par-schedule', authenticateToken, async (req, res) => {
    try {
      const suggestions = await parLevelService.suggestDayOfWeekPars(db, req.tenantId);
      res.json(suggestions);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Special Occasions ──

  router.get('/api/occasions', async (req, res) => {
    try {
      const { start_date, end_date, active_only } = req.query;
      let q = `SELECT * FROM special_occasions WHERE tenant_id = ?`;
      const params = [req.tenantId];
      if (active_only !== 'false') { q += ` AND is_active = 1`; }
      if (start_date) { q += ` AND start_date >= ?`; params.push(start_date); }
      if (end_date) { q += ` AND COALESCE(end_date, start_date) <= ?`; params.push(end_date); }
      q += ` ORDER BY start_date`;
      const rows = await dbAll(db, q, params);
      res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  router.post('/api/occasions', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { name, occasion_type, start_date, end_date, par_multiplier, color, notes, is_recurring, recurrence_rule } = req.body;
      if (!name || !start_date) return res.status(400).json({ error: 'name and start_date required' });
      const r = await dbRun(db,
        `INSERT INTO special_occasions (tenant_id, name, occasion_type, start_date, end_date, par_multiplier, color, notes, is_recurring, recurrence_rule, is_active) VALUES (?,?,?,?,?,?,?,?,?,?,1)`,
        [req.tenantId, name, occasion_type || 'event', start_date, end_date || null, par_multiplier || 1.0, color || null, notes || null, is_recurring ? 1 : 0, recurrence_rule || null]);
      const created = await dbGet(db, `SELECT * FROM special_occasions WHERE id = ?`, [r.lastID]);
      res.status(201).json(created);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  router.put('/api/occasions/:id', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const fields = ['name', 'occasion_type', 'start_date', 'end_date', 'par_multiplier', 'color', 'notes', 'is_active', 'is_recurring', 'recurrence_rule'];
      const sets = []; const params = [];
      for (const f of fields) {
        if (req.body[f] !== undefined) { sets.push(`${f} = ?`); params.push(req.body[f]); }
      }
      if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });
      sets.push('updated_at = CURRENT_TIMESTAMP');
      params.push(req.params.id, req.tenantId);
      await dbRun(db, `UPDATE special_occasions SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, params);
      const updated = await dbGet(db, `SELECT * FROM special_occasions WHERE id = ?`, [req.params.id]);
      res.json(updated);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  router.delete('/api/occasions/:id', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      await dbRun(db, `DELETE FROM special_occasions WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId]);
      res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Per-item occasion overrides
  router.get('/api/occasions/:id/overrides', async (req, res) => {
    try {
      const rows = await dbAll(db,
        `SELECT opo.*, ki.name as item_name, ki.unit FROM occasion_par_overrides opo JOIN kitchen_items ki ON ki.id = opo.kitchen_item_id WHERE opo.occasion_id = ?`,
        [req.params.id]);
      res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  router.put('/api/occasions/:id/overrides', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const { overrides } = req.body; // [{ kitchen_item_id, par_multiplier?, fixed_par_level?, notes? }]
      if (!Array.isArray(overrides)) return res.status(400).json({ error: 'overrides array required' });
      for (const o of overrides) {
        await dbRun(db, `
          INSERT INTO occasion_par_overrides (occasion_id, kitchen_item_id, par_multiplier, fixed_par_level, notes)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(occasion_id, kitchen_item_id) DO UPDATE SET
            par_multiplier = excluded.par_multiplier, fixed_par_level = excluded.fixed_par_level, notes = excluded.notes`,
          [req.params.id, o.kitchen_item_id, o.par_multiplier || null, o.fixed_par_level || null, o.notes || null]);
      }
      res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Seed default occasions for a tenant
  router.post('/api/occasions/seed-defaults', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const count = await parLevelService.seedDefaultOccasions(db, req.tenantId);
      res.json({ success: true, created: count });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // ── Sales Patterns ──

  // Compute/refresh sales patterns
  router.post('/api/sales-patterns/compute', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
    try {
      const lookbackWeeks = parseInt(req.query.weeks) || 12;
      const result = await parLevelService.computeSalesPatterns(db, req.tenantId, lookbackWeeks);
      res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Get patterns for a specific day
  router.get('/api/sales-patterns/:dayOfWeek', async (req, res) => {
    try {
      const patterns = await parLevelService.getSalesPatternsForDay(db, req.tenantId, parseInt(req.params.dayOfWeek));
      res.json(patterns);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  // Smart forecast preview (without creating a prep list)
  router.get('/api/prep-forecast', async (req, res) => {
    try {
      const date = req.query.date || new Date().toISOString().slice(0, 10);
      const bufferPct = parseInt(req.query.buffer) || 10;
      const forecast = await parLevelService.generateSmartForecast(db, req.tenantId, date, bufferPct);
      res.json(forecast);
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  return router;
};
