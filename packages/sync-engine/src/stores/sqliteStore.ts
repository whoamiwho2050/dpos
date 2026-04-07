/**
 * SQLite Store — Mobile implementation of SyncStore
 *
 * Implements the SyncStore interface using any SQLite-compatible database
 * instance. Designed for expo-sqlite but accepts the db as a constructor
 * parameter to avoid a direct dependency on the expo ecosystem.
 *
 * Internal tables created on init:
 *   - sync_pending_orders  — orders queued while this terminal was offline
 *   - sync_peer_orders     — orders received from other terminals (leader)
 *   - sync_metadata        — key/value metadata
 *   - sync_local_changes   — tracked mutations awaiting push
 *
 * Synced table data is stored in the main app tables (the db is shared).
 */

import type { SyncStore, PendingOrder, LocalChange } from '../types';

// ---------------------------------------------------------------------------
// Minimal SQLite interface (compatible with expo-sqlite and better-sqlite3)
// ---------------------------------------------------------------------------

export interface SQLiteDatabase {
  execAsync?(sql: string): Promise<void>;
  runAsync?(sql: string, params?: any[]): Promise<any>;
  getAllAsync?<T = any>(sql: string, params?: any[]): Promise<T[]>;
  getFirstAsync?<T = any>(sql: string, params?: any[]): Promise<T | null>;
  // Synchronous variants (better-sqlite3 style)
  exec?(sql: string): void;
  prepare?(sql: string): {
    run(...params: any[]): any;
    all(...params: any[]): any[];
    get(...params: any[]): any;
  };
}

// ---------------------------------------------------------------------------
// SQLiteStore class
// ---------------------------------------------------------------------------

export class SQLiteStore implements SyncStore {
  private initialized = false;

  constructor(private readonly db: SQLiteDatabase) {}

  // -- Initialization -------------------------------------------------------

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;

    const ddl = `
      CREATE TABLE IF NOT EXISTS sync_pending_orders (
        offline_id TEXT PRIMARY KEY,
        order_data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        terminal_code TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        server_order_id INTEGER,
        error TEXT,
        source_terminal TEXT
      );

      CREATE TABLE IF NOT EXISTS sync_peer_orders (
        offline_id TEXT PRIMARY KEY,
        order_data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        terminal_code TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        server_order_id INTEGER,
        error TEXT,
        source_terminal TEXT
      );

      CREATE TABLE IF NOT EXISTS sync_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_local_changes (
        id TEXT PRIMARY KEY,
        tbl TEXT NOT NULL,
        operation TEXT NOT NULL,
        record_id INTEGER,
        data TEXT,
        timestamp TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
    `;

