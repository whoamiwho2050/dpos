/**
 * IndexedDB Store — Web implementation of SyncStore
 * (TypeScript port of client/src/utils/offlineStore.js)
 *
 * Object stores:
 *   - One per synced table (menu_items, categories, modifiers, etc.)
 *   - pending_orders    — orders queued while this terminal was offline
 *   - peer_orders       — orders received from other terminals (leader collects)
 *   - sync_metadata     — key/value metadata (last_sync_version, vector_clock)
 *   - local_changes     — tracked mutations awaiting push
 */

import type { SyncStore, PendingOrder, LocalChange } from '../types';
import { SYNC_TABLES } from '@tkawa/database';

const DB_NAME = 'tkawa_pos_sync';
const DB_VERSION = 1;

// Internal stores beyond the synced tables
const INTERNAL_STORES = [
  'pending_orders',
  'peer_orders',
  'sync_metadata',
  'local_changes',
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);

    req.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // Create one object store per synced table
      for (const table of SYNC_TABLES) {
        if (!db.objectStoreNames.contains(table.tableName)) {
          db.createObjectStore(table.tableName, { keyPath: 'id' });
        }
      }

      // Pending orders
      if (!db.objectStoreNames.contains('pending_orders')) {
        const store = db.createObjectStore('pending_orders', {
          keyPath: 'offlineId',
        });
        store.createIndex('by_created', 'createdAt');
      }

      // Peer orders (collected by leader)
      if (!db.objectStoreNames.contains('peer_orders')) {
        const store = db.createObjectStore('peer_orders', {
          keyPath: 'offlineId',
        });
        store.createIndex('by_terminal', 'terminalCode');
        store.createIndex('by_created', 'createdAt');
      }

      // Sync metadata (key-value)
      if (!db.objectStoreNames.contains('sync_metadata')) {
        db.createObjectStore('sync_metadata', { keyPath: 'key' });
      }

      // Local changes
      if (!db.objectStoreNames.contains('local_changes')) {
        const store = db.createObjectStore('local_changes', { keyPath: 'id' });
        store.createIndex('by_table', 'table');
        store.createIndex('by_timestamp', 'timestamp');
      }
    };
  });
}

function idbGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, storeName: string, item: any): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbDelete(db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbClear(db: IDBDatabase, storeName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbGetMeta<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sync_metadata', 'readonly');
    const req = tx.objectStore('sync_metadata').get(key);
    req.onsuccess = () => resolve((req.result?.value as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

function idbSetMeta(db: IDBDatabase, key: string, value: any): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sync_metadata', 'readwrite');
    tx.objectStore('sync_metadata').put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------------------------------------------------------------------------
// IndexedDBStore class
// ---------------------------------------------------------------------------

export class IndexedDBStore implements SyncStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDB(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openDB();
    }
    return this.dbPromise;
  }

  // -- Table data -----------------------------------------------------------

  async getAll(table: string): Promise<any[]> {
    const db = await this.getDB();
    return idbGetAll(db, table);
  }

  async upsert(table: string, records: any[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction(table, 'readwrite');
    const store = tx.objectStore(table);
    for (const record of records) {
      store.put(record);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async delete(table: string, ids: number[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction(table, 'readwrite');
    const store = tx.objectStore(table);
    for (const id of ids) {
      store.delete(id);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async clear(table: string): Promise<void> {
    const db = await this.getDB();
    return idbClear(db, table);
  }

  // -- Pending orders -------------------------------------------------------

  async getPendingOrders(): Promise<PendingOrder[]> {
    const db = await this.getDB();
    return idbGetAll<PendingOrder>(db, 'pending_orders');
  }

  async addPendingOrder(order: PendingOrder): Promise<void> {
    const db = await this.getDB();
    return idbPut(db, 'pending_orders', {
      ...order,
      createdAt: order.createdAt || new Date().toISOString(),
    });
  }

  async removePendingOrder(offlineId: string): Promise<void> {
    const db = await this.getDB();
    return idbDelete(db, 'pending_orders', offlineId);
  }

  async clearPendingOrders(): Promise<void> {
    const db = await this.getDB();
    return idbClear(db, 'pending_orders');
  }

  // -- Peer orders ----------------------------------------------------------

  async getPeerOrders(): Promise<PendingOrder[]> {
    const db = await this.getDB();
    return idbGetAll<PendingOrder>(db, 'peer_orders');
  }

  async addPeerOrder(order: PendingOrder): Promise<void> {
    const db = await this.getDB();
    return idbPut(db, 'peer_orders', order);
  }

  async clearPeerOrders(): Promise<void> {
    const db = await this.getDB();
    return idbClear(db, 'peer_orders');
  }

  // -- Sync metadata --------------------------------------------------------

  async getLastSyncVersion(): Promise<number> {
    const db = await this.getDB();
    const version = await idbGetMeta<number>(db, 'last_sync_version');
    return version ?? 0;
  }

  async setLastSyncVersion(version: number): Promise<void> {
    const db = await this.getDB();
    return idbSetMeta(db, 'last_sync_version', version);
  }

  async getVectorClock(): Promise<Record<string, number>> {
    const db = await this.getDB();
    const clock = await idbGetMeta<Record<string, number>>(db, 'vector_clock');
    return clock ?? {};
  }

  async tickVectorClock(terminalCode: string): Promise<Record<string, number>> {
    const clock = await this.getVectorClock();
    clock[terminalCode] = (clock[terminalCode] ?? 0) + 1;
    const db = await this.getDB();
    await idbSetMeta(db, 'vector_clock', clock);
    return clock;
  }

  // -- Local changes --------------------------------------------------------

  async getLocalChanges(): Promise<LocalChange[]> {
    const db = await this.getDB();
    return idbGetAll<LocalChange>(db, 'local_changes');
  }

  async addLocalChange(change: LocalChange): Promise<void> {
    const db = await this.getDB();
    return idbPut(db, 'local_changes', change);
  }

  async clearLocalChanges(): Promise<void> {
    const db = await this.getDB();
    return idbClear(db, 'local_changes');
  }
}
