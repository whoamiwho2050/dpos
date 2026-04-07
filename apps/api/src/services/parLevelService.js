/**
 * Advanced Par Level Service
 *
 * Handles dynamic par levels that vary by:
 *  - Day of week (Mon=slow, Fri/Sat=busy)
 *  - Special occasions (Christmas, Valentine's, local events)
 *  - Historical sales patterns (auto-computed from order data)
 *
 * The resolution order for a given item on a given date:
 *  1. Occasion per-item override (fixed_par_level or par_multiplier)
 *  2. Occasion global multiplier applied to day-of-week par
 *  3. Day-of-week par schedule (par_level_schedules table)
 *  4. Base par level (kitchen_items.par_level) — fallback
 */

const { dbAll, dbGet, dbRun } = require('./bomService');

// ─── PAR LEVEL RESOLUTION ────────────────────────────────────────────────

/**
 * Resolve the effective par level for a kitchen item on a specific date.
 * Considers: day-of-week schedule, occasion overrides, occasion multipliers.
 *
 * @param {object} db
 * @param {number} kitchenItemId
 * @param {string} date - ISO date string (YYYY-MM-DD)
 * @param {number} tenantId
 * @returns {Promise<{ parLevel: number, source: string, multiplier: number, details: object }>}
 */
async function resolveParLevel(db, kitchenItemId, date, tenantId) {
  const dayOfWeek = new Date(date + 'T12:00:00').getDay(); // 0=Sun, 6=Sat

  // Get base par from kitchen_items
  const item = await dbGet(db,
    `SELECT par_level, name FROM kitchen_items WHERE id = ? AND tenant_id = ?`,
    [kitchenItemId, tenantId]);
  const basePar = item?.par_level || 0;

  // Check for day-of-week schedule
  const daySchedule = await dbGet(db,
    `SELECT par_level, min_prep, max_prep, notes FROM par_level_schedules WHERE kitchen_item_id = ? AND day_of_week = ?`,
    [kitchenItemId, dayOfWeek]);

  let effectivePar = daySchedule ? daySchedule.par_level : basePar;
  let source = daySchedule ? `day_schedule_${dayOfWeek}` : 'base';
  let multiplier = 1.0;
  let occasionName = null;

  // Check for active occasions on this date
  const occasions = await dbAll(db,
    `SELECT so.*, opo.par_multiplier as item_multiplier, opo.fixed_par_level
     FROM special_occasions so
     LEFT JOIN occasion_par_overrides opo ON opo.occasion_id = so.id AND opo.kitchen_item_id = ?
     WHERE so.tenant_id = ? AND so.is_active = 1
       AND DATE(?) >= so.start_date
       AND DATE(?) <= COALESCE(so.end_date, so.start_date)
     ORDER BY so.created_at DESC`,
    [kitchenItemId, tenantId, date, date]);

  if (occasions.length > 0) {
    const occasion = occasions[0]; // Use most recently created if multiple overlap
    occasionName = occasion.name;

    if (occasion.fixed_par_level !== null && occasion.fixed_par_level !== undefined) {
      // Per-item fixed override takes absolute priority
      effectivePar = occasion.fixed_par_level;
      source = `occasion_fixed:${occasion.name}`;
      multiplier = 1.0;
    } else {
      // Apply multiplier (per-item override or occasion default)
      multiplier = occasion.item_multiplier || occasion.par_multiplier || 1.0;
      effectivePar = effectivePar * multiplier;
      source = `occasion_multiplier:${occasion.name}`;
    }
  }

  // Apply min/max bounds from day schedule if present
  if (daySchedule) {
    if (daySchedule.min_prep > 0) effectivePar = Math.max(effectivePar, daySchedule.min_prep);
    if (daySchedule.max_prep > 0) effectivePar = Math.min(effectivePar, daySchedule.max_prep);
  }

  return {
    parLevel: Math.round(effectivePar * 100) / 100,
    basePar,
    dayPar: daySchedule?.par_level || null,
    multiplier,
    source,
    occasionName,
    dayOfWeek,
    dayName: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dayOfWeek],
  };
}

/**
 * Resolve par levels for ALL produced kitchen items on a specific date.
 * Used by prep list generation for batch resolution.
 */
