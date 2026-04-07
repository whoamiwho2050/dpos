// ---------------------------------------------------------------------------
// Order API Types
// ---------------------------------------------------------------------------

import type { Order, OrderItem, OrderSplit } from '../models/order';

export interface CreateOrderRequest {
  order_type?: string;
  table_id?: number;
  covers?: number;
  customer_id?: number;
  customer_name?: string;
  customer_phone?: string;
  items: CreateOrderItemRequest[];
  discount_id?: number;
  discount_reason?: string;
  scheduled_time?: string;
  waiter_id?: number;
  server_name?: string;
}

export interface CreateOrderItemRequest {
  menu_item_id: number;
  quantity: number;
  price: number;
  course_id?: number;
  special_instructions?: string;
  modifier_ids?: number[];
}

export interface UpdateOrderStatusRequest {
  status: string;
  cancel_reason?: string;
}

export interface OrderResponse extends Order {
  items: OrderItemResponse[];
  payments?: Array<{ id: number; payment_method: string; amount: number; status: string }>;
  table?: { id: number; table_number: string; area_name?: string } | null;
  customer?: { id: number; name: string; phone: string | null } | null;
}

export interface OrderItemResponse extends OrderItem {
  menu_item_name?: string;
  modifiers?: Array<{ id: number; name: string; price_adjustment: number }>;
}

export interface SplitOrderRequest {
  order_id: number;
  splits: Array<{
    seat_number?: number;
    item_ids: Array<{ order_item_id: number; quantity: number }>;
  }>;
}

export interface SplitOrderResponse {
  order_id: number;
  splits: OrderSplit[];
}

export interface VoidOrderItemRequest {
  order_item_id: number;
  void_reason: string;
}

export interface TransferTableRequest {
  order_id: number;
  to_table_id: number;
  reason?: string;
}

export interface MergeOrdersRequest {
  source_order_id: number;
  target_order_id: number;
}

export interface AddOrderItemsRequest {
  order_id: number;
  items: CreateOrderItemRequest[];
}

export interface FireCourseRequest {
  order_id: number;
  course_id: number;
  call_type?: string;
}
