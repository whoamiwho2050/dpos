/**
 * BOM (Bill of Materials) Service
 *
 * Central service for the unified kitchen_items model. Handles:
 *  - BOM explosion (walking the tree to leaf nodes)
 *  - Cascading cost calculation
 *  - Sale deduction with prep-first logic
 *  - Prep production (deduct raw → add produced)
 *  - Cycle detection for BOM integrity
 *  - Raw material demand forecasting
 */

const MAX_BOM_DEPTH = 10;

// ─── helpers ────────────────────────────────────────────────────────────────

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

// ─── transaction helper ────────────────────────────────────────────────────

/**
 * Run callback inside a SQLite transaction.
 * Uses BEGIN IMMEDIATE to acquire write lock upfront (prevents deadlocks).
 * Rolls back on error; commits on success.
 */
async function withTransaction(db, callback) {
  await dbRun(db, 'BEGIN IMMEDIATE');
  try {
    const result = await callback();
    await dbRun(db, 'COMMIT');
    return result;
  } catch (err) {
    await dbRun(db, 'ROLLBACK').catch(() => {});
    throw err;
  }
}

// ─── versioned update helpers ──────────────────────────────────────────────

class VersionConflictError extends Error {
  constructor(itemId, currentItem) {
    super(`Version conflict on kitchen_items id=${itemId}`);
    this.name = 'VersionConflictError';
    this.currentItem = currentItem;
  }
}

/**
 * Update quantity_on_hand with optimistic locking.
 * Throws VersionConflictError if version doesn't match.
 */
async function versionedQuantityUpdate(db, itemId, newQuantity, expectedVersion) {
  const result = await dbRun(db,
    `UPDATE kitchen_items
     SET quantity_on_hand = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND version = ?`,
    [newQuantity, itemId, expectedVersion]);

  if (result.changes === 0) {
    const current = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [itemId]);
    throw new VersionConflictError(itemId, current);
  }

  return { version: expectedVersion + 1 };
}

/**
 * Track inventory change against active count sessions.
 * If an active count includes this item, increment adjustments_during_count.
 */
async function trackCountAdjustment(db, kitchenItemId, quantityChange, tenantId) {
  await dbRun(db,
    `UPDATE inventory_count_lines
     SET adjustments_during_count = adjustments_during_count + ?
     WHERE kitchen_item_id = ?
       AND count_id IN (
         SELECT id FROM inventory_counts
         WHERE tenant_id = ? AND status IN ('draft', 'in_progress', 'pending_review')
       )`,
    [quantityChange, kitchenItemId, tenantId]);
}

// ─── BOM explosion ──────────────────────────────────────────────────────────

/**
 * Explode a kitchen item's BOM to leaf (purchased) items.
 * Returns a flat array: [{ kitchenItemId, quantity, costPerUnit, name, unit }]
 *
 * For 'purchased' items: returns itself.
 * For 'produced' items with on-hand: deducts from prep first, cascades shortfall.
 * For 'phantom' items: always passes through to children.
 *
 * @param {object} db
 * @param {number} kitchenItemId
 * @param {number} quantity - how many units needed
 * @param {object} [opts]
 * @param {boolean} [opts.ignoreOnHand=false] - skip prep-first logic (for costing)
 * @param {number} [opts.depth=0] - recursion depth guard
 * @returns {Promise<Array>} flat leaf items with quantities
 */
