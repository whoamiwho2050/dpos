// ---------------------------------------------------------------------------
// Terminal Models
// Source: schema.js — terminals, terminal_sessions, terminal_activity,
//         offline_sync_queue (planned)
// ---------------------------------------------------------------------------

export interface Terminal {
  id: number;
  tenant_id: number;
  terminal_code: string;
  terminal_name: string;
  device_id: string | null;
  device_type: string;
  location: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TerminalSession {
  id: number;
  terminal_id: number;
  user_id: number;
  shift_id: number | null;
  logged_in_at: string;
  logged_out_at: string | null;
  ip_address: string | null;
  user_agent: string | null;
}

export interface TerminalActivity {
  id: number;
  terminal_id: number;
  user_id: number | null;
  action: string;
  resource_type: string | null;
  resource_id: number | null;
  /** JSON-encoded activity details */
  details_json: string | null;
  created_at: string;
}

/** Queued operations for offline-capable terminals */
export interface OfflineSyncQueue {
  id: number;
  terminal_id: number;
  tenant_id: number;
  operation_type: string;
  resource_type: string;
  resource_id: number | null;
  payload_json: string;
  status: string;
  retry_count: number;
  created_at: string;
  synced_at: string | null;
  error_message: string | null;
}
