/**
 * Sync Manager — Online/offline detection, P2P coordination, and bulk sync
 *
 * Responsibilities:
 *  1. Detect server reachability (polls every 8 s via checkConnection)
 *  2. When going OFFLINE  → start leader election, enter offline-first mode
 *  3. When going ONLINE   → bulk-sync pending + collected peer orders to server
 *  4. As LEADER (offline) → collect orders from peer terminals via peerNetwork
 *  5. As FOLLOWER         → forward offline orders to the leader via peerNetwork
 */

import { syncAPI } from '../api';
import offlineStore from './offlineStore';
import leaderElection from './leaderElection';
import peerNetwork from './peerNetwork';
import terminalManager from './terminalManager';

const CHECK_INTERVAL_MS = 8_000;

class SyncManager {
  constructor() {
    this.isOnline  = navigator.onLine;
    this.isSyncing = false;
    this.listeners = [];

    this._checkTimer    = null;
    this._peerUnsubs    = [];

    // Browser online/offline events (fast but unreliable — we also poll)
    window.addEventListener('online',  () => this._handleOnline());
    window.addEventListener('offline', () => this._handleOffline());

    // Leader changes
    leaderElection.onChange((state) => this._handleLeaderChange(state));

    // Peer messages
    this._setupPeerHandlers();
  }

  // ─── Connection polling ───────────────────────────────────────────────────

  startPolling() {
    if (this._checkTimer) return;
    this._checkTimer = setInterval(() => this.checkConnection(), CHECK_INTERVAL_MS);
  }

  stopPolling() {
    clearInterval(this._checkTimer);
    this._checkTimer = null;
  }

  async checkConnection() {
    try {
      await syncAPI.check();
      if (!this.isOnline) {
        this.isOnline = true;
        this._notify();
        this._handleOnline();
      }
      return true;
    } catch {
      if (this.isOnline) {
        this.isOnline = false;
        this._notify();
        this._handleOffline();
      }
      return false;
    }
  }

  // ─── Online / offline transitions ─────────────────────────────────────────

  _handleOnline() {
    this.isOnline = true;
    this._notify();
    this.bulkSync();
  }

  _handleOffline() {
    this.isOnline = false;
    this._notify();

    // Kick off leader election so the mesh can coordinate
    leaderElection.startElection();
  }

  // ─── Leader changes ────────────────────────────────────────────────────────

  _handleLeaderChange({ isLeader }) {
    if (isLeader && !this.isOnline) {
      // I just became leader while offline → ask peers for their queues
      peerNetwork.broadcast('sync:request', {
        from: terminalManager.terminalCode,
        ts:   Date.now(),
      });
    }
  }

  // ─── P2P message handlers ──────────────────────────────────────────────────

  _setupPeerHandlers() {
    // Follower received a sync:request from leader → send back pending orders
    this._peerUnsubs.push(
      peerNetwork.on('sync:request', async (_, fromCode) => {
        if (terminalManager.isLeader) return; // leader doesn't reply to itself
        const pending = await offlineStore.getPendingOrders();
        if (pending.length > 0) {
          peerNetwork.broadcast('sync:response', {
            orders:       pending,
            terminalCode: terminalManager.terminalCode,
          });
        }
      })
    );

    // Leader (or any terminal) receives peer orders → store them
    this._peerUnsubs.push(
      peerNetwork.on('sync:response', async ({ orders, terminalCode }) => {
        if (!terminalManager.isLeader) return; // only leader collects
        for (const order of orders) {
          await offlineStore.addPeerOrder({
            ...order,
            source_terminal: terminalCode,
          }).catch(() => {}); // ignore duplicates
        }
        console.log(`[SyncManager] Collected ${orders.length} orders from ${terminalCode}`);
      })
    );

    // Real-time order broadcast from any peer (useful for KDS / live view)
    this._peerUnsubs.push(
      peerNetwork.on('order:created', (order) => {
        this._notify({ type: 'peer:order:created', order });
      })
    );

    this._peerUnsubs.push(
      peerNetwork.on('order:updated', (order) => {
        this._notify({ type: 'peer:order:updated', order });
      })
    );
  }

  // ─── Sync: menu cache ──────────────────────────────────────────────────────

  async cacheMenuData() {
    try {
      const { data } = await syncAPI.getMenu();
      await offlineStore.cacheMenuData(data);
      return data;
    } catch (err) {
      console.warn('[SyncManager] Menu cache failed:', err.message);
      return null;
    }
  }

  // ─── Sync: pending orders (this terminal) ─────────────────────────────────

  async syncPendingOrders() {
    if (this.isSyncing || !this.isOnline) return;
    this.isSyncing = true;
    this._notify();

    try {
      const pending = await offlineStore.getPendingOrders();
      if (pending.length === 0) return;

      const { data } = await syncAPI.syncOrders(pending);
      for (const result of data.results || []) {
        if (result.offline_id) {
          await offlineStore.removePendingOrder(result.offline_id);
        }
      }
      await offlineStore.setLastSync(new Date().toISOString());
    } catch (err) {
      console.warn('[SyncManager] Pending sync failed:', err.message);
    } finally {
      this.isSyncing = false;
      this._notify();
    }
  }

  // ─── Bulk sync (leader + self) ─────────────────────────────────────────────

  /**
   * Called when server comes back online.
   * Syncs own pending orders, then (if leader) syncs all collected peer orders.
   */
  async bulkSync() {
    if (this.isSyncing || !this.isOnline) return;
    this.isSyncing = true;
    this._notify();

    try {
      // 1. Own pending orders
      const own = await offlineStore.getPendingOrders();

      // 2. Peer orders (only leader has these)
      const peer = terminalManager.isLeader
        ? await offlineStore.getPeerOrders()
        : [];

      const all = [...own, ...peer];
      if (all.length === 0) return;

      const { data } = await syncAPI.syncOrders(all);

      for (const result of data.results || []) {
        if (!result.offline_id) continue;
        await offlineStore.removePendingOrder(result.offline_id).catch(() => {});
        await offlineStore.removePeerOrder(result.offline_id).catch(() => {});
      }

      await offlineStore.setLastSync(new Date().toISOString());
      console.log(`[SyncManager] Bulk sync: ${all.length} orders → ${data.results?.length ?? 0} processed`);
    } catch (err) {
      console.warn('[SyncManager] Bulk sync failed:', err.message);
    } finally {
      this.isSyncing = false;
      this._notify();
    }
  }

  // ─── Helpers to enqueue an offline order ──────────────────────────────────

  /**
   * Save an order to the local queue and broadcast it to peers.
   * Call this instead of the normal API when the server is unreachable.
   */
  async queueOfflineOrder(orderData) {
    const offlineId = terminalManager.generateOfflineOrderId();
    const order = {
      ...orderData,
      offline_id:    offlineId,
      terminal_code: terminalManager.terminalCode,
      created_at:    new Date().toISOString(),
    };

    await offlineStore.addPendingOrder(order);

    // Tick vector clock
    await offlineStore.tickVectorClock(terminalManager.terminalCode);

    // Broadcast to peers (KDS + leader collection)
    peerNetwork.broadcast('order:created', order);

    return order;
  }

  // ─── Observers ────────────────────────────────────────────────────────────

  onChange(fn) {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((l) => l !== fn); };
  }

  _notify(extra = {}) {
    const state = { isOnline: this.isOnline, isSyncing: this.isSyncing, ...extra };
    this.listeners.forEach((fn) => {
      try { fn(state); } catch (_) {}
    });
  }
}

const syncManager = new SyncManager();
export default syncManager;
