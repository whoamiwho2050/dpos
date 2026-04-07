/**
 * Order Scheduling Service
 *
 * Calculates delivery windows for suppliers based on their delivery days,
 * cutoff times, and holiday calendars. Generates smart order suggestions
 * that cover the gap between deliveries.
 */

const { dbAll, dbGet, dbRun } = require('./bomService');

// ─── DELIVERY WINDOW CALCULATION ────────────────────────────────────────

/**
 * Get the next delivery window for a supplier.
 *
 * @param {object} db
 * @param {object} supplier - supplier row with delivery_days, cutoff_time, holiday_calendar
 * @param {string} fromDate - ISO date (YYYY-MM-DD)
 * @param {string} [fromTime] - current time HH:MM (for cutoff comparison)
 * @param {number} tenantId
 * @returns {Promise<{ deliveryDate, orderByDate, orderByTime, daysUntil, coverageStart }>}
 */
async function getNextDeliveryWindow(db, supplier, fromDate, fromTime, tenantId) {
  const deliveryDays = parseDeliveryDays(supplier.delivery_days);
  if (deliveryDays.length === 0) return null;

  const cutoff = supplier.cutoff_time || '23:59';
  const leadTime = supplier.lead_time_days || 1;
  const now = new Date(fromDate + 'T12:00:00');
  const currentTime = fromTime || new Date().toTimeString().slice(0, 5);

  // Get holidays (occasions with par_multiplier = 0)
  const holidays = await getHolidays(db, tenantId, supplier);

  // Walk forward from tomorrow up to 14 days to find next delivery
  for (let offset = leadTime; offset <= 21; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    const dow = candidate.getDay(); // 0=Sun, 6=Sat
    const dateStr = candidate.toISOString().slice(0, 10);

    if (!deliveryDays.includes(dow)) continue;
    if (holidays.has(dateStr)) continue;

    // Check if we can still order for this window (cutoff for the order-by date)
    const orderByDate = new Date(candidate);
    orderByDate.setDate(candidate.getDate() - leadTime);
    const orderByDateStr = orderByDate.toISOString().slice(0, 10);

    // If the order-by date is today and we're past cutoff, skip
    if (orderByDateStr === fromDate && currentTime >= cutoff) continue;
    // If the order-by date is in the past, skip
    if (orderByDateStr < fromDate) continue;

    return {
      deliveryDate: dateStr,
      orderByDate: orderByDateStr,
      orderByTime: cutoff,
      daysUntil: offset,
      isPastCutoff: orderByDateStr === fromDate && currentTime >= cutoff,
    };
  }
  return null; // No delivery window found in next 21 days
}

/**
 * Get the delivery window AFTER a given date (for calculating coverage period).
 */
async function getNextNextDeliveryWindow(db, supplier, afterDate, tenantId) {
  const nextDay = new Date(afterDate + 'T12:00:00');
  nextDay.setDate(nextDay.getDate() + 1);
  return getNextDeliveryWindow(db, supplier, nextDay.toISOString().slice(0, 10), '00:00', tenantId);
}

// ─── ORDER QUANTITY CALCULATION ─────────────────────────────────────────

/**
 * Calculate suggested order quantities for a supplier, covering the gap
 * between deliveryDate and nextDeliveryDate.
 */
