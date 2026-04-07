/**
 * Sync Manager — Online/offline detection, P2P coordination, and bulk sync
 * (TypeScript port of client/src/utils/syncManager.js)
 *
 * Responsibilities:
 *  1. Detect server reachability (polls every 8s via checkConnection)
 *  2. When going OFFLINE  -> start leader election, enter offline-first mode
 *  3. When going ONLINE   -> bulk-sync pending + collected peer orders to server
 *  4. As LEADER (offline) -> collect orders from peer terminals via peerNetwork
 *  5. As FOLLOWER         -> forward offline orders to the leader via peerNetwork
 */

import type {
  SyncConfig,
  SyncState,
  SyncStatus,
  SyncEventType,
  SyncEvent,
  SyncStore,
  PendingOrder,
} from './types';
import type { SyncTransport } from './syncProtocol';
import type { LeaderElection } from './leaderElection';
import type { PeerNetwork } from './peerNetwork';

const DEFAULT_POLLING_INTERVAL = 8_000;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type EventHandler = (event: SyncEvent) => void;

// ---------------------------------------------------------------------------
// Class
// ---------------------------------------------------------------------------

export class SyncManager {
  private _isOnline = false;
  private _isSyncing = false;
  private _lastSyncAt: string | null = null;
  private _lastSyncVersion = 0;
  private _error: string | null = null;
  private _checkTimer: ReturnType<typeof setInterval> | null = null;
  private _peerUnsubs: Array<() => void> = [];
  private _listeners: EventHandler[] = [];

  private readonly config: SyncConfig;
  private readonly store: SyncStore;
  private readonly transport: SyncTransport;
  private readonly leaderElection: LeaderElection;
  private readonly peerNetwork: PeerNetwork;
  private readonly pollingInterval: number;

  constructor(
    config: SyncConfig,
    transport: SyncTransport,
    leaderElection: LeaderElection,
    peerNetwork: PeerNetwork,
  ) {
    this.config = config;
    this.store = config.store;
    this.transport = transport;
    this.leaderElection = leaderElection;
    this.peerNetwork = peerNetwork;
    this.pollingInterval = config.pollingInterval ?? DEFAULT_POLLING_INTERVAL;

    // Leader changes
    this.leaderElection.onChange((state) => this._handleLeaderChange(state));

    // Peer message handlers
    this._setupPeerHandlers();
  }

  // -- Connection polling ---------------------------------------------------

  start(): void {
    if (this._checkTimer) return;
    this._checkTimer = setInterval(
      () => this.checkConnection(),
      this.pollingInterval,
    );
    // Run an initial check immediately
    this.checkConnection();
  }

  stop(): void {
    if (this._checkTimer) {
      clearInterval(this._checkTimer);
      this._checkTimer = null;
    }
    // Unsubscribe peer handlers
    for (const unsub of this._peerUnsubs) {
      unsub();
    }
    this._peerUnsubs = [];
  }

  async checkConnection(): Promise<boolean> {
    try {
      const ok = await this.transport.check();
      if (!ok) throw new Error('check returned false');

      if (!this._isOnline) {
        this._isOnline = true;
        this._emit({ type: 'online' });
        this._handleOnline();
      }
      return true;
    } catch {
      if (this._isOnline) {
        this._isOnline = false;
        this._emit({ type: 'offline' });
        this._handleOffline();
      }
      return false;
    }
  }

  // -- Online / offline transitions -----------------------------------------

  private _handleOnline(): void {
    this._isOnline = true;
    this._emit({ type: 'status-changed', data: this.getState() });
    this.bulkSync();
  }

  private _handleOffline(): void {
    this._isOnline = false;
    this._emit({ type: 'status-changed', data: this.getState() });

    // Kick off leader election so the mesh can coordinate
    this.leaderElection.startElection();
  }

  // -- Leader changes -------------------------------------------------------

  private _handleLeaderChange({
    isLeader,
  }: {
    isLeader: boolean;
  }): void {
    if (isLeader && !this._isOnline) {
      // Just became leader while offline -> ask peers for their queues
      this.peerNetwork.broadcast('sync:request', {
        from: this.config.getTerminalCode(),
        ts: Date.now(),
      });
    }
  }

