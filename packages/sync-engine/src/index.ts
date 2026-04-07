/**
 * @tkawa/sync-engine — Cross-platform offline sync engine
 *
 * Platform-agnostic sync logic for the tkawa POS system.
 * Storage backends are swapped via dependency injection:
 *   - Web:    IndexedDBStore
 *   - Mobile: SQLiteStore (accepts any expo-sqlite compatible db)
 */

// Core types
export type {
  SyncStore,
  PendingOrder,
  LocalChange,
  SyncStatus,
  SyncState,
  SyncEventType,
  SyncEvent,
  PeerMessage,
  SyncConfig,
} from './types';

// Sync manager
export { SyncManager } from './syncManager';

// Leader election (Bully algorithm)
export { LeaderElection } from './leaderElection';
export type { LeaderState } from './leaderElection';

// Peer-to-peer network (WebRTC + BroadcastChannel)
export { PeerNetwork } from './peerNetwork';
export type { PeerNetworkConfig } from './peerNetwork';

// Conflict resolution
export { resolveConflict } from './conflictResolver';
export type { ConflictInput, ConflictResult } from './conflictResolver';

// Change tracking
export { ChangeTracker } from './changeTracker';

// HTTP transport
export { createHttpTransport } from './syncProtocol';
export type {
  SyncTransport,
  HttpTransportConfig,
  SyncPullResponse,
  SyncPushResponse,
  SyncTableChange,
  SyncConflict,
  SyncOrderResult,
  SyncOrdersResponse,
} from './syncProtocol';

// Storage backends
export { IndexedDBStore } from './stores/indexedDBStore';
export { SQLiteStore } from './stores/sqliteStore';
export type { SQLiteDatabase } from './stores/sqliteStore';