async function calculateOrderQuantities(db, tenantId, supplierId, deliveryDate, nextDeliveryDate) {
  // Get all purchased items from this supplier
  const items = await dbAll(db, `
    SELECT ki.id, ki.name, ki.unit, ki.quantity_on_hand, ki.min_threshold,
           ki.cost_per_unit, ki.lead_time_days
    FROM kitchen_items ki
    WHERE ki.supplier_id = ? AND ki.item_type = 'purchased' AND ki.is_active = 1 AND ki.tenant_id = ?
  `, [supplierId, tenantId]);

  if (items.length === 0) return [];

  // Calculate coverage days
  const dStart = new Date(deliveryDate + 'T12:00:00');
  const dEnd = nextDeliveryDate ? new Date(nextDeliveryDate + 'T12:00:00') : new Date(dStart);
  if (!nextDeliveryDate) dEnd.setDate(dStart.getDate() + 7); // default 7-day coverage
  const coverageDays = Math.max(1, Math.round((dEnd - dStart) / (1000 * 60 * 60 * 24)));

  // For each item, calculate demand across the coverage window
  const parLevelService = require('./parLevelService');
  const suggestions = [];

  for (const item of items) {
    // Sum daily demand for each day in the coverage window
    let totalDemand = 0;
    for (let d = 0; d < coverageDays; d++) {
      const date = new Date(dStart);
      date.setDate(dStart.getDate() + d);
      const dateStr = date.toISOString().slice(0, 10);

      // Get demand for this item on this day by checking which produced items use it
      const usage = await dbAll(db, `
        SELECT bom.quantity, bom.waste_factor, ki.par_level, ki.yield_quantity
        FROM kitchen_item_bom bom
        JOIN kitchen_items ki ON ki.id = bom.parent_id AND ki.item_type = 'produced' AND ki.is_active = 1
        WHERE bom.child_id = ? AND ki.tenant_id = ?
      `, [item.id, tenantId]);

      for (const u of usage) {
        // Resolve dynamic par for the produced item on this day
        let dayPar;
        try {
          const parInfo = await parLevelService.resolveParLevel(db, u.par_level ? undefined : u.id, dateStr, tenantId);
          dayPar = parInfo?.parLevel || u.par_level || 0;
        } catch { dayPar = u.par_level || 0; }

        // Raw material per unit of produced item
        const rawPerUnit = (u.quantity / (u.yield_quantity || 1)) * (1 + (u.waste_factor || 0));
        totalDemand += rawPerUnit * dayPar / coverageDays; // daily portion
      }

      // Also add direct demand from min_threshold as safety
      if (item.min_threshold > 0) {
        totalDemand += item.min_threshold / 7; // spread weekly threshold across days
      }
    }

    // Total demand for the coverage period (with 10% buffer)
    const demandForPeriod = totalDemand * coverageDays * 1.1;
    const onHand = item.quantity_on_hand || 0;

    // Check open PO quantities
    const openPO = await dbGet(db, `
      SELECT COALESCE(SUM(poi.quantity_ordered - COALESCE(poi.quantity_received, 0)), 0) as qty
      FROM purchase_order_items poi
      JOIN purchase_orders po ON poi.po_id = po.id
      WHERE (poi.kitchen_item_id = ? OR poi.stock_id = ?)
        AND po.status IN ('draft', 'review', 'sent', 'approved', 'pending_approval')
    `, [item.id, item.id]);
    const onOrder = openPO?.qty || 0;

    const suggestedQty = Math.max(0, Math.ceil(demandForPeriod - onHand - onOrder));

    // Get last 3 purchase prices
    const priceHistory = await dbAll(db, `
      SELECT poi.unit_price, poi.actual_unit_price, po.created_at
      FROM purchase_order_items poi
      JOIN purchase_orders po ON poi.po_id = po.id
      WHERE (poi.kitchen_item_id = ? OR poi.stock_id = ?) AND po.status IN ('received', 'reconciled')
      ORDER BY po.created_at DESC LIMIT 3
    `, [item.id, item.id]);

    suggestions.push({
      kitchen_item_id: item.id,
      name: item.name,
      unit: item.unit,
      current_stock: onHand,
      on_order: onOrder,
      min_threshold: item.min_threshold,
      coverage_days: coverageDays,
      demand_for_period: Math.round(demandForPeriod * 100) / 100,
      suggested_qty: suggestedQty,
      unit_price: item.cost_per_unit || 0,
      line_total: Math.round(suggestedQty * (item.cost_per_unit || 0) * 100) / 100,
      needs_reorder: onHand <= (item.min_threshold || 0) || suggestedQty > 0,
      price_history: priceHistory.map(p => ({
        price: p.actual_unit_price || p.unit_price,
        date: p.created_at,
      })),
    });
  }

  return suggestions.sort((a, b) => (b.needs_reorder ? 1 : 0) - (a.needs_reorder ? 1 : 0) || b.suggested_qty - a.suggested_qty);
}

// ─── DAILY ORDER DASHBOARD ──────────────────────────────────────────────

/**
 * Generate the chef's daily ordering dashboard.
 * Shows which suppliers need orders today, countdown to cutoffs, and occasion warnings.
 */
