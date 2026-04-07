// ---------------------------------------------------------------------------
// Stock API Types
// ---------------------------------------------------------------------------

import type { Stock, StockTransaction } from '../models/stock';

export interface CreateStockRequest {
  name: string;
  unit?: string;
  quantity?: number;
  min_threshold?: number;
  cost_per_unit?: number;
  supplier?: string;
  supplier_id?: number;
  category?: string;
  track_expiry?: boolean;
  expiry_date?: string;
  expiry_alert_days?: number;
}

export interface UpdateStockRequest extends Partial<CreateStockRequest> {
  id: number;
}

export interface RestockRequest {
  stock_id: number;
  quantity: number;
  cost_per_unit?: number;
  batch_number?: string;
  expiry_date?: string;
  notes?: string;
}

export interface StockAdjustmentRequest {
  stock_id: number;
  quantity_change: number;
  reason_code: string;
  notes?: string;
}

export interface StockTransactionResponse extends StockTransaction {
  stock_name?: string;
  user_name?: string;
}

export interface StockAlertResponse {
  stock_id: number;
  name: string;
  quantity: number;
  min_threshold: number;
  alert_type: 'low_stock' | 'out_of_stock' | 'expiring_soon' | 'expired';
}

export interface StockResponse extends Stock {
  batches?: Array<{ id: number; batch_number: string | null; quantity: number; expiry_date: string | null }>;
}