async function explodeBOM(db, kitchenItemId, quantity, opts = {}) {
  const { ignoreOnHand = false, depth = 0 } = opts;
  if (depth > MAX_BOM_DEPTH) throw new Error(`BOM depth exceeded ${MAX_BOM_DEPTH} for item ${kitchenItemId}`);

  const item = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [kitchenItemId]);
  if (!item) throw new Error(`Kitchen item ${kitchenItemId} not found`);

  // Leaf node — purchased raw material
  if (item.item_type === 'purchased') {
    return [{ kitchenItemId: item.id, name: item.name, unit: item.unit, quantity, costPerUnit: item.cost_per_unit || 0 }];
  }

  // Phantom — always pass through to children
  if (item.item_type === 'phantom') {
    return _explodeChildren(db, item, quantity, { ...opts, depth: depth + 1 });
  }

  // Produced item — prep-first logic
  if (!ignoreOnHand && item.quantity_on_hand > 0 && quantity <= item.quantity_on_hand) {
    // Enough prepped on hand — treat as leaf (deducted from prep inventory)
    return [{ kitchenItemId: item.id, name: item.name, unit: item.unit, quantity, costPerUnit: item.computed_cost_per_unit || item.cost_per_unit || 0, isProduced: true }];
  }

  if (!ignoreOnHand && item.quantity_on_hand > 0) {
    // Partial prep available
    const fromPrep = item.quantity_on_hand;
    const shortfall = quantity - fromPrep;
    const prepLeaf = { kitchenItemId: item.id, name: item.name, unit: item.unit, quantity: fromPrep, costPerUnit: item.computed_cost_per_unit || 0, isProduced: true };
    const cascaded = await _explodeChildren(db, item, shortfall, { ...opts, depth: depth + 1 });
    return [prepLeaf, ...cascaded];
  }

  // No prep on hand — cascade everything through BOM
  return _explodeChildren(db, item, quantity, { ...opts, depth: depth + 1 });
}

async function _explodeChildren(db, parentItem, quantity, opts) {
  const bomLines = await dbAll(db,
    `SELECT * FROM kitchen_item_bom WHERE parent_id = ? ORDER BY sort_order`, [parentItem.id]);

  if (bomLines.length === 0) {
    // Produced item with no BOM — treat as leaf
    return [{ kitchenItemId: parentItem.id, name: parentItem.name, unit: parentItem.unit, quantity, costPerUnit: parentItem.cost_per_unit || 0 }];
  }

  const yieldQty = parentItem.yield_quantity || 1;
  const results = [];

  for (const line of bomLines) {
    if (line.is_optional) continue;
    const childQty = (quantity / yieldQty) * line.quantity * (1 + (line.waste_factor || 0));
    const childResults = await explodeBOM(db, line.child_id, childQty, opts);
    results.push(...childResults);
  }

  // Merge duplicates (same kitchenItemId may appear from multiple paths)
  return _mergeLeafItems(results);
}

function _mergeLeafItems(items) {
  const map = new Map();
  for (const item of items) {
    const key = `${item.kitchenItemId}-${item.isProduced ? 'prep' : 'raw'}`;
    if (map.has(key)) {
      map.get(key).quantity += item.quantity;
    } else {
      map.set(key, { ...item });
    }
  }
  return Array.from(map.values());
}

// ─── cost calculation ───────────────────────────────────────────────────────

/**
 * Calculate the cost per unit for a kitchen item by walking its BOM.
 * Caches the result in computed_cost_per_unit.
 */
async function calculateCost(db, kitchenItemId) {
  const item = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [kitchenItemId]);
  if (!item) throw new Error(`Kitchen item ${kitchenItemId} not found`);

  if (item.item_type === 'purchased') {
    return item.cost_per_unit || 0;
  }

  const bomLines = await dbAll(db,
    `SELECT * FROM kitchen_item_bom WHERE parent_id = ?`, [kitchenItemId]);

  if (bomLines.length === 0) return item.cost_per_unit || 0;

  let totalCost = 0;
  for (const line of bomLines) {
    if (line.is_optional) continue;
    const childCost = await calculateCost(db, line.child_id);
    totalCost += childCost * line.quantity * (1 + (line.waste_factor || 0));
  }

  const costPerUnit = totalCost / (item.yield_quantity || 1);

  await dbRun(db,
    `UPDATE kitchen_items SET computed_cost_per_unit = ?, cost_last_calculated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [costPerUnit, kitchenItemId]);

  return costPerUnit;
}

/**
 * Recalculate costs for all kitchen items bottom-up.
 */
async function recalculateAllCosts(db, tenantId) {
  return withTransaction(db, async () => {
    const purchased = await dbAll(db,
      `SELECT id, cost_per_unit FROM kitchen_items WHERE tenant_id = ? AND item_type = 'purchased'`, [tenantId]);
    for (const item of purchased) {
      await dbRun(db,
        `UPDATE kitchen_items SET computed_cost_per_unit = ?, cost_last_calculated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [item.cost_per_unit || 0, item.id]);
    }

    const produced = await dbAll(db,
      `SELECT id FROM kitchen_items WHERE tenant_id = ? AND item_type IN ('produced', 'phantom')`, [tenantId]);
    for (const item of produced) {
      await calculateCost(db, item.id);
    }
  });
}

