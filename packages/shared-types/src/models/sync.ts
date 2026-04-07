// ---------------------------------------------------------------------------
// Sync Protocol Models (NEW — designed for offline-first sync engine)
// These tables will be created by the sync-engine package migration.
// ---------------------------------------------------------------------------

/** Tracks each device's sync watermark per table */
export interface DeviceSyncState {
  id: number;
  device_id: string;
  tenant_id: number;
  table_name: string;
  /** Last successfully synced version number */
  last_synced_version: number;
  last_synced_at: string;
  created_at: string;
  updated_at: string;
}

/** Append-only change log for delta sync */
export interface SyncChangeLog {
  id: number;
  tenant_id: number;
  table_name: string;
  row_id: number;
  /** 'INSERT', 'UPDATE', or 'DELETE' */
  operation: string;
  /** Version counter scoped to (tenant_id, table_name) */
  version: number;
  /** JSON-encoded changed column values */
  changed_data: string;
  /** JSON-encoded previous column values (for conflict resolution) */
  previous_data: string | null;
  device_id: string | null;
  user_id: number | null;
  created_at: string;
}

/** Records detected conflicts during push operations */
export interface SyncConflict {
  id: number;
  tenant_id: number;
  table_name: string;
  row_id: number;
  /** 'client_wins', 'server_wins', 'manual', 'merged' */
  resolution_strategy: string;
  client_data: string;
  server_data: string;
  resolved_data: string | null;
  resolved_by: number | null;
  resolved_at: string | null;
  created_at: string;
}

/** Monotonic version counter per (tenant, table) for ordering changes */
export interface SyncVersionCounter {
  id: number;
  tenant_id: number;
  table_name: string;
  current_version: number;
  updated_at: string;
}
