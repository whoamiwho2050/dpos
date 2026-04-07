// ---------------------------------------------------------------------------
// Sync Protocol API Types
// ---------------------------------------------------------------------------

/** A single change record transmitted during sync */
export interface SyncChange {
  table_name: string;
  row_id: number;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  version: number;
  data: Record<string, unknown>;
  previous_data?: Record<string, unknown> | null;
  device_id?: string;
  timestamp: string;
}

/** Client requests changes since its last known version per table */
export interface SyncPullRequest {
  device_id: string;
  /** Map of table_name -> last_synced_version */
  cursors: Record<string, number>;
  /** Maximum number of changes to return per table */
  batch_size?: number;
}

export interface SyncPullResponse {
  changes: SyncChange[];
  /** Updated cursors after applying these changes */
  cursors: Record<string, number>;
  /** Whether there are more changes to pull */
  has_more: boolean;
  server_time: string;
}

/** Client pushes local changes to the server */
export interface SyncPushRequest {
  device_id: string;
  changes: SyncChange[];
}

export interface SyncPushResponse {
  accepted: number;
  rejected: number;
  conflicts: ConflictResolution[];
  server_time: string;
}

export interface ConflictResolution {
  table_name: string;
  row_id: number;
  strategy: 'client_wins' | 'server_wins' | 'manual' | 'merged';
  /** The resolved data that was persisted */
  resolved_data: Record<string, unknown>;
  /** The client data that conflicted */
  client_data: Record<string, unknown>;
  /** The server data that conflicted */
  server_data: Record<string, unknown>;
}
