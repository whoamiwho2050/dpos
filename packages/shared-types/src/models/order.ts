// ---------------------------------------------------------------------------
// Order Models
// Source: schema.js — orders, order_items, order_item_modifiers, order_splits,
//         order_split_items, order_courses, order_locks, held_orders,
//         group_orders, group_order_items, table_transfers
// ---------------------------------------------------------------------------

export interface Order {
  id: number;
  order_number: string;
  total_amount: number;
  status: string;
  customer_name: string | null;
  customer_phone: string | null;
  customer_id: number | null;
  order_type: string;
  table_id: number | null;
  covers: number | null;
  subtotal: number | null;
  tax_amount: number | null;
  discount_amount: number | null;
  service_charge: number | null;
  tip_amount: number | null;
  tax_inclusive: boolean;
  discount_id: number | null;
  discount_reason: string | null;
  waiter_id: number | null;
  server_name: string | null;
  transferred_from_table_id: number | null;
  merged_with_order_id: number | null;
  feedback_rating: number | null;
  feedback_comment: string | null;
  estimated_time: string | null;
  scheduled_time: string | null;
  cancelled_at: string | null;
  cancelled_by: number | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: number;
  order_id: number;
  menu_item_id: number;
  quantity: number;
  price: number;
  course_id: number | null;
  order_course_id: number | null;
  special_instructions: string | null;
  tax_rate: number | null;
  tax_amount: number | null;
  discount_amount: number | null;
  discount_reason: string | null;
  voided_at: string | null;
  voided_by: number | null;
  void_reason: string | null;
}

export interface OrderItemModifier {
  id: number;
  order_item_id: number;
  modifier_id: number;
}

export interface OrderSplit {
  id: number;
  order_id: number;
  split_number: number;
  seat_number: number | null;
  subtotal: number;
  tax_amount: number | null;
  discount_amount: number | null;
  service_charge: number | null;
  tip_amount: number | null;
  total_amount: number;
  status: string;
}

export interface OrderSplitItem {
  id: number;
  split_id: number;
  order_item_id: number;
  quantity: number;
}

export interface OrderCourse {
  id: number;
  order_id: number;
  course_id: number;
  status: string;
  fired_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  auto_fire_delay_minutes: number | null;
  call_type: string | null;
  created_at: string;
}

export interface OrderLock {
  id: number;
  order_id: number;
  terminal_id: number;
  user_id: number;
  locked_at: string;
  expires_at: string | null;
}

export interface HeldOrder {
  id: number;
  user_id: number;
  /** JSON-encoded array of held order items */
  items: string;
  /** JSON-encoded customer info */
  customer_info: string | null;
  order_type: string | null;
  table_id: number | null;
  covers: number | null;
  created_at: string;
}

export interface GroupOrder {
  id: number;
  group_code: string;
  session_code: string | null;
  table_id: number | null;
  host_name: string | null;
  status: string;
  created_at: string;
  closed_at: string | null;
}

export interface GroupOrderItem {
  id: number;
  group_order_id: number;
  participant_name: string;
  menu_item_id: number;
  quantity: number;
  price: number;
  /** JSON-encoded modifiers */
  modifiers: string | null;
  special_instructions: string | null;
  tenant_id: number | null;
  created_at: string;
}

export interface TableTransfer {
  id: number;
  order_id: number;
  from_table_id: number | null;
  to_table_id: number;
  transferred_by: number;
  reason: string | null;
  created_at: string;
}
