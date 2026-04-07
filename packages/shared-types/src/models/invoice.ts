// ---------------------------------------------------------------------------
// Invoice Models (OCR / Supplier invoice storage)
// Source: schema.js — invoices, purchase_orders, purchase_order_items,
//         purchase_order_status_log, purchase_order_amendments
// ---------------------------------------------------------------------------

export interface Invoice {
  id: number;
  tenant_id: number | null;
  filename: string;
  original_name: string | null;
  file_path: string | null;
  ocr_text: string | null;
  ocr_confidence: number | null;
  processed_at: string;
  status: string;
  supplier_id: number | null;
  total_amount: number | null;
  invoice_date: string | null;
  is_duplicate: boolean;
  duplicate_of: number | null;
  validation_status: string;
  validation_errors: string | null;
}

export interface PurchaseOrder {
  id: number;
  tenant_id: number;
  supplier_id: number;
  po_number: string | null;
  status: string;
  auto_generated: boolean;
  created_by: number | null;
  total_amount: number;
  actual_total_amount: number | null;
  notes: string | null;
  expected_delivery: string | null;
  delivery_date: string | null;
  sent_at: string | null;
  sent_method: string | null;
  received_at: string | null;
  reconciled_at: string | null;
  amended_from_po_id: number | null;
  amendment_count: number;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrderItem {
  id: number;
  po_id: number;
  stock_id: number | null;
  kitchen_item_id: number | null;
  quantity_ordered: number;
  unit_price: number;
  actual_unit_price: number | null;
  quantity_received: number;
  quantity_short: number;
  substitution_notes: string | null;
  variance_amount: number | null;
  notes: string | null;
}

export interface PurchaseOrderStatusLog {
  id: number;
  po_id: number;
  old_status: string | null;
  new_status: string;
  changed_by: number | null;
  notes: string | null;
  created_at: string;
}

export interface PurchaseOrderAmendment {
  id: number;
  po_id: number;
  amendment_number: number;
  /** JSON-encoded diff of what changed */
  changes_json: string | null;
  reason: string | null;
  created_by: number | null;
  created_at: string;
}
