/**
 * Offline Store — IndexedDB wrapper (v2)
 *
 * Stores:
 *   menu_items, categories, modifiers, modifier_groups, stock  — cached for offline use
 *   pending_orders    — orders queued while this terminal was offline
 *   peer_orders       — orders received from other terminals while offline (leader collects these)
 *   meta              — key/value metadata (last_sync, vector_clock …)
 */

const DB_NAME    = 'tkawa_pos_offline';
const DB_VERSION = 2; // bumped from 1 to add peer_orders store

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      // ── v1 stores (create if missing) ──────────────────────────────────
      const v1Stores = ['menu_items', 'categories', 'modifiers', 'modifier_groups', 'stock'];
      for (const name of v1Stores) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }

      if (!db.objectStoreNames.contains('pending_orders')) {
        const ps = db.createObjectStore('pending_orders', { keyPath: 'offline_id' });
        ps.createIndex('by_created', 'created_at');
      }

      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }

      // ── v2 stores ───────────────────────────────────────────────────────
      if (!db.objectStoreNames.contains('peer_orders')) {
        // Orders forwarded from other terminals (received while leader)
        const po = db.createObjectStore('peer_orders', { keyPath: 'offline_id' });
        po.createIndex('by_terminal', 'terminal_code');
        po.createIndex('by_created',  'created_at');
      }
    };
  });
}

// ─── Low-level helpers ──────────────────────────────────────────────────────

function getAll(storeName) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx    = db.transaction(storeName, 'readonly');
        const req   = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror   = () => reject(req.error);
      })
  );
}

function putAll(storeName, items) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx    = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.clear();
        items.forEach((item) => store.put(item));
        tx.oncomplete = () => resolve();
        tx.onerror    = () => reject(tx.error);
      })
  );
}

function addItem(storeName, item) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx  = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).add(item);
        req.onsuccess = () => resolve(req.result);
        req.onerror   = () => reject(req.error);
      })
  );
}

function putItem(storeName, item) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx  = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(item);
        req.onsuccess = () => resolve(req.result);
        req.onerror   = () => reject(req.error);
      })
  );
}

function deleteItem(storeName, key) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx  = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = () => resolve();
        req.onerror   = () => reject(req.error);
      })
  );
}

function getMeta(key) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx  = db.transaction('meta', 'readonly');
        const req = tx.objectStore('meta').get(key);
        req.onsuccess = () => resolve(req.result?.value ?? null);
        req.onerror   = () => reject(req.error);
      })
  );
}

function setMeta(key, value) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror    = () => reject(tx.error);
      })
  );
}

// ─── Public API ─────────────────────────────────────────────────────────────

const offlineStore = {
  // ── Menu cache ─────────────────────────────────────────────────────────────
  getMenuItems:     () => getAll('menu_items'),
  saveMenuItems:    (items) => putAll('menu_items', items),

  getCategories:    () => getAll('categories'),
  saveCategories:   (items) => putAll('categories', items),

  getModifiers:     () => getAll('modifiers'),
  saveModifiers:    (items) => putAll('modifiers', items),

  getModifierGroups:  () => getAll('modifier_groups'),
  saveModifierGroups: (items) => putAll('modifier_groups', items),

  getStock:  () => getAll('stock'),
  saveStock: (items) => putAll('stock', items),

  cacheMenuData: async (data) => {
    await putAll('menu_items',      data.menu_items      || []);
    await putAll('categories',      data.categories      || []);
    await putAll('modifiers',       data.modifiers       || []);
    await putAll('modifier_groups', data.modifier_groups || []);
    await putAll('stock',           data.stock           || []);
    await setMeta('last_sync', data.last_updated || new Date().toISOString());
  },

  // ── Pending orders (this terminal's offline queue) ─────────────────────────
  getPendingOrders: () => getAll('pending_orders'),

  /**
   * Enqueue an order for syncing.
   * offline_id must already be set (use terminalManager.generateOfflineOrderId()).
   */
  addPendingOrder: (order) =>
    addItem('pending_orders', {
      ...order,
      created_at: order.created_at || new Date().toISOString(),
    }),

  updatePendingOrder: (order) => putItem('pending_orders', order),
  removePendingOrder: (offlineId) => deleteItem('pending_orders', offlineId),
  clearPendingOrders: () => putAll('pending_orders', []),

  // ── Peer orders (leader collects from other terminals while offline) ────────
  getPeerOrders:    () => getAll('peer_orders'),
  addPeerOrder:     (order) => putItem('peer_orders', order),
  removePeerOrder:  (offlineId) => deleteItem('peer_orders', offlineId),
  clearPeerOrders:  () => putAll('peer_orders', []),

  // ── Metadata ───────────────────────────────────────────────────────────────
  getLastSync: () => getMeta('last_sync'),
  setLastSync: (ts) => setMeta('last_sync', ts),

  // ── Vector clock (for conflict detection) ─────────────────────────────────
  getVectorClock: () => getMeta('vector_clock').then((v) => v || {}),

  async tickVectorClock(terminalCode) {
    const clock = await offlineStore.getVectorClock();
    clock[terminalCode] = (clock[terminalCode] || 0) + 1;
    await setMeta('vector_clock', clock);
    return clock;
  },

  mergeVectorClock: async (remoteClock) => {
    const local = await offlineStore.getVectorClock();
    const merged = { ...local };
    for (const [k, v] of Object.entries(remoteClock || {})) {
      merged[k] = Math.max(merged[k] || 0, v);
    }
    await setMeta('vector_clock', merged);
    return merged;
  },
};

export default offlineStore;
