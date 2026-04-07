// ---------------------------------------------------------------------------
// Delivery Models
// Source: schema.js — deliveries, delivery_zones
// ---------------------------------------------------------------------------

export interface Delivery {
  id: number;
  order_id: number;
  delivery_address: string;
  delivery_fee: number;
  estimated_time: number | null;
  driver_id: number | null;
  driver_name: string | null;
  status: string;
  zone_id: number | null;
  assigned_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface DeliveryZone {
  id: number;
  name: string;
  /** Comma-separated or JSON postcodes */
  postcodes: string;
  base_fee: number;
  per_km_fee: number;
  min_order_amount: number;
  is_active: boolean;
  created_at: string;
}
