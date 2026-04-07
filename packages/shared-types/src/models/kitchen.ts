// ---------------------------------------------------------------------------
// Kitchen & Recipe Models
// Source: schema.js — kitchen_items, kitchen_item_bom, kitchen_stations,
//         recipes, recipe_ingredients, prep_lists, prep_list_items,
//         waste_log, prep_counts, kitchen_item_batches,
//         inventory_transactions, menu_item_components,
//         par_level_schedules, special_occasions, occasion_par_overrides,
//         sales_day_patterns
// ---------------------------------------------------------------------------

export interface KitchenItem {
  id: number;
  tenant_id: number;
  name: string;
  description: string | null;
  category: string | null;
  /** 'purchased' (raw material), 'produced' (made in-house), or 'phantom' (pass-through assembly) */
  item_type: string;
  unit: string;
  quantity_on_hand: number;
  min_threshold: number;
  par_level: number;
  track_inventory: boolean;
  cost_per_unit: number;
  supplier_id: number | null;
  barcode: string | null;
  lead_time_days: number;
  yield_quantity: number;
  yield_unit: string | null;
  /** Percentage of yield lost during production */
  yield_loss_pct: number;
  prep_time_mins: number | null;
  station_id: number | null;
  shelf_life_hours: number | null;
  difficulty: string;
  instructions: string | null;
  chef_notes: string | null;
  allergens: string | null;
  image_url: string | null;
  /** Auto-calculated cost based on BOM */
  computed_cost_per_unit: number | null;
  cost_last_calculated_at: string | null;
  track_expiry: boolean;
  expiry_date: string | null;
  expiry_alert_days: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface KitchenItemBOM {
  id: number;
  parent_id: number;
  child_id: number;
  quantity: number;
  unit: string | null;
  sort_order: number;
  notes: string | null;
  is_optional: boolean;
  /** Extra percentage to account for production waste */
  waste_factor: number;
}

export interface KitchenStation {
  id: number;
  tenant_id: number;
  name: string;
  code: string;
  color: string | null;
  print_station_id: number | null;
  display_order: number;
  is_active: boolean;
}

export interface Recipe {
  id: number;
  tenant_id: number;
  name: string;
  description: string | null;
  category: string | null;
  yield_quantity: number;
  yield_unit: string;
  prep_time_mins: number | null;
  cost_per_yield: number | null;
  station_id: number | null;
  image_url: string | null;
  instructions: string | null;
  chef_notes: string | null;
  allergens: string | null;
  difficulty: string;
  shelf_life_hours: number | null;
  par_level: number | null;
  par_unit: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredient {
  id: number;
  recipe_id: number;
  stock_id: number | null;
  sub_recipe_id: number | null;
  quantity: number;
  unit: string | null;
  notes: string | null;
  sort_order: number;
}

export interface PrepList {
  id: number;
  tenant_id: number;
  prep_date: string;
  sales_date: string | null;
  status: string;
  created_by: number | null;
  notes: string | null;
  created_at: string;
}

export interface PrepListItem {
  id: number;
  prep_list_id: number;
  recipe_id: number | null;
  stock_id: number | null;
  kitchen_item_id: number | null;
  item_name: string;
  quantity_required: number;
  quantity_prepped: number;
  unit: string | null;
  assigned_to: number | null;
  station_id: number | null;
  par_level: number | null;
  current_on_hand: number;
  priority: number;
  status: string;
  notes: string | null;
  sort_order: number;
  completed_at: string | null;
  completed_by: number | null;
}

export interface WasteLog {
  id: number;
  tenant_id: number;
  stock_id: number | null;
  recipe_id: number | null;
  kitchen_item_id: number | null;
  quantity: number;
  unit: string | null;
  cost_amount: number | null;
  reason: string;
  station_id: number | null;
  logged_by: number;
  logged_at: string;
  notes: string | null;
  shift_date: string | null;
}

export interface PrepCount {
  id: number;
  tenant_id: number;
  recipe_id: number;
  count_date: string;
  quantity_on_hand: number;
  unit: string | null;
  counted_by: number | null;
  counted_at: string;
}

export interface KitchenItemBatch {
  id: number;
  kitchen_item_id: number;
  batch_number: string | null;
  quantity: number;
  expiry_date: string | null;
  cost_per_unit: number | null;
  produced_date: string;
  received_date: string | null;
  produced_by: number | null;
  tenant_id: number | null;
}

export interface InventoryTransaction {
  id: number;
  kitchen_item_id: number;
  quantity_change: number;
  quantity_before: number | null;
  quantity_after: number | null;
  transaction_type: string;
  reason_code: string | null;
  reference_id: number | null;
  reference_type: string | null;
  user_id: number | null;
  cost_at_transaction: number | null;
  notes: string | null;
  tenant_id: number | null;
  created_at: string;
}

export interface ParLevelSchedule {
  id: number;
  tenant_id: number;
  kitchen_item_id: number;
  /** Day of week (0=Sun, 1=Mon, ..., 6=Sat) */
  day_of_week: number;
  par_level: number;
  min_prep: number;
  max_prep: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SpecialOccasion {
  id: number;
  tenant_id: number;
  name: string;
  /** 'holiday', 'event', 'promotion', etc. */
  occasion_type: string;
  start_date: string;
  end_date: string | null;
  /** 1.0 = normal demand, 1.5 = 50% increase, 0 = closed */
  par_multiplier: number;
  is_recurring: boolean;
  recurrence_rule: string | null;
  color: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OccasionParOverride {
  id: number;
  occasion_id: number;
  kitchen_item_id: number;
  par_multiplier: number | null;
  fixed_par_level: number | null;
  notes: string | null;
}

export interface SalesDayPattern {
  id: number;
  tenant_id: number;
  kitchen_item_id: number;
  day_of_week: number;
  avg_daily_qty: number;
  median_daily_qty: number;
  max_daily_qty: number;
  /** 75th percentile daily quantity */
  p75_daily_qty: number;
  sample_weeks: number;
  last_computed_at: string;
}
