/**
 * Core types for the cross-platform sync engine.
 *
 * The SyncStore interface abstracts storage — IndexedDB on web, expo-sqlite
 * on mobile — so sync logic is fully platform-agnostic.
 */

// ---------------------------------------------------------------------------
// Storage abstraction
// ---------------------------------------------------------------------------

export interface SyncStore {
  // Menu / reference data cache
  getAll(table: string): Promise<any[]>;
  upsert(table: string, records: any[]): Promise<void>;
  delete(table: string, ids: number[]): Promise<void>;
  clear(table: string): Promise<void>;

  // Pending orders queue (this device)
  getPendingOrders(): Promise<PendingOrder[]>;
  addPendingOrder(order: PendingOrder): Promise<void>;
  removePendingOrder(offlineId: string): Promise<void>;
  clearPendingOrders(): Promise<void>;

  // Peer orders queue (leader collects from followers)
  getPeerOrders(): Promise<PendingOrder[]>;
  addPeerOrder(order: PendingOrder): Promise<void>;
  clearPeerOrders(): Promise<void>;

  // Sync metadata
  getLastSyncVersion(): Promise<number>;
  setLastSyncVersion(version: number): Promise<void>;
  getVectorClock(): Promise<Record<string, number>>;
  tickVectorClock(terminalCode: string): Promise<Record<string, number>>;

  // Local change tracking
  getLocalChanges(): Promise<LocalChange[]>;
  addLocalChange(change: LocalChange): Promise<void>;
  clearLocalChanges(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Data models
// ---------------------------------------------------------------------------

export interface PendingOrder {
  offlineId: string;
  orderData: any;
  createdAt: string;
  terminalCode: string;
  status: 'pending' | 'syncing' | 'synced' | 'error';
  serverOrderId?: number;
  error?: string;
  /** Set when the leader collects a peer's order */
  sourceTerminal?: string;
}

export interface LocalChange {
  id: string;
  table: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  recordId?: number;
  data: any;
  timestamp: string;
  deviceId: string;
}

// ---------------------------------------------------------------------------
// Sync state
// ---------------------------------------------------------------------------

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

export interface SyncState {
  status: SyncStatus;
  isOnline: boolean;
  lastSyncAt: string | null;
  lastSyncVersion: number;
  pendingChanges: number;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export type SyncEventType =
  | 'status-changed'
  | 'online'
  | 'offline'
  | 'sync-start'
  | 'sync-complete'
  | 'sync-error'
  | 'conflict-detected'
  | 'order-synced';

export interface SyncEvent {
  type: SyncEventType;
  data?: any;
}

export interface PeerMessage {
  type: string;
  data: any;
  from: string;
  timestamp: number;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface SyncConfig {
  apiBaseUrl: string;
  getToken: () => string | null;
  getTenantId: () => string | null;
  getDeviceId: () => string;
  getTerminalCode: () => string;
  pollingInterval?: number; // default 8000ms
  store: SyncStore;
}