  // -- P2P message handlers -------------------------------------------------

  private _setupPeerHandlers(): void {
    // Follower received a sync:request from leader -> send back pending orders
    this._peerUnsubs.push(
      this.peerNetwork.on('sync:request', async (_data: any, _fromCode: string) => {
        if (this.leaderElection.isLeader()) return;
        const pending = await this.store.getPendingOrders();
        if (pending.length > 0) {
          this.peerNetwork.broadcast('sync:response', {
            orders: pending,
            terminalCode: this.config.getTerminalCode(),
          });
        }
      }),
    );

    // Leader receives peer orders -> store them
    this._peerUnsubs.push(
      this.peerNetwork.on(
        'sync:response',
        async ({ orders, terminalCode }: { orders: PendingOrder[]; terminalCode: string }) => {
          if (!this.leaderElection.isLeader()) return;
          for (const order of orders) {
            try {
              await this.store.addPeerOrder({
                ...order,
                sourceTerminal: terminalCode,
              });
            } catch {
              // ignore duplicates
            }
          }
          console.log(
            `[SyncManager] Collected ${orders.length} orders from ${terminalCode}`,
          );
        },
      ),
    );

    // Real-time order broadcast from any peer (useful for KDS / live view)
    this._peerUnsubs.push(
      this.peerNetwork.on('order:created', (order: any) => {
        this._emit({ type: 'order-synced', data: { kind: 'peer:created', order } });
      }),
    );

    this._peerUnsubs.push(
      this.peerNetwork.on('order:updated', (order: any) => {
        this._emit({ type: 'order-synced', data: { kind: 'peer:updated', order } });
      }),
    );
  }

  // -- Sync: pull changes from server --------------------------------------

  async pullChanges(): Promise<void> {
    if (!this._isOnline) return;

    try {
      const sinceVersion = await this.store.getLastSyncVersion();
      const response = await this.transport.pull(sinceVersion);

      for (const change of response.changes) {
        if (change.upserts.length > 0) {
          await this.store.upsert(change.table, change.upserts);
        }
        if (change.deletes.length > 0) {
          await this.store.delete(change.table, change.deletes);
        }
      }

      await this.store.setLastSyncVersion(response.version);
      this._lastSyncVersion = response.version;
    } catch (err: any) {
      console.warn('[SyncManager] Pull failed:', err.message);
      throw err;
    }
  }

  // -- Sync: push local changes to server -----------------------------------

  async pushChanges(): Promise<void> {
    if (!this._isOnline) return;

    try {
      const changes = await this.store.getLocalChanges();
      const pending = await this.store.getPendingOrders();

      if (changes.length === 0 && pending.length === 0) return;

      const response = await this.transport.push(changes, pending);

      if (response.conflicts?.length) {
        this._emit({
          type: 'conflict-detected',
          data: response.conflicts,
        });
      }

      // Clear synced changes
      await this.store.clearLocalChanges();
      this._lastSyncVersion = response.version;
      await this.store.setLastSyncVersion(response.version);
    } catch (err: any) {
      console.warn('[SyncManager] Push failed:', err.message);
      throw err;
    }
  }

  // -- Sync: pending orders (this terminal) ---------------------------------

  async syncPendingOrders(): Promise<void> {
    if (this._isSyncing || !this._isOnline) return;
    this._isSyncing = true;
    this._emit({ type: 'sync-start' });

    try {
      const pending = await this.store.getPendingOrders();
      if (pending.length === 0) return;

      const response = await this.transport.syncOrders(pending);
      for (const result of response.results) {
        if (result.offline_id) {
          await this.store.removePendingOrder(result.offline_id);
          this._emit({
            type: 'order-synced',
            data: { offlineId: result.offline_id, serverOrderId: result.server_order_id },
          });
        }
      }
      this._lastSyncAt = new Date().toISOString();
      this._emit({ type: 'sync-complete' });
    } catch (err: any) {
      this._error = err.message;
      this._emit({ type: 'sync-error', data: { message: err.message } });
      console.warn('[SyncManager] Pending sync failed:', err.message);
    } finally {
      this._isSyncing = false;
      this._emit({ type: 'status-changed', data: this.getState() });
    }
  }

