// ---------------------------------------------------------------------------
// Table & Reservation Models
// Source: schema.js — restaurant_areas, restaurant_tables, table_sessions,
//         reservations, waitlist
// ---------------------------------------------------------------------------

export interface RestaurantArea {
  id: number;
  name: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
}

export interface RestaurantTable {
  id: number;
  area_id: number | null;
  table_number: string;
  capacity: number;
  shape: string;
  pos_x: number;
  pos_y: number;
  width: number;
  height: number;
  status: string;
  current_order_id: number | null;
  current_covers: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TableSession {
  id: number;
  table_id: number;
  order_id: number | null;
  covers: number;
  opened_at: string;
  closed_at: string | null;
  seated_at: string | null;
}

export interface Reservation {
  id: number;
  table_id: number | null;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string | null;
  party_size: number;
  reservation_date: string;
  reservation_time: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface Waitlist {
  id: number;
  customer_name: string;
  customer_phone: string | null;
  party_size: number;
  estimated_wait: number | null;
  status: string;
  added_at: string;
  seated_at: string | null;
  notes: string | null;
}