async function getDailyOrderDashboard(db, tenantId) {
  const today = new Date().toISOString().slice(0, 10);
  const currentTime = new Date().toTimeString().slice(0, 5);

  // Get all active suppliers with delivery days
  const suppliers = await dbAll(db, `
    SELECT * FROM suppliers WHERE is_active = 1 AND tenant_id = ? AND delivery_days IS NOT NULL
  `, [tenantId]);

  // Get upcoming occasions (next 7 days)
  const occasions = await dbAll(db, `
    SELECT name, start_date, par_multiplier, occasion_type, color
    FROM special_occasions
    WHERE tenant_id = ? AND is_active = 1
      AND start_date BETWEEN DATE(?) AND DATE(?, '+7 days')
    ORDER BY start_date
  `, [tenantId, today, today]);

  const supplierCards = [];

  for (const supplier of suppliers) {
    const nextWindow = await getNextDeliveryWindow(db, supplier, today, currentTime, tenantId);
    if (!nextWindow) continue;

    const nextNextWindow = await getNextNextDeliveryWindow(db, supplier, nextWindow.deliveryDate, tenantId);
    const suggestions = await calculateOrderQuantities(
      db, tenantId, supplier.id,
      nextWindow.deliveryDate,
      nextNextWindow?.deliveryDate || null
    );

    const needsOrder = suggestions.filter(s => s.needs_reorder);
    const totalEstimated = suggestions.reduce((sum, s) => sum + s.line_total, 0);
    const minOrderMet = totalEstimated >= (supplier.min_order_amount || 0);

    // Calculate cutoff countdown
    let cutoffCountdown = null;
    if (nextWindow.orderByDate === today) {
      const cutoffParts = (supplier.cutoff_time || '23:59').split(':');
      const nowParts = currentTime.split(':');
      const cutoffMins = parseInt(cutoffParts[0]) * 60 + parseInt(cutoffParts[1]);
      const nowMins = parseInt(nowParts[0]) * 60 + parseInt(nowParts[1]);
      const remaining = cutoffMins - nowMins;
      if (remaining > 0) {
        cutoffCountdown = { hours: Math.floor(remaining / 60), minutes: remaining % 60, urgent: remaining <= 60 };
      }
    }

    supplierCards.push({
      supplier_id: supplier.id,
      supplier_name: supplier.name,
      contact_person: supplier.contact_person,
      email: supplier.order_email || supplier.email,
      phone: supplier.phone,
      preferred_method: supplier.preferred_order_method || 'email',

      next_delivery: nextWindow.deliveryDate,
      order_by_date: nextWindow.orderByDate,
      order_by_time: nextWindow.orderByTime,
      days_until_delivery: nextWindow.daysUntil,
      cutoff_countdown: cutoffCountdown,
      needs_order_today: nextWindow.orderByDate === today,

      coverage_until: nextNextWindow?.deliveryDate || null,
      items_needing_reorder: needsOrder.length,
      total_items: suggestions.length,
      estimated_total: Math.round(totalEstimated * 100) / 100,
      min_order_amount: supplier.min_order_amount || 0,
      min_order_met: minOrderMet,

      suggestions: suggestions.filter(s => s.suggested_qty > 0),
    });
  }

  // Sort: needs order today first, then by cutoff urgency
  supplierCards.sort((a, b) => {
    if (a.needs_order_today !== b.needs_order_today) return b.needs_order_today ? 1 : -1;
    if (a.cutoff_countdown && b.cutoff_countdown) {
      return (a.cutoff_countdown.hours * 60 + a.cutoff_countdown.minutes) - (b.cutoff_countdown.hours * 60 + b.cutoff_countdown.minutes);
    }
    return a.days_until_delivery - b.days_until_delivery;
  });

  return {
    date: today,
    current_time: currentTime,
    suppliers_needing_orders: supplierCards.filter(s => s.needs_order_today).length,
    total_suppliers: supplierCards.length,
    occasions,
    supplierCards,
  };
}

// ─── HELPERS ────────────────────────────────────────────────────────────

function parseDeliveryDays(json) {
  if (!json) return [];
  try { return JSON.parse(json); }
  catch { return []; }
}

async function getHolidays(db, tenantId, supplier) {
  const holidays = new Set();

  // Get occasions where venue is closed (par_multiplier = 0)
  const closedDays = await dbAll(db, `
    SELECT start_date, end_date FROM special_occasions
    WHERE tenant_id = ? AND is_active = 1 AND par_multiplier = 0
  `, [tenantId]);

  for (const occ of closedDays) {
    const start = new Date(occ.start_date + 'T12:00:00');
    const end = occ.end_date ? new Date(occ.end_date + 'T12:00:00') : start;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      holidays.add(d.toISOString().slice(0, 10));
    }
  }

  // Add supplier-specific holidays
  if (supplier.holiday_calendar && supplier.holiday_calendar !== 'use_occasions') {
    try {
      const extra = JSON.parse(supplier.holiday_calendar);
      if (Array.isArray(extra)) extra.forEach(d => holidays.add(d));
    } catch { /* ignore invalid JSON */ }
  }

  return holidays;
}

module.exports = {
  getNextDeliveryWindow,
  getNextNextDeliveryWindow,
  calculateOrderQuantities,
  getDailyOrderDashboard,
};