  // -- Bulk sync (leader + self) --------------------------------------------

  /**
   * Called when server comes back online.
   * Syncs own pending orders, then (if leader) syncs all collected peer orders.
   */
  async bulkSync(): Promise<void> {
    if (this._isSyncing || !this._isOnline) return;
    this._isSyncing = true;
    this._emit({ type: 'sync-start' });

    try {
      // 1. Pull latest from server
      await this.pullChanges().catch((err: any) => {
        console.warn('[SyncManager] Pull during bulkSync failed:', err.message);
      });

      // 2. Own pending orders
      const own = await this.store.getPendingOrders();

      // 3. Peer orders (only leader has these)
      const peer = this.leaderElection.isLeader()
        ? await this.store.getPeerOrders()
        : [];

      const all = [...own, ...peer];
      if (all.length === 0) {
        this._lastSyncAt = new Date().toISOString();
        this._emit({ type: 'sync-complete' });
        return;
      }

      const response = await this.transport.syncOrders(all);

      for (const result of response.results) {
        if (!result.offline_id) continue;
        try {
          await this.store.removePendingOrder(result.offline_id);
        } catch {
          // may not exist in pending_orders
        }
      }

      // Clear peer orders after successful sync
      if (peer.length > 0) {
        await this.store.clearPeerOrders();
      }

      // 4. Push any local changes
      await this.pushChanges().catch((err: any) => {
        console.warn('[SyncManager] Push during bulkSync failed:', err.message);
      });

      this._lastSyncAt = new Date().toISOString();
      console.log(
        `[SyncManager] Bulk sync: ${all.length} orders -> ${response.results.length} processed`,
      );
      this._emit({ type: 'sync-complete' });
    } catch (err: any) {
      this._error = err.message;
      this._emit({ type: 'sync-error', data: { message: err.message } });
      console.warn('[SyncManager] Bulk sync failed:', err.message);
    } finally {
      this._isSyncing = false;
      this._emit({ type: 'status-changed', data: this.getState() });
    }
  }

  // -- Helpers to enqueue an offline order ----------------------------------

  /**
   * Save an order to the local queue and broadcast it to peers.
   * Call this instead of the normal API when the server is unreachable.
   */
  async queueOfflineOrder(orderData: any): Promise<PendingOrder> {
    const offlineId = `${this.config.getTerminalCode()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const order: PendingOrder = {
      offlineId,
      orderData,
      terminalCode: this.config.getTerminalCode(),
      createdAt: new Date().toISOString(),
      status: 'pending',
    };

    await this.store.addPendingOrder(order);

    // Tick vector clock
    await this.store.tickVectorClock(this.config.getTerminalCode());

    // Broadcast to peers (KDS + leader collection)
    this.peerNetwork.broadcast('order:created', order);

    return order;
  }

  // -- Event emitter --------------------------------------------------------

  on(_event: SyncEventType, handler: EventHandler): () => void {
    this._listeners.push(handler);
    return () => {
      this._listeners = this._listeners.filter((l) => l !== handler);
    };
  }

  off(_event: SyncEventType, handler: EventHandler): void {
    this._listeners = this._listeners.filter((l) => l !== handler);
  }

  private _emit(event: SyncEvent): void {
    for (const fn of this._listeners) {
      try {
        fn(event);
      } catch {
        // listener threw — swallow
      }
    }
  }

  // -- State ----------------------------------------------------------------

  getState(): SyncState {
    const status: SyncStatus = this._isSyncing
      ? 'syncing'
      : !this._isOnline
        ? 'offline'
        : this._error
          ? 'error'
          : 'idle';

    return {
      status,
      isOnline: this._isOnline,
      lastSyncAt: this._lastSyncAt,
      lastSyncVersion: this._lastSyncVersion,
      pendingChanges: 0, // caller can check store.getPendingOrders().length
      error: this._error,
    };
  }

  isOnline(): boolean {
    return this._isOnline;
  }
}