    await this.execSQL(ddl);
    this.initialized = true;
  }

  // -- SQL execution helpers (async/sync agnostic) --------------------------

  private async execSQL(sql: string): Promise<void> {
    if (this.db.execAsync) {
      await this.db.execAsync(sql);
    } else if (this.db.exec) {
      this.db.exec(sql);
    } else {
      throw new Error('SQLiteStore: db has no exec or execAsync method');
    }
  }

  private async runSQL(sql: string, params: any[] = []): Promise<void> {
    if (this.db.runAsync) {
      await this.db.runAsync(sql, params);
    } else if (this.db.prepare) {
      this.db.prepare(sql).run(...params);
    } else {
      throw new Error('SQLiteStore: db has no run or runAsync method');
    }
  }

  private async allSQL<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (this.db.getAllAsync) {
      return this.db.getAllAsync<T>(sql, params);
    } else if (this.db.prepare) {
      return this.db.prepare(sql).all(...params) as T[];
    }
    throw new Error('SQLiteStore: db has no getAll or getAllAsync method');
  }

  private async getSQL<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    if (this.db.getFirstAsync) {
      return this.db.getFirstAsync<T>(sql, params);
    } else if (this.db.prepare) {
      return (this.db.prepare(sql).get(...params) as T) ?? null;
    }
    throw new Error('SQLiteStore: db has no getFirst or getFirstAsync method');
  }

  // -- Table data -----------------------------------------------------------

  async getAll(table: string): Promise<any[]> {
    await this.ensureInitialized();
    return this.allSQL(`SELECT * FROM ${this.escapeTable(table)}`);
  }

  async upsert(table: string, records: any[]): Promise<void> {
    await this.ensureInitialized();
    if (records.length === 0) return;

    for (const record of records) {
      const keys = Object.keys(record);
      const placeholders = keys.map(() => '?').join(', ');
      const values = keys.map((k) => this.serializeValue(record[k]));

      const sql = `INSERT OR REPLACE INTO ${this.escapeTable(table)} (${keys.join(', ')}) VALUES (${placeholders})`;
      await this.runSQL(sql, values);
    }
  }

  async delete(table: string, ids: number[]): Promise<void> {
    await this.ensureInitialized();
    if (ids.length === 0) return;

    const placeholders = ids.map(() => '?').join(', ');
    await this.runSQL(
      `DELETE FROM ${this.escapeTable(table)} WHERE id IN (${placeholders})`,
      ids,
    );
  }

  async clear(table: string): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL(`DELETE FROM ${this.escapeTable(table)}`);
  }

  // -- Pending orders -------------------------------------------------------

  async getPendingOrders(): Promise<PendingOrder[]> {
    await this.ensureInitialized();
    const rows = await this.allSQL<any>(
      'SELECT * FROM sync_pending_orders ORDER BY created_at ASC',
    );
    return rows.map(this.rowToPendingOrder);
  }

  async addPendingOrder(order: PendingOrder): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL(
      `INSERT OR REPLACE INTO sync_pending_orders
       (offline_id, order_data, created_at, terminal_code, status, server_order_id, error, source_terminal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.offlineId,
        JSON.stringify(order.orderData),
        order.createdAt || new Date().toISOString(),
        order.terminalCode,
        order.status,
        order.serverOrderId ?? null,
        order.error ?? null,
        order.sourceTerminal ?? null,
      ],
    );
  }

  async removePendingOrder(offlineId: string): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL('DELETE FROM sync_pending_orders WHERE offline_id = ?', [
      offlineId,
    ]);
  }

  async clearPendingOrders(): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL('DELETE FROM sync_pending_orders');
  }

  // -- Peer orders ----------------------------------------------------------

  async getPeerOrders(): Promise<PendingOrder[]> {
    await this.ensureInitialized();
    const rows = await this.allSQL<any>(
      'SELECT * FROM sync_peer_orders ORDER BY created_at ASC',
    );
    return rows.map(this.rowToPendingOrder);
  }

  async addPeerOrder(order: PendingOrder): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL(
      `INSERT OR REPLACE INTO sync_peer_orders
       (offline_id, order_data, created_at, terminal_code, status, server_order_id, error, source_terminal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.offlineId,
        JSON.stringify(order.orderData),
        order.createdAt || new Date().toISOString(),
        order.terminalCode,
        order.status,
        order.serverOrderId ?? null,
        order.error ?? null,
        order.sourceTerminal ?? null,
      ],
    );
  }

  async clearPeerOrders(): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL('DELETE FROM sync_peer_orders');
  }

  // -- Sync metadata --------------------------------------------------------

  async getLastSyncVersion(): Promise<number> {
    await this.ensureInitialized();
    const row = await this.getSQL<{ value: string }>(
      "SELECT value FROM sync_metadata WHERE key = 'last_sync_version'",
    );
    return row ? parseInt(row.value, 10) || 0 : 0;
  }

  async setLastSyncVersion(version: number): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL(
      "INSERT OR REPLACE INTO sync_metadata (key, value) VALUES ('last_sync_version', ?)",
      [String(version)],
    );
  }

  async getVectorClock(): Promise<Record<string, number>> {
    await this.ensureInitialized();
    const row = await this.getSQL<{ value: string }>(
      "SELECT value FROM sync_metadata WHERE key = 'vector_clock'",
    );
    if (!row) return {};
    try {
      return JSON.parse(row.value) as Record<string, number>;
    } catch {
      return {};
    }
  }

  async tickVectorClock(terminalCode: string): Promise<Record<string, number>> {
    const clock = await this.getVectorClock();
    clock[terminalCode] = (clock[terminalCode] ?? 0) + 1;
    await this.runSQL(
      "INSERT OR REPLACE INTO sync_metadata (key, value) VALUES ('vector_clock', ?)",
      [JSON.stringify(clock)],
    );
    return clock;
  }

  // -- Local changes --------------------------------------------------------

  async getLocalChanges(): Promise<LocalChange[]> {
    await this.ensureInitialized();
    const rows = await this.allSQL<any>(
      'SELECT * FROM sync_local_changes ORDER BY timestamp ASC',
    );
    return rows.map(this.rowToLocalChange);
  }

  async addLocalChange(change: LocalChange): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL(
      `INSERT OR REPLACE INTO sync_local_changes
       (id, tbl, operation, record_id, data, timestamp, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        change.id,
        change.table,
        change.operation,
        change.recordId ?? null,
        JSON.stringify(change.data),
        change.timestamp,
        change.deviceId,
      ],
    );
  }

  async clearLocalChanges(): Promise<void> {
    await this.ensureInitialized();
    await this.runSQL('DELETE FROM sync_local_changes');
  }

  // -- Row mappers ----------------------------------------------------------

  private rowToPendingOrder(row: any): PendingOrder {
    return {
      offlineId: row.offline_id,
      orderData: typeof row.order_data === 'string' ? JSON.parse(row.order_data) : row.order_data,
      createdAt: row.created_at,
      terminalCode: row.terminal_code,
      status: row.status,
      serverOrderId: row.server_order_id ?? undefined,
      error: row.error ?? undefined,
      sourceTerminal: row.source_terminal ?? undefined,
    };
  }

  private rowToLocalChange(row: any): LocalChange {
    return {
      id: row.id,
      table: row.tbl,
      operation: row.operation,
      recordId: row.record_id ?? undefined,
      data: typeof row.data === 'string' ? JSON.parse(row.data) : row.data,
      timestamp: row.timestamp,
      deviceId: row.device_id,
    };
  }

  // -- Utils ----------------------------------------------------------------

  private escapeTable(name: string): string {
    // Basic SQL injection prevention for table names
    return `"${name.replace(/"/g, '""')}"`;
  }

  private serializeValue(value: any): any {
    if (value === undefined) return null;
    if (typeof value === 'object' && value !== null) return JSON.stringify(value);
    return value;
  }
}
