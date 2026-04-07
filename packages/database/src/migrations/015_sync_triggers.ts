/**
 * Migration 015 — PostgreSQL trigger functions for automatic sync version tracking.
 *
 * Creates:
 * 1. update_sync_version() — BEFORE INSERT/UPDATE trigger that atomically
 *    increments the tenant version counter, stamps the row, and logs the change.
 * 2. soft_delete_sync() — BEFORE DELETE trigger that converts DELETE into
 *    UPDATE SET _sync_deleted = TRUE (soft delete for sync).
 *
 * Applied to all 44 sync tables.
 */

import { SYNC_TABLES } from '../sync-tables';
import type { Migration } from './index';

function exec(db: any, sql: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof db.query === 'function') {
      db.query(sql).then(() => resolve(), reject);
    } else {
      reject(new Error('Migration 015 requires a PostgreSQL connection'));
    }
  });
}

export const migration015: Migration = {
  version: 15,
  name: 'sync_triggers',

  async up(db: any): Promise<void> {
    // =====================================================================
    // 1. Sync version trigger function
    // =====================================================================

    await exec(db, `
      CREATE OR REPLACE FUNCTION update_sync_version() RETURNS TRIGGER AS $$
      DECLARE
        v_new_version INTEGER;
        v_tenant_id INTEGER;
        v_operation TEXT;
        v_changed_columns TEXT[];
      BEGIN
        -- Determine tenant_id
        v_tenant_id := COALESCE(NEW.tenant_id, 0);

        -- Determine operation type
        IF TG_OP = 'INSERT' THEN
          v_operation := 'INSERT';
        ELSE
          v_operation := 'UPDATE';
        END IF;

        -- Atomically increment version counter for this table + tenant
        INSERT INTO sync_version_counter (table_name, current_version, tenant_id)
        VALUES (TG_TABLE_NAME, 1, v_tenant_id)
        ON CONFLICT (table_name, tenant_id)
        DO UPDATE SET current_version = sync_version_counter.current_version + 1
        RETURNING current_version INTO v_new_version;

        -- Stamp the row
        NEW._sync_version := v_new_version;
        NEW._last_modified_at := NOW();

        -- For updates, detect which columns changed
        IF TG_OP = 'UPDATE' THEN
          -- Build list of changed columns (comparing OLD vs NEW)
          SELECT array_agg(col)
          INTO v_changed_columns
          FROM (
            SELECT key AS col
            FROM jsonb_each(to_jsonb(NEW))
            WHERE key NOT IN ('_sync_version', '_last_modified_at', '_last_modified_by', '_last_modified_device')
              AND (
                NOT (to_jsonb(OLD) ? key)
                OR to_jsonb(NEW)->key IS DISTINCT FROM to_jsonb(OLD)->key
              )
          ) changed;
        END IF;

        -- Insert into sync_change_log
        INSERT INTO sync_change_log (
          table_name, row_id, operation, changed_columns,
          old_values, new_values, sync_version, device_id,
          user_id, tenant_id
        ) VALUES (
          TG_TABLE_NAME,
          CASE WHEN TG_OP = 'INSERT' THEN NEW.id ELSE OLD.id END,
          v_operation,
          array_to_string(v_changed_columns, ','),
          CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
          to_jsonb(NEW),
          v_new_version,
          NEW._last_modified_device,
          NEW._last_modified_by,
          v_tenant_id
        );

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    // =====================================================================
    // 2. Soft delete trigger function
    // =====================================================================

    await exec(db, `
      CREATE OR REPLACE FUNCTION soft_delete_sync() RETURNS TRIGGER AS $$
      DECLARE
        v_new_version INTEGER;
        v_tenant_id INTEGER;
      BEGIN
        v_tenant_id := COALESCE(OLD.tenant_id, 0);

        -- Increment version counter
        INSERT INTO sync_version_counter (table_name, current_version, tenant_id)
        VALUES (TG_TABLE_NAME, 1, v_tenant_id)
        ON CONFLICT (table_name, tenant_id)
        DO UPDATE SET current_version = sync_version_counter.current_version + 1
        RETURNING current_version INTO v_new_version;

        -- Convert DELETE to soft delete
        EXECUTE format(
          'UPDATE %I SET _sync_deleted = TRUE, _sync_version = $1, _last_modified_at = NOW() WHERE id = $2',
          TG_TABLE_NAME
        ) USING v_new_version, OLD.id;

        -- Log the delete in sync_change_log
        INSERT INTO sync_change_log (
          table_name, row_id, operation, old_values,
          sync_version, tenant_id
        ) VALUES (
          TG_TABLE_NAME, OLD.id, 'DELETE', to_jsonb(OLD),
          v_new_version, v_tenant_id
        );

        -- Prevent the actual DELETE
        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql
    `);

    // =====================================================================
    // 3. Apply triggers to all sync tables
    // =====================================================================

    for (const syncTable of SYNC_TABLES) {
      const table = syncTable.tableName;

      // Drop existing triggers first (idempotent)
      await exec(db, `DROP TRIGGER IF EXISTS trg_sync_version_${table} ON ${table}`);
      await exec(db, `DROP TRIGGER IF EXISTS trg_sync_soft_delete_${table} ON ${table}`);

      // BEFORE INSERT OR UPDATE — stamp version
      await exec(db, `
        CREATE TRIGGER trg_sync_version_${table}
        BEFORE INSERT OR UPDATE ON ${table}
        FOR EACH ROW
        EXECUTE FUNCTION update_sync_version()
      `);

      // BEFORE DELETE — convert to soft delete
      // Only for tables that aren't append_only (those should never be deleted)
      if (syncTable.conflictStrategy !== 'append_only') {
        await exec(db, `
          CREATE TRIGGER trg_sync_soft_delete_${table}
          BEFORE DELETE ON ${table}
          FOR EACH ROW
          EXECUTE FUNCTION soft_delete_sync()
        `);
      }
    }

    // =====================================================================
    // 4. Auto-update updated_at timestamp function
    // =====================================================================

    await exec(db, `
      CREATE OR REPLACE FUNCTION update_updated_at() RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at := NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Apply updated_at trigger to tables that have that column
    const tablesWithUpdatedAt = [
      'tenants', 'users', 'menu_items', 'menu_categories', 'combo_meals',
      'orders', 'customers', 'suppliers', 'print_stations', 'restaurant_tables',
      'roles', 'subscriptions', 'terminals', 'support_tickets', 'announcements',
      'kitchen_items', 'recipes', 'special_occasions', 'par_level_schedules',
      'marketplace_vendors', 'vendor_listings', 'vendor_offers', 'consumer_users',
      'super_admins', 'loyalty_points', 'purchase_orders',
    ];

    for (const table of tablesWithUpdatedAt) {
      await exec(db, `DROP TRIGGER IF EXISTS trg_updated_at_${table} ON ${table}`);
      await exec(db, `
        CREATE TRIGGER trg_updated_at_${table}
        BEFORE UPDATE ON ${table}
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at()
      `);
    }
  },

  async down(db: any): Promise<void> {
    // Drop all sync triggers
    for (const syncTable of SYNC_TABLES) {
      const table = syncTable.tableName;
      await exec(db, `DROP TRIGGER IF EXISTS trg_sync_version_${table} ON ${table}`);
      await exec(db, `DROP TRIGGER IF EXISTS trg_sync_soft_delete_${table} ON ${table}`);
      await exec(db, `DROP TRIGGER IF EXISTS trg_updated_at_${table} ON ${table}`);
    }

    // Drop additional updated_at triggers
    const extra = [
      'tenants', 'subscriptions', 'terminals', 'support_tickets', 'announcements',
      'kitchen_items', 'recipes', 'special_occasions', 'par_level_schedules',
      'marketplace_vendors', 'vendor_listings', 'vendor_offers', 'consumer_users',
      'super_admins', 'purchase_orders',
    ];
    for (const table of extra) {
      await exec(db, `DROP TRIGGER IF EXISTS trg_updated_at_${table} ON ${table}`);
    }

    await exec(db, `DROP FUNCTION IF EXISTS update_sync_version() CASCADE`);
    await exec(db, `DROP FUNCTION IF EXISTS soft_delete_sync() CASCADE`);
    await exec(db, `DROP FUNCTION IF EXISTS update_updated_at() CASCADE`);
  },
};
