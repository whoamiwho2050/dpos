// ---------------------------------------------------------------------------
// Campaign, Print Station & Segment Models
// Source: schema.js — campaigns, customer_segments (aliased as Segment),
//         print_stations, print_station_categories
// ---------------------------------------------------------------------------

export interface Campaign {
  id: number;
  name: string;
  type: string;
  segment_id: number | null;
  subject: string | null;
  body: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
  status: string;
  created_by: number | null;
  created_at: string;
}

/** Alias for customer_segments table */
export interface Segment {
  id: number;
  name: string;
  /** JSON-encoded segment criteria */
  criteria_json: string | null;
  auto_update: boolean;
  created_at: string;
}

export interface PrintStation {
  id: number;
  name: string;
  /** 'kitchen', 'bar', 'receipt', etc. */
  station_type: string;
  /** 'screen', 'thermal', 'network', etc. */
  printer_type: string;
  printer_ip: string | null;
  printer_port: number;
  is_active: boolean;
  print_header: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface PrintStationCategory {
  id: number;
  station_id: number;
  category_id: number;
}