// ─── sale deduction ─────────────────────────────────────────────────────────

/**
 * Deduct inventory for a sale. Walks BOM from menu_item_components,
 * uses prep inventory first, cascades shortfall to raw materials.
 *
 * @param {object} db
 * @param {number} menuItemId
 * @param {number} quantitySold
 * @param {number} orderId
 * @param {number} tenantId
 * @param {number} [userId]
 * @returns {Promise<Array>} list of deductions made
 */
async function deductForSale(db, menuItemId, quantitySold, orderId, tenantId, userId) {
  const idempotencyKey = `sale:${orderId}:${menuItemId}`;

  return withTransaction(db, async () => {
    // Idempotency check
    const existing = await dbGet(db,
      `SELECT id FROM inventory_transactions WHERE idempotency_key = ?`, [idempotencyKey]);
    if (existing) {
      return [];
    }

    const components = await dbAll(db,
      `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`,
      [menuItemId]);

    if (components.length === 0) {
      return _deductLegacy(db, menuItemId, quantitySold, orderId, tenantId);
    }

    // Pre-flight: check availability for all components
    for (const comp of components) {
      const effectiveQty = comp.quantity * quantitySold;
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, effectiveQty, { ignoreOnHand: true });
      for (const leaf of leafItems) {
        const item = await dbGet(db, `SELECT id, name, quantity_on_hand, allow_negative_stock FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
        if (!item) continue;
        const onHand = item.quantity_on_hand || 0;
        if (onHand < leaf.quantity && !item.allow_negative_stock) {
          const err = new Error('Insufficient stock for sale');
          err.statusCode = 422;
          err.shortages = [{ kitchenItemId: item.id, name: item.name, needed: leaf.quantity, available: onHand }];
          throw err;
        }
      }
    }

    const allDeductions = [];
    const groupId = `sale:${orderId}:${menuItemId}`;

    for (const comp of components) {
      const effectiveQty = comp.quantity * quantitySold;
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, effectiveQty);

      for (const leaf of leafItems) {
        const item = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit, computed_cost_per_unit, version FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
        if (!item) continue;

        const qtyBefore = item.quantity_on_hand || 0;
        const qtyAfter = qtyBefore - leaf.quantity;
        const cost = item.computed_cost_per_unit || item.cost_per_unit || 0;
        const wentNegative = qtyAfter < 0;

        await versionedQuantityUpdate(db, item.id, qtyAfter, item.version);

        const isFirstRow = allDeductions.length === 0;
        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, cost_at_transaction, notes, user_id, tenant_id, went_negative, idempotency_key, group_id)
           VALUES (?, ?, ?, ?, 'sale', ?, 'order', ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, -leaf.quantity, qtyBefore, qtyAfter, orderId, cost, 'Order sale', userId, tenantId, wentNegative ? 1 : 0, isFirstRow ? idempotencyKey : null, groupId]);

        await trackCountAdjustment(db, item.id, -leaf.quantity, tenantId);
        allDeductions.push({ kitchenItemId: item.id, name: leaf.name, quantity: leaf.quantity, costPerUnit: cost });
      }
    }

    return allDeductions;
  });
}

/**
 * Legacy fallback: deduct directly from menu_item_ingredients → stock.
 * Also writes to the new inventory_transactions table.
 */
async function _deductLegacy(db, menuItemId, quantitySold, orderId, tenantId) {
  const ingredients = await dbAll(db,
    `SELECT stock_id, quantity_required FROM menu_item_ingredients WHERE menu_item_id = ?`,
    [menuItemId]);

  const deductions = [];
  for (const ing of ingredients) {
    const item = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit FROM kitchen_items WHERE id = ?`, [ing.stock_id]);
    if (!item) continue;

    const deductQty = ing.quantity_required * quantitySold;
    const qtyBefore = item.quantity_on_hand || 0;
    const qtyAfter = qtyBefore - deductQty;

    await dbRun(db,
      `UPDATE kitchen_items SET quantity_on_hand = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [qtyAfter, item.id]);

    // Also update legacy stock table for backward compat
    await dbRun(db,
      `UPDATE stock SET quantity = quantity - ? WHERE id = ?`,
      [deductQty, ing.stock_id]);

    await dbRun(db,
      `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, cost_at_transaction, tenant_id)
       VALUES (?, ?, ?, ?, 'sale', ?, 'order', ?, ?)`,
      [item.id, -deductQty, qtyBefore, qtyAfter, orderId, item.cost_per_unit || 0, tenantId]);

    deductions.push({ kitchenItemId: item.id, quantity: deductQty });
  }
  return deductions;
}

/**
 * Reverse deductions for a cancelled order.
 */
async function reverseForCancellation(db, menuItemId, quantitySold, orderId, tenantId, userId) {
  const idempotencyKey = `cancel:${orderId}:${menuItemId}`;

  return withTransaction(db, async () => {
    // Idempotency check
    const existing = await dbGet(db,
      `SELECT id FROM inventory_transactions WHERE idempotency_key = ?`, [idempotencyKey]);
    if (existing) return;

    const components = await dbAll(db,
      `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`,
      [menuItemId]);

    if (components.length === 0) return;

    const groupId = `cancel:${orderId}:${menuItemId}`;

    for (const comp of components) {
      const effectiveQty = comp.quantity * quantitySold;
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, effectiveQty, { ignoreOnHand: true });

      let isFirst = true;
      for (const leaf of leafItems) {
        const item = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit, version FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
        if (!item) continue;

        const qtyBefore = item.quantity_on_hand || 0;
        const qtyAfter = qtyBefore + leaf.quantity;

        await versionedQuantityUpdate(db, item.id, qtyAfter, item.version);

        await dbRun(db,
          `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, notes, user_id, tenant_id, idempotency_key, group_id)
           VALUES (?, ?, ?, ?, 'order_cancel', ?, 'order', 'Order cancellation', ?, ?, ?, ?)`,
          [item.id, leaf.quantity, qtyBefore, qtyAfter, orderId, userId, tenantId, isFirst ? idempotencyKey : null, groupId]);

        await trackCountAdjustment(db, item.id, leaf.quantity, tenantId);
        isFirst = false;
      }
    }
  });
}

// ─── prep production ────────────────────────────────────────────────────────

/**
 * Complete a prep task: deduct raw materials via BOM, add produced quantity.
 *
 * @param {object} db
 * @param {number} kitchenItemId - the produced item being prepped
 * @param {number} quantityProduced - how many units were prepped
 * @param {number} tenantId
 * @param {number} userId
 * @returns {Promise<object>} { produced, consumed: [...] }
 */
async function completePrepProduction(db, kitchenItemId, quantityProduced, tenantId, userId) {
  return withTransaction(db, async () => {
    const item = await dbGet(db, `SELECT * FROM kitchen_items WHERE id = ?`, [kitchenItemId]);
    if (!item) throw new Error(`Kitchen item ${kitchenItemId} not found`);

    // Pre-flight: check raw material availability
    const availability = await checkAvailability(db, kitchenItemId, quantityProduced);
    if (!availability.available) {
      const err = new Error('Insufficient raw materials for prep');
      err.shortages = availability.shortages;
      err.statusCode = 422;
      throw err;
    }

    // Deduct raw materials through BOM
    const rawMaterials = await explodeBOM(db, kitchenItemId, quantityProduced, { ignoreOnHand: true });
    const consumed = [];
    const groupId = `prep:${kitchenItemId}:${Date.now()}`;

    for (const raw of rawMaterials) {
      const rawItem = await dbGet(db, `SELECT id, quantity_on_hand, cost_per_unit, version FROM kitchen_items WHERE id = ?`, [raw.kitchenItemId]);
      if (!rawItem) continue;

      const qtyBefore = rawItem.quantity_on_hand || 0;
      const qtyAfter = qtyBefore - raw.quantity;
      const wentNegative = qtyAfter < 0;

      await versionedQuantityUpdate(db, rawItem.id, qtyAfter, rawItem.version);

      await dbRun(db,
        `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_type, cost_at_transaction, notes, user_id, tenant_id, went_negative, group_id)
         VALUES (?, ?, ?, ?, 'production_consume', 'prep', ?, ?, ?, ?, ?, ?)`,
        [rawItem.id, -raw.quantity, qtyBefore, qtyAfter, rawItem.cost_per_unit || 0, `Consumed for ${item.name}`, userId, tenantId, wentNegative ? 1 : 0, groupId]);

      await trackCountAdjustment(db, rawItem.id, -raw.quantity, tenantId);
      consumed.push({ kitchenItemId: rawItem.id, name: raw.name, quantity: raw.quantity });
    }

    // Add to produced item's on-hand
    const prodBefore = item.quantity_on_hand || 0;
    const prodAfter = prodBefore + quantityProduced;

    await versionedQuantityUpdate(db, kitchenItemId, prodAfter, item.version);

    await dbRun(db,
      `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_type, cost_at_transaction, notes, user_id, tenant_id, group_id)
       VALUES (?, ?, ?, ?, 'production', 'prep', ?, ?, ?, ?, ?)`,
      [kitchenItemId, quantityProduced, prodBefore, prodAfter, item.computed_cost_per_unit || 0, `Prepped ${quantityProduced} ${item.unit || 'units'}`, userId, tenantId, groupId]);

    await trackCountAdjustment(db, kitchenItemId, quantityProduced, tenantId);

    // Create batch if shelf life is tracked
    if (item.shelf_life_hours) {
      await dbRun(db,
        `INSERT INTO kitchen_item_batches (kitchen_item_id, quantity, cost_per_unit, produced_by, tenant_id)
         VALUES (?, ?, ?, ?, ?)`,
        [kitchenItemId, quantityProduced, item.computed_cost_per_unit || 0, userId, tenantId]);
    }

    return { produced: { kitchenItemId, name: item.name, quantity: quantityProduced }, consumed };
  });
}

// ─── cycle detection ────────────────────────────────────────────────────────

/**
 * Check if adding child_id as a component of parent_id would create a cycle.
 * @returns {Promise<boolean>} true if cycle would be created
 */
async function wouldCreateCycle(db, parentId, childId) {
  if (parentId === childId) return true;

  // Walk ancestors of parentId — if childId appears as an ancestor, it's a cycle
  const ancestors = await dbAll(db, `
    WITH RECURSIVE ancestors AS (
      SELECT parent_id FROM kitchen_item_bom WHERE child_id = ?
      UNION ALL
      SELECT b.parent_id FROM kitchen_item_bom b JOIN ancestors a ON b.child_id = a.parent_id
    )
    SELECT parent_id FROM ancestors
  `, [parentId]);

  if (ancestors.some(a => a.parent_id === childId)) return true;

  // Also walk descendants of childId — if parentId appears, cycle
  const descendants = await dbAll(db, `
    WITH RECURSIVE descendants AS (
      SELECT child_id FROM kitchen_item_bom WHERE parent_id = ?
      UNION ALL
      SELECT b.child_id FROM kitchen_item_bom b JOIN descendants d ON b.parent_id = d.child_id
    )
    SELECT child_id FROM descendants
  `, [childId]);

  return descendants.some(d => d.child_id === parentId);
}

// ─── demand forecasting ─────────────────────────────────────────────────────

/**
 * Calculate raw material demand based on sales velocity over the last N days.
 * Walks BOM from menu items → leaf (purchased) items.
 *
 * @returns {Promise<Array>} [{ kitchenItemId, name, unit, dailyDemand, currentStock, daysOfStock, leadTime, reorderPoint, suggestedOrderQty, urgency }]
 */
async function calculateRawMaterialDemand(db, tenantId, lookbackDays = 30) {
  // Get average daily sales per menu item
  const salesVelocity = await dbAll(db, `
    SELECT oi.menu_item_id,
           SUM(oi.quantity) * 1.0 / MAX(1, COUNT(DISTINCT DATE(o.created_at))) as avg_daily_qty
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    WHERE o.tenant_id = ?
      AND o.status = 'completed'
      AND o.created_at >= datetime('now', '-' || ? || ' days')
    GROUP BY oi.menu_item_id
  `, [tenantId, lookbackDays]);

  // Accumulate raw material demand by exploding BOM for each menu item
  const rawDemand = new Map(); // kitchenItemId → { dailyDemand, sources: [...] }

  for (const sv of salesVelocity) {
    const components = await dbAll(db,
      `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`,
      [sv.menu_item_id]);

    for (const comp of components) {
      const leafItems = await explodeBOM(db, comp.kitchen_item_id, comp.quantity * sv.avg_daily_qty, { ignoreOnHand: true });

      for (const leaf of leafItems) {
        if (!rawDemand.has(leaf.kitchenItemId)) {
          rawDemand.set(leaf.kitchenItemId, { dailyDemand: 0, sources: [] });
        }
        const entry = rawDemand.get(leaf.kitchenItemId);
        entry.dailyDemand += leaf.quantity;

        // Get menu item name for drill-down
        const menuItem = await dbGet(db, `SELECT name FROM menu_items WHERE id = ?`, [sv.menu_item_id]);
        entry.sources.push({
          menuItemId: sv.menu_item_id,
          menuItemName: menuItem ? menuItem.name : `Item #${sv.menu_item_id}`,
          dailyQty: leaf.quantity
        });
      }
    }
  }

  // Build suggestion list for purchased items
  const suggestions = [];
  for (const [itemId, demand] of rawDemand) {
    const item = await dbGet(db,
      `SELECT * FROM kitchen_items WHERE id = ? AND item_type = 'purchased'`, [itemId]);
    if (!item) continue; // skip non-purchased items

    const leadTime = item.lead_time_days || 7;
    const safetyStock = demand.dailyDemand * 0.2 * leadTime;
    const reorderPoint = (demand.dailyDemand * leadTime) + safetyStock;
    const currentStock = item.quantity_on_hand || 0;
    const daysOfStock = demand.dailyDemand > 0 ? currentStock / demand.dailyDemand : 999;

    // Check open PO quantities
    const openPO = await dbGet(db, `
      SELECT COALESCE(SUM(poi.quantity_ordered - poi.quantity_received), 0) as qty_on_order
      FROM purchase_order_items poi
      JOIN purchase_orders po ON poi.po_id = po.id
      WHERE poi.kitchen_item_id = ? AND po.status IN ('draft', 'sent', 'approved', 'pending_approval')
    `, [itemId]);
    const qtyOnOrder = openPO ? openPO.qty_on_order : 0;

    const effectiveStock = currentStock + qtyOnOrder;
    const suggestedOrderQty = Math.max(0, Math.ceil(demand.dailyDemand * 14) - effectiveStock);

    let urgency = 'low';
    if (currentStock <= reorderPoint * 0.5) urgency = 'critical';
    else if (currentStock <= reorderPoint) urgency = 'high';
    else if (daysOfStock <= 3) urgency = 'medium';

    suggestions.push({
      kitchenItemId: item.id,
      name: item.name,
      unit: item.unit,
      supplierId: item.supplier_id,
      dailyDemand: Math.round(demand.dailyDemand * 100) / 100,
      currentStock: currentStock,
      qtyOnOrder,
      daysOfStock: Math.round(daysOfStock * 10) / 10,
      leadTime,
      reorderPoint: Math.round(reorderPoint * 100) / 100,
      suggestedOrderQty,
      urgency,
      costPerUnit: item.cost_per_unit || 0,
      sources: demand.sources
    });
  }

  suggestions.sort((a, b) => {
    const urgencyOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    return (urgencyOrder[a.urgency] || 3) - (urgencyOrder[b.urgency] || 3);
  });

  return suggestions;
}