async function resolveAllParLevels(db, tenantId, date) {
  const dayOfWeek = new Date(date + 'T12:00:00').getDay();

  // Get all produced items with base par
  const items = await dbAll(db,
    `SELECT id, par_level, name FROM kitchen_items WHERE tenant_id = ? AND item_type = 'produced' AND is_active = 1`,
    [tenantId]);

  // Get all day-of-week schedules for this day
  const daySchedules = await dbAll(db,
    `SELECT kitchen_item_id, par_level, min_prep, max_prep FROM par_level_schedules WHERE tenant_id = ? AND day_of_week = ?`,
    [tenantId, dayOfWeek]);
  const dayMap = {};
  daySchedules.forEach(d => { dayMap[d.kitchen_item_id] = d; });

  // Get active occasions
  const occasions = await dbAll(db,
    `SELECT * FROM special_occasions WHERE tenant_id = ? AND is_active = 1
     AND DATE(?) >= start_date AND DATE(?) <= COALESCE(end_date, start_date)`,
    [tenantId, date, date]);

  // Get per-item occasion overrides
  const overrides = {};
  for (const occ of occasions) {
    const oRows = await dbAll(db,
      `SELECT kitchen_item_id, par_multiplier, fixed_par_level FROM occasion_par_overrides WHERE occasion_id = ?`,
      [occ.id]);
    oRows.forEach(o => { overrides[o.kitchen_item_id] = { ...o, occasionName: occ.name, globalMultiplier: occ.par_multiplier }; });
  }

  const globalMultiplier = occasions.length > 0 ? (occasions[0].par_multiplier || 1.0) : 1.0;
  const globalOccasion = occasions.length > 0 ? occasions[0].name : null;

  return items.map(item => {
    let par = dayMap[item.id]?.par_level ?? item.par_level ?? 0;
    let source = dayMap[item.id] ? 'day_schedule' : 'base';
    let multiplier = 1.0;
    let occasionName = null;

    const override = overrides[item.id];
    if (override) {
      if (override.fixed_par_level !== null && override.fixed_par_level !== undefined) {
        par = override.fixed_par_level;
        source = 'occasion_fixed';
        occasionName = override.occasionName;
      } else {
        multiplier = override.par_multiplier || override.globalMultiplier || globalMultiplier;
        par = par * multiplier;
        source = 'occasion_multiplier';
        occasionName = override.occasionName;
      }
    } else if (globalMultiplier !== 1.0) {
      par = par * globalMultiplier;
      multiplier = globalMultiplier;
      source = 'occasion_global';
      occasionName = globalOccasion;
    }

    // Apply bounds
    const ds = dayMap[item.id];
    if (ds?.min_prep > 0) par = Math.max(par, ds.min_prep);
    if (ds?.max_prep > 0) par = Math.min(par, ds.max_prep);

    return {
      kitchen_item_id: item.id,
      name: item.name,
      basePar: item.par_level || 0,
      effectivePar: Math.round(par * 100) / 100,
      source,
      multiplier,
      occasionName,
    };
  });
}

// ─── SALES PATTERN COMPUTATION ──────────────────────────────────────���───

/**
 * Compute and store sales patterns by day-of-week for all produced kitchen items.
 * Analyzes order history to find how much of each produced item is needed per day.
 *
 * @param {object} db
 * @param {number} tenantId
 * @param {number} [lookbackWeeks=12] - How many weeks of data to analyze
 */
