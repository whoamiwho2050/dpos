// ---------------------------------------------------------------------------
// Stock & Inventory Models
// Source: schema.js — stock, stock_categories, stock_batches,
//         stock_transactions, menu_item_ingredients, suppliers
// ---------------------------------------------------------------------------

export interface Stock {
  id: number;
  name: string;
  unit: string;
  quantity: number;
  min_threshold: number;
  cost_per_unit: number;
  supplier: string | null;
  supplier_id: number | null;
  category: string | null;
  expiry_date: string | null;
  track_expiry: boolean;
  expiry_alert_days: number;
  last_restocked: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockCategory {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
}

export interface StockBatch {
  id: number;
  stock_id: number;
  batch_number: string | null;
  quantity: number;
  expiry_date: string | null;
  cost_per_unit: number | null;
  received_date: string;
}

export interface StockTransaction {
  id: number;
  stock_id: number;
  quantity_change: number;
  quantity_before: number | null;
  quantity_after: number | null;
  transaction_type: string;
  reason_code: string | null;
  reference_id: number | null;
  user_id: number | null;
  cost_at_transaction: number | null;
  notes: string | null;
  created_at: string;
}

export interface MenuItemIngredient {
  id: number;
  menu_item_id: number;
  stock_id: number;
  quantity_required: number;
}

export interface Supplier {
  id: number;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  /** JSON-encoded array of delivery day numbers */
  delivery_days: string | null;
  cutoff_time: string | null;
  lead_time_days: number;
  min_order_amount: number;
  preferred_order_method: string;
  order_email: string | null;
  payment_terms: string;
  account_number: string | null;
  email_template: string | null;
  auto_send: boolean;
  /** 'use_occasions' or custom calendar config */
  holiday_calendar: string;
  notes_for_orders: string | null;
  created_at: string;
  updated_at: string;
}
