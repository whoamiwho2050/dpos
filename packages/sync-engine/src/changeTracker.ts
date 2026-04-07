/**
 * Change Tracker — Records local mutations for sync.
 *
 * Every INSERT, UPDATE, or DELETE on a synced table is captured as a
 * LocalChange record. These are batched and sent to the server during
 * the next push cycle.
 */

import type { SyncStore, LocalChange } from './types';

export class ChangeTracker {
  constructor(
    private readonly store: SyncStore,
    private readonly deviceId: string,
  ) {}

  async trackInsert(table: string, record: any): Promise<void> {
    const change: LocalChange = {
      id: this._generateId(),
      table,
      operation: 'INSERT',
      recordId: record.id ?? undefined,
      data: record,
      timestamp: new Date().toISOString(),
      deviceId: this.deviceId,
    };
    await this.store.addLocalChange(change);
  }

  async trackUpdate(table: string, recordId: number, fields: any): Promise<void> {
    const change: LocalChange = {
      id: this._generateId(),
      table,
      operation: 'UPDATE',
      recordId,
      data: fields,
      timestamp: new Date().toISOString(),
      deviceId: this.deviceId,
    };
    await this.store.addLocalChange(change);
  }

  async trackDelete(table: string, recordId: number): Promise<void> {
    const change: LocalChange = {
      id: this._generateId(),
      table,
      operation: 'DELETE',
      recordId,
      data: null,
      timestamp: new Date().toISOString(),
      deviceId: this.deviceId,
    };
    await this.store.addLocalChange(change);
  }

  async getUnsynced(): Promise<LocalChange[]> {
    return this.store.getLocalChanges();
  }

  async markSynced(changeIds: string[]): Promise<void> {
    // Current SyncStore interface only supports clearing all changes.
    // If selective clearing is needed, the store implementation should
    // be extended. For now, if all tracked changes are synced we clear.
    if (changeIds.length === 0) return;

    const all = await this.store.getLocalChanges();
    const remaining = all.filter((c) => !changeIds.includes(c.id));

    if (remaining.length === 0) {
      await this.store.clearLocalChanges();
    } else {
      // Re-add remaining changes after clearing
      await this.store.clearLocalChanges();
      for (const change of remaining) {
        await this.store.addLocalChange(change);
      }
    }
  }

  private _generateId(): string {
    return `${this.deviceId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}