async function computeSalesPatterns(db, tenantId, lookbackWeeks = 12) {
  const lookbackDays = lookbackWeeks * 7;

  // Get daily usage of each produced kitchen item, grouped by day-of-week
  // Traces: orders → order_items → menu_item_components → kitchen_items (produced)
  const patterns = await dbAll(db, `
    SELECT
      mc.kitchen_item_id,
      ki.name,
      CAST(strftime('%w', o.created_at) AS INTEGER) as day_of_week,
      DATE(o.created_at) as order_date,
      SUM(oi.quantity * mc.quantity) as daily_qty
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    JOIN menu_item_components mc ON mc.menu_item_id = oi.menu_item_id
    JOIN kitchen_items ki ON ki.id = mc.kitchen_item_id AND ki.item_type = 'produced'
    WHERE o.tenant_id = ?
      AND o.status = 'completed'
      AND o.created_at >= datetime('now', '-${lookbackDays} days')
    GROUP BY mc.kitchen_item_id, DATE(o.created_at)
    ORDER BY mc.kitchen_item_id, order_date
  `, [tenantId]);

  // Aggregate per item per day-of-week
  const buckets = {}; // key: `${item_id}_${dow}` → [qty, qty, qty, ...]
  for (const row of patterns) {
    const key = `${row.kitchen_item_id}_${row.day_of_week}`;
    if (!buckets[key]) buckets[key] = { kitchen_item_id: row.kitchen_item_id, day_of_week: row.day_of_week, name: row.name, values: [] };
    buckets[key].values.push(row.daily_qty);
  }

  // Calculate statistics and upsert
  let count = 0;
  for (const bucket of Object.values(buckets)) {
    const sorted = bucket.values.sort((a, b) => a - b);
    const n = sorted.length;
    const avg = sorted.reduce((s, v) => s + v, 0) / n;
    const median = n % 2 === 0 ? (sorted[n / 2 - 1] + sorted[n / 2]) / 2 : sorted[Math.floor(n / 2)];
    const max = sorted[n - 1];
    const p75Idx = Math.ceil(n * 0.75) - 1;
    const p75 = sorted[Math.min(p75Idx, n - 1)];

    await dbRun(db, `
      INSERT INTO sales_day_patterns (tenant_id, kitchen_item_id, day_of_week, avg_daily_qty, median_daily_qty, max_daily_qty, p75_daily_qty, sample_weeks, last_computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(tenant_id, kitchen_item_id, day_of_week) DO UPDATE SET
        avg_daily_qty = excluded.avg_daily_qty,
        median_daily_qty = excluded.median_daily_qty,
        max_daily_qty = excluded.max_daily_qty,
        p75_daily_qty = excluded.p75_daily_qty,
        sample_weeks = excluded.sample_weeks,
        last_computed_at = CURRENT_TIMESTAMP
    `, [tenantId, bucket.kitchen_item_id, bucket.day_of_week,
        Math.round(avg * 100) / 100, Math.round(median * 100) / 100,
        Math.round(max * 100) / 100, Math.round(p75 * 100) / 100, n]);
    count++;
  }

  return { patternsComputed: count, lookbackWeeks };
}

/**
 * Get sales patterns for a specific day-of-week.
 * Returns forecasted demand per produced kitchen item.
 */
async function getSalesPatternsForDay(db, tenantId, dayOfWeek) {
  return dbAll(db, `
    SELECT sp.*, ki.name, ki.unit, ki.station_id, ks.name as station_name
    FROM sales_day_patterns sp
    JOIN kitchen_items ki ON ki.id = sp.kitchen_item_id
    LEFT JOIN kitchen_stations ks ON ks.id = ki.station_id
    WHERE sp.tenant_id = ? AND sp.day_of_week = ?
    ORDER BY sp.avg_daily_qty DESC
  `, [tenantId, dayOfWeek]);
}

// ─── SMART FORECAST (combining patterns + par + occasions) ──────────────

/**
 * Generate a smart forecast for a specific prep date.
 * Combines:
 *  - Historical sales patterns (by day-of-week)
 *  - Dynamic par levels (day schedule + occasion multipliers)
 *  - Current on-hand inventory
 *  - Buffer percentage
 *
 * @param {object} db
 * @param {number} tenantId
 * @param {string} prepDate - YYYY-MM-DD
 * @param {number} [bufferPct=10] - Extra buffer (10 = 10%)
 * @returns {Promise<Array>} Prep items with quantities
 */
