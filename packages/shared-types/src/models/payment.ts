// ---------------------------------------------------------------------------
// Payment Models
// Source: schema.js — payments, refunds, refund_items, gift_cards,
//         gift_card_transactions, discounts
// ---------------------------------------------------------------------------

export interface Payment {
  id: number;
  order_id: number;
  payment_method: string;
  amount: number;
  status: string;
  transaction_id: string | null;
  change_amount: number;
  created_at: string;
}

export interface Refund {
  id: number;
  order_id: number;
  refund_type: string;
  amount: number;
  reason: string;
  payment_method: string | null;
  processed_by: number;
  created_at: string;
}

export interface RefundItem {
  id: number;
  refund_id: number;
  order_item_id: number;
  quantity: number;
  amount: number;
}

export interface GiftCard {
  id: number;
  card_number: string;
  initial_amount: number;
  balance: number;
  issued_to: string | null;
  issued_at: string;
  expires_at: string | null;
  is_active: boolean;
}

export interface GiftCardTransaction {
  id: number;
  gift_card_id: number;
  transaction_type: string;
  amount: number;
  order_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface Discount {
  id: number;
  name: string;
  code: string | null;
  /** e.g. 'percentage', 'fixed' */
  type: string;
  value: number;
  /** 'order' or 'item' */
  applies_to: string;
  min_order_amount: number;
  max_discount_amount: number | null;
  is_active: boolean;
  start_date: string | null;
  end_date: string | null;
  created_by: number | null;
  created_at: string;
}
