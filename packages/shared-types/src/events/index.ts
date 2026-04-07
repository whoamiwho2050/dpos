// ---------------------------------------------------------------------------
// Socket.IO Event Types
// ---------------------------------------------------------------------------

import type { Order, OrderItem, OrderCourse } from '../models/order';
import type { RestaurantTable } from '../models/table';
import type { MenuItem } from '../models/menu';
import type { Stock } from '../models/stock';

// -- Order Events ----------------------------------------------------------

export interface OrderCreatedEvent {
  order: Order;
  items: OrderItem[];
}

export interface OrderStatusChangedEvent {
  order_id: number;
  order_number: string;
  old_status: string;
  new_status: string;
  updated_at: string;
}

export interface OrderItemVoidedEvent {
  order_id: number;
  order_item_id: number;
  void_reason: string;
  voided_by: number;
}

export interface OrderCourseFireEvent {
  order_id: number;
  course_id: number;
  course_name: string;
  call_type: string | null;
  fired_at: string;
}

export interface OrderEvents {
  'order:created': (event: OrderCreatedEvent) => void;
  'order:updated': (event: { order: Order }) => void;
  'order:status_changed': (event: OrderStatusChangedEvent) => void;
  'order:item_voided': (event: OrderItemVoidedEvent) => void;
  'order:course_fired': (event: OrderCourseFireEvent) => void;
  'order:cancelled': (event: { order_id: number; reason: string }) => void;
}

// -- Terminal Events -------------------------------------------------------

export interface TerminalLockEvent {
  order_id: number;
  terminal_id: number;
  user_id: number;
  locked_at: string;
}

export interface TerminalEvents {
  'terminal:lock_acquired': (event: TerminalLockEvent) => void;
  'terminal:lock_released': (event: { order_id: number }) => void;
  'terminal:session_started': (event: { terminal_id: number; user_id: number }) => void;
  'terminal:session_ended': (event: { terminal_id: number; user_id: number }) => void;
  'terminal:heartbeat': (event: { terminal_id: number; timestamp: string }) => void;
}

// -- Kitchen Events --------------------------------------------------------

export interface KitchenOrderEvent {
  order_id: number;
  order_number: string;
  items: Array<{
    id: number;
    menu_item_name: string;
    quantity: number;
    special_instructions: string | null;
    course_name: string | null;
    station_id: number | null;
  }>;
}

export interface KitchenEvents {
  'kitchen:new_order': (event: KitchenOrderEvent) => void;
  'kitchen:item_ready': (event: { order_id: number; order_item_id: number }) => void;
  'kitchen:order_ready': (event: { order_id: number; order_number: string }) => void;
  'kitchen:course_fired': (event: OrderCourseFireEvent) => void;
  'kitchen:course_ready': (event: { order_id: number; course_id: number }) => void;
}

// -- Table Events ----------------------------------------------------------

export interface TableStatusEvent {
  table_id: number;
  table_number: string;
  old_status: string;
  new_status: string;
  order_id: number | null;
}

export interface TableEvents {
  'table:status_changed': (event: TableStatusEvent) => void;
  'table:session_opened': (event: { table_id: number; session_id: number; covers: number }) => void;
  'table:session_closed': (event: { table_id: number; session_id: number }) => void;
  'table:transferred': (event: { order_id: number; from_table_id: number; to_table_id: number }) => void;
}

// -- Menu Events -----------------------------------------------------------

export interface MenuEvents {
  'menu:item_updated': (event: { item: MenuItem }) => void;
  'menu:item_86d': (event: { menu_item_id: number; is_86d: boolean; item_name: string }) => void;
  'menu:availability_changed': (event: { menu_item_id: number; is_available: boolean }) => void;
}

// -- Stock Events ----------------------------------------------------------

export interface StockEvents {
  'stock:low_alert': (event: { stock_id: number; name: string; quantity: number; min_threshold: number }) => void;
  'stock:restocked': (event: { stock_id: number; name: string; quantity_added: number; new_quantity: number }) => void;
  'stock:expiry_alert': (event: { stock_id: number; name: string; expiry_date: string }) => void;
}

// -- Combined Server-to-Client / Client-to-Server event maps ---------------

export interface ServerToClientEvents
  extends OrderEvents,
    TerminalEvents,
    KitchenEvents,
    TableEvents,
    MenuEvents,
    StockEvents {}

export interface ClientToServerEvents {
  'join:tenant': (tenant_id: number) => void;
  'leave:tenant': (tenant_id: number) => void;
  'join:kitchen': (station_id?: number) => void;
  'join:tables': () => void;
}