async function generateSmartForecast(db, tenantId, prepDate, bufferPct = 10) {
  const dayOfWeek = new Date(prepDate + 'T12:00:00').getDay();
  const buffer = bufferPct / 100;

  // 1. Get dynamic par levels for this date
  const parLevels = await resolveAllParLevels(db, tenantId, prepDate);
  const parMap = {};
  parLevels.forEach(p => { parMap[p.kitchen_item_id] = p; });

  // 2. Get sales patterns for this day-of-week
  const patterns = await getSalesPatternsForDay(db, tenantId, dayOfWeek);
  const patternMap = {};
  patterns.forEach(p => { patternMap[p.kitchen_item_id] = p; });

  // 3. Get all produced items with current on-hand
  const items = await dbAll(db, `
    SELECT ki.id, ki.name, ki.quantity_on_hand, ki.par_level, ki.yield_quantity, ki.yield_unit,
           ki.unit, ki.station_id, ki.prep_time_mins, ki.shelf_life_hours,
           ks.name as station_name, ks.color as station_color
    FROM kitchen_items ki
    LEFT JOIN kitchen_stations ks ON ks.id = ki.station_id
    WHERE ki.tenant_id = ? AND ki.item_type = 'produced' AND ki.is_active = 1
  `, [tenantId]);

  // 4. Get active occasions for display
  const occasions = await dbAll(db, `
    SELECT name, par_multiplier, occasion_type FROM special_occasions
    WHERE tenant_id = ? AND is_active = 1
      AND DATE(?) >= start_date AND DATE(?) <= COALESCE(end_date, start_date)
  `, [tenantId, prepDate, prepDate]);

  // 5. Calculate prep quantities
  const results = items.map(item => {
    const parInfo = parMap[item.id] || { effectivePar: item.par_level || 0, source: 'base', multiplier: 1.0 };
    const pattern = patternMap[item.id];

    // Forecast from historical patterns (with buffer)
    const patternForecast = pattern ? pattern.p75_daily_qty * (1 + buffer) : 0;

    // Use the higher of: dynamic par OR pattern-based forecast
    const target = Math.max(parInfo.effectivePar, patternForecast);
    const onHand = item.quantity_on_hand || 0;
    const needed = Math.max(0, target - onHand);

    // Priority: critical if on-hand < 30% of target
    const priority = target > 0 && onHand / target < 0.3 ? 1 : 0;

    return {
      kitchen_item_id: item.id,
      item_name: item.name,
      station_id: item.station_id,
      station_name: item.station_name,
      station_color: item.station_color,

      // Par info
      base_par: item.par_level || 0,
      effective_par: parInfo.effectivePar,
      par_source: parInfo.source,
      par_multiplier: parInfo.multiplier,
      occasion_name: parInfo.occasionName,

      // Pattern info
      pattern_avg: pattern?.avg_daily_qty || 0,
      pattern_p75: pattern?.p75_daily_qty || 0,
      pattern_max: pattern?.max_daily_qty || 0,
      pattern_forecast: Math.round(patternForecast * 100) / 100,
      sample_weeks: pattern?.sample_weeks || 0,

      // Prep calculation
      target: Math.round(target * 100) / 100,
      current_on_hand: onHand,
      quantity_required: Math.ceil(needed * 100) / 100,
      unit: item.unit || item.yield_unit || 'portion',
      priority,
      prep_time_mins: item.prep_time_mins || 0,
      shelf_life_hours: item.shelf_life_hours,
    };
  }).filter(item => item.quantity_required > 0 || item.effective_par > 0);

  // Sort: priority first, then by station, then by quantity needed
  results.sort((a, b) => b.priority - a.priority || (a.station_name || '').localeCompare(b.station_name || '') || b.quantity_required - a.quantity_required);

  const dayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dayOfWeek];

  return {
    prepDate,
    dayOfWeek,
    dayName,
    occasions: occasions.map(o => ({ name: o.name, multiplier: o.par_multiplier, type: o.occasion_type })),
    items: results,
    summary: {
      total_items: results.filter(r => r.quantity_required > 0).length,
      total_prep_time_mins: results.reduce((s, r) => s + (r.quantity_required > 0 ? r.prep_time_mins : 0), 0),
      stations: [...new Set(results.filter(r => r.quantity_required > 0).map(r => r.station_name).filter(Boolean))].length,
      has_occasion: occasions.length > 0,
      occasion_names: occasions.map(o => o.name).join(', '),
    },
  };
}

// ─── OCCASION MANAGEMENT HELPERS ────────────────────────────────────────

/**
 * Seed common holidays/occasions for a tenant (NZ-focused, adaptable).
 */
