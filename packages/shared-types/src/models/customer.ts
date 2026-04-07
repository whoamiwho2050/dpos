// ---------------------------------------------------------------------------
// Customer Models
// Source: schema.js — customers, loyalty_points, loyalty_transactions,
//         customer_saved_addresses, customer_favorites, customer_reviews,
//         customer_preferences, customer_segments
// ---------------------------------------------------------------------------

export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  password_hash: string | null;
  total_orders: number;
  total_spent: number;
  created_at: string;
  updated_at: string;
}

export interface LoyaltyPoints {
  id: number;
  customer_id: number;
  points_balance: number;
  tier: string;
  total_points_earned: number;
  created_at: string;
  updated_at: string;
}

export interface LoyaltyTransaction {
  id: number;
  customer_id: number;
  points_change: number;
  transaction_type: string;
  order_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface CustomerSavedAddress {
  id: number;
  customer_id: number;
  label: string;
  address: string;
  city: string | null;
  postcode: string | null;
  is_default: boolean;
  created_at: string;
}

export interface CustomerFavorite {
  id: number;
  customer_id: number;
  menu_item_id: number;
  created_at: string;
}

export interface CustomerPreference {
  id: number;
  customer_id: number;
  preference_key: string;
  preference_value: string | null;
}

export interface CustomerSegment {
  id: number;
  name: string;
  /** JSON-encoded segment criteria */
  criteria_json: string | null;
  auto_update: boolean;
  created_at: string;
}

/** Note: CustomerReview is not in the current schema but is listed as a planned type */
export interface CustomerReview {
  id: number;
  customer_id: number;
  order_id: number | null;
  rating: number;
  comment: string | null;
  created_at: string;
}
