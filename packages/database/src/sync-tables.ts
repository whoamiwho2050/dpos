/**
 * Defines which tables are synced to terminal devices and how.
 */

export interface SyncTableConfig {
  tableName: string;
  syncMode: 'full' | 'incremental';
  conflictStrategy: 'server_wins' | 'client_wins' | 'merge' | 'append_only';
  /** Columns to include in sync (null = all columns) */
  columns?: string[] | null;
  /** Filter for incremental sync (e.g., only active items) */
  filter?: string;
}

export const SYNC_TABLES: SyncTableConfig[] = [
  // ---- Full sync tables (small, reference data) ----
  { tableName: 'menu_items', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'menu_categories', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'modifiers', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'modifier_groups', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'menu_item_modifiers', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'menu_item_modifier_groups', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'dietary_tags', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'menu_item_tags', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'courses', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'combo_meals', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'combo_meal_items', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'restaurant_areas', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'restaurant_tables', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'roles', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'permissions', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'role_permissions', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'discounts', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'kitchen_stations', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'delivery_zones', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'print_stations', syncMode: 'full', conflictStrategy: 'server_wins' },
  { tableName: 'print_station_categories', syncMode: 'full', conflictStrategy: 'server_wins' },
  {
    tableName: 'users',
    syncMode: 'full',
    conflictStrategy: 'server_wins',
    columns: ['id', 'username', 'full_name', 'role', 'pin_hash', 'is_active'],
  },

  // ---- Incremental sync tables (large, frequently changing) ----
  { tableName: 'orders', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'order_items', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'order_item_modifiers', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'order_courses', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'payments', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'order_splits', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'order_split_items', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'stock', syncMode: 'incremental', conflictStrategy: 'merge' },
  { tableName: 'kitchen_items', syncMode: 'incremental', conflictStrategy: 'merge' },
  { tableName: 'customers', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'loyalty_points', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'loyalty_transactions', syncMode: 'incremental', conflictStrategy: 'append_only' },
  { tableName: 'reservations', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'table_sessions', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'shifts', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'cash_movements', syncMode: 'incremental', conflictStrategy: 'append_only' },
  { tableName: 'held_orders', syncMode: 'incremental', conflictStrategy: 'client_wins' },
  { tableName: 'held_order_items', syncMode: 'incremental', conflictStrategy: 'client_wins' },
  { tableName: 'waitlist', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'deliveries', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'gift_cards', syncMode: 'incremental', conflictStrategy: 'server_wins' },
  { tableName: 'gift_card_transactions', syncMode: 'incremental', conflictStrategy: 'append_only' },
];

/**
 * Look up the sync configuration for a single table.
 */
export function getSyncTableConfig(
  tableName: string,
): SyncTableConfig | undefined {
  return SYNC_TABLES.find((t) => t.tableName === tableName);
}

/**
 * Return all tables configured for full sync.
 */
export function getFullSyncTables(): SyncTableConfig[] {
  return SYNC_TABLES.filter((t) => t.syncMode === 'full');
}

/**
 * Return all tables configured for incremental sync.
 */
export function getIncrementalSyncTables(): SyncTableConfig[] {
  return SYNC_TABLES.filter((t) => t.syncMode === 'incremental');
}