// ─── availability check ─────────────────────────────────────────────────────

/**
 * Check if enough raw materials exist to produce a given quantity of a kitchen item.
 * @returns {Promise<{ available: boolean, shortages: [...] }>}
 */
async function checkAvailability(db, kitchenItemId, quantity) {
  const leafItems = await explodeBOM(db, kitchenItemId, quantity, { ignoreOnHand: true });
  const shortages = [];

  for (const leaf of leafItems) {
    const item = await dbGet(db, `SELECT id, name, unit, quantity_on_hand FROM kitchen_items WHERE id = ?`, [leaf.kitchenItemId]);
    if (!item) continue;

    const onHand = item.quantity_on_hand || 0;
    if (onHand < leaf.quantity) {
      shortages.push({
        kitchenItemId: item.id,
        name: item.name,
        unit: item.unit,
        needed: Math.round(leaf.quantity * 100) / 100,
        onHand: Math.round(onHand * 100) / 100,
        shortage: Math.round((leaf.quantity - onHand) * 100) / 100
      });
    }
  }

  return { available: shortages.length === 0, shortages };
}

// ─── menu item food cost ────────────────────────────────────────────────────

/**
 * Calculate the total food cost for a menu item using BOM-based costing.
 */
async function menuItemFoodCost(db, menuItemId) {
  const components = await dbAll(db,
    `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`,
    [menuItemId]);

  let totalCost = 0;
  const breakdown = [];

  for (const comp of components) {
    const cost = await calculateCost(db, comp.kitchen_item_id);
    const lineCost = cost * comp.quantity;
    totalCost += lineCost;

    const item = await dbGet(db, `SELECT name, unit FROM kitchen_items WHERE id = ?`, [comp.kitchen_item_id]);
    breakdown.push({
      kitchenItemId: comp.kitchen_item_id,
      name: item ? item.name : `Item #${comp.kitchen_item_id}`,
      unit: item ? item.unit : '',
      quantity: comp.quantity,
      costPerUnit: Math.round(cost * 100) / 100,
      totalCost: Math.round(lineCost * 100) / 100
    });
  }

  return { totalCost: Math.round(totalCost * 100) / 100, breakdown };
}

module.exports = {
  explodeBOM,
  calculateCost,
  recalculateAllCosts,
  deductForSale,
  reverseForCancellation,
  completePrepProduction,
  wouldCreateCycle,
  calculateRawMaterialDemand,
  checkAvailability,
  menuItemFoodCost,
  // robustness helpers
  withTransaction,
  versionedQuantityUpdate,
  trackCountAdjustment,
  VersionConflictError,
  // helpers exposed for routes
  dbAll, dbGet, dbRun,
  MAX_BOM_DEPTH
};