async function seedDefaultOccasions(db, tenantId) {
  const year = new Date().getFullYear();
  const occasions = [
    // Fixed date holidays
    ['New Year\'s Day',      'holiday',   `${year}-01-01`, null, 0.3, '#ef4444'],
    ['Waitangi Day',         'holiday',   `${year}-02-06`, null, 1.2, '#3b82f6'],
    ['Valentine\'s Day',     'event',     `${year}-02-14`, null, 1.8, '#ec4899'],
    ['Easter Weekend',       'holiday',   `${year}-04-18`, `${year}-04-21`, 1.5, '#a855f7'],
    ['Mother\'s Day',        'event',     `${year}-05-11`, null, 1.7, '#f472b6'],
    ['Father\'s Day',        'event',     `${year}-09-07`, null, 1.4, '#3b82f6'],
    ['Labour Day',           'holiday',   `${year}-10-27`, null, 1.3, '#22c55e'],
    ['Christmas Eve',        'event',     `${year}-12-24`, null, 1.6, '#ef4444'],
    ['Christmas Day',        'holiday',   `${year}-12-25`, null, 0.0, '#ef4444'],  // 0 = closed
    ['Boxing Day',           'holiday',   `${year}-12-26`, null, 0.5, '#f97316'],
    ['New Year\'s Eve',      'event',     `${year}-12-31`, null, 2.0, '#eab308'],
    // Next year
    ['New Year\'s Day',      'holiday',   `${year + 1}-01-01`, null, 0.3, '#ef4444'],
    ['Valentine\'s Day',     'event',     `${year + 1}-02-14`, null, 1.8, '#ec4899'],
  ];

  let count = 0;
  for (const [name, type, start, end, mult, color] of occasions) {
    try {
      await dbRun(db,
        `INSERT OR IGNORE INTO special_occasions (tenant_id, name, occasion_type, start_date, end_date, par_multiplier, color, is_active) VALUES (?,?,?,?,?,?,?,1)`,
        [tenantId, name, type, start, end, mult, color]);
      count++;
    } catch (e) { /* ignore duplicates */ }
  }
  return count;
}

/**
 * Auto-suggest day-of-week par levels based on historical patterns.
 * Analyzes sales data and proposes par schedules.
 */
async function suggestDayOfWeekPars(db, tenantId) {
  // Compute patterns first
  await computeSalesPatterns(db, tenantId, 12);

  // Get all produced items
  const items = await dbAll(db, `
    SELECT ki.id, ki.name, ki.par_level, ki.unit FROM kitchen_items ki
    WHERE ki.tenant_id = ? AND ki.item_type = 'produced' AND ki.is_active = 1 AND ki.par_level > 0
  `, [tenantId]);

  const suggestions = [];

  for (const item of items) {
    // Get all patterns for this item
    const patterns = await dbAll(db,
      `SELECT day_of_week, avg_daily_qty, p75_daily_qty, max_daily_qty, sample_weeks
       FROM sales_day_patterns WHERE tenant_id = ? AND kitchen_item_id = ?
       ORDER BY day_of_week`, [tenantId, item.id]);

    if (patterns.length < 3) continue; // Not enough data

    // Find the busiest day as reference
    const maxAvg = Math.max(...patterns.map(p => p.avg_daily_qty));
    if (maxAvg === 0) continue;

    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const schedule = patterns.map(p => {
      const ratio = p.avg_daily_qty / maxAvg;
      // Scale par level: busiest day gets full par, slower days get proportionally less
      const suggestedPar = Math.max(1, Math.round(item.par_level * ratio * 10) / 10);
      return {
        day_of_week: p.day_of_week,
        day_name: dayNames[p.day_of_week],
        suggested_par: suggestedPar,
        avg_demand: Math.round(p.avg_daily_qty * 10) / 10,
        p75_demand: Math.round(p.p75_daily_qty * 10) / 10,
        ratio: Math.round(ratio * 100),
        sample_weeks: p.sample_weeks,
      };
    });

    suggestions.push({
      kitchen_item_id: item.id,
      name: item.name,
      unit: item.unit,
      current_par: item.par_level,
      schedule,
    });
  }

  return suggestions;
}

module.exports = {
  resolveParLevel,
  resolveAllParLevels,
  computeSalesPatterns,
  getSalesPatternsForDay,
  generateSmartForecast,
  seedDefaultOccasions,
  suggestDayOfWeekPars,
};
