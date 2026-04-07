/**
 * Migration 013 — Row-Level Security policies for all tenant-scoped tables.
 *
 * Enables RLS and creates two policies per table:
 * 1. tenant_isolation — rows only visible where tenant_id matches app.current_tenant_id
 * 2. super_admin_bypass — super admins can see all rows across tenants
 *
 * The application must SET app.current_tenant_id before every query.
 */

import { TENANT_TABLES } from '../tenant-tables';
import type { Migration } from './index';

function exec(db: any, sql: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof db.query === 'function') {
      db.query(sql).then(() => resolve(), reject);
    } else {
      reject(new Error('Migration 013 requires a PostgreSQL connection'));
    }
  });
}

/**
 * Additional tables that have a tenant_id column but are not in the
 * canonical TENANT_TABLES list (system/sync tables, etc.)
 */
const EXTRA_TENANT_TABLES = [
  'kitchen_items',
  'kitchen_stations',
  'recipes',
  'recipe_ingredients',
  'menu_item_recipes',
  'prep_lists',
  'prep_list_items',
  'waste_log',
  'prep_counts',
  'kitchen_item_batches',
  'inventory_transactions',
  'par_level_schedules',
  'special_occasions',
  'occasion_par_overrides',
  'sales_day_patterns',
  'checklist_templates',
  'checklist_template_items',
  'checklist_instances',
  'checklist_instance_items',
  'checklist_generation_log',
  'purchase_orders',
  'purchase_order_items',
  'purchase_order_status_log',
  'purchase_order_amendments',
  'device_sync_state',
  'sync_change_log',
  'sync_conflicts',
  'sync_version_counter',
  'terminals',
  'terminal_sessions',
  'terminal_activity',
  'offline_sync_queue',
  'support_tickets',
  'system_health_metrics',
  'tenant_feature_overrides',
  'system_alerts',
  'tenant_notes',
  'tenant_usage',
  'marketplace_sync_log',
];

export const migration013: Migration = {
  version: 13,
  name: 'rls_policies',

  async up(db: any): Promise<void> {
    // Combine both lists, deduplicate
    const allTables = [...new Set([...TENANT_TABLES, ...EXTRA_TENANT_TABLES])];

    for (const table of allTables) {
      // Enable RLS (idempotent — no error if already enabled)
      await exec(db, `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);

      // Force RLS even for table owners (prevents bypassing in dev)
      await exec(db, `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);

      // Drop existing policies if re-running
      await exec(db, `DROP POLICY IF EXISTS tenant_isolation_${table} ON ${table}`);
      await exec(db, `DROP POLICY IF EXISTS super_admin_bypass_${table} ON ${table}`);

      // Tenant isolation: only see rows matching app.current_tenant_id
      await exec(db, `
        CREATE POLICY tenant_isolation_${table} ON ${table}
          USING (tenant_id = current_setting('app.current_tenant_id')::INTEGER)
      `);

      // Super admin bypass: can see all tenant data
      await exec(db, `
        CREATE POLICY super_admin_bypass_${table} ON ${table}
          USING (current_setting('app.is_super_admin', true)::BOOLEAN = true)
      `);
    }

    // Create a convenience function to set the tenant context
    await exec(db, `
      CREATE OR REPLACE FUNCTION set_tenant_context(
        p_tenant_id INTEGER,
        p_is_super_admin BOOLEAN DEFAULT FALSE
      ) RETURNS VOID AS $$
      BEGIN
        PERFORM set_config('app.current_tenant_id', p_tenant_id::TEXT, true);
        PERFORM set_config('app.is_super_admin', p_is_super_admin::TEXT, true);
      END;
      $$ LANGUAGE plpgsql
    `);

    // Create a function to clear tenant context (for connection pooling safety)
    await exec(db, `
      CREATE OR REPLACE FUNCTION clear_tenant_context() RETURNS VOID AS $$
      BEGIN
        PERFORM set_config('app.current_tenant_id', '', true);
        PERFORM set_config('app.is_super_admin', 'false', true);
      END;
      $$ LANGUAGE plpgsql
    `);
  },

  async down(db: any): Promise<void> {
    const allTables = [...new Set([...TENANT_TABLES, ...EXTRA_TENANT_TABLES])];

    for (const table of allTables) {
      await exec(db, `DROP POLICY IF EXISTS tenant_isolation_${table} ON ${table}`);
      await exec(db, `DROP POLICY IF EXISTS super_admin_bypass_${table} ON ${table}`);
      await exec(db, `ALTER TABLE ${table} DISABLE ROW LEVEL SECURITY`);
    }

    await exec(db, `DROP FUNCTION IF EXISTS set_tenant_context(INTEGER, BOOLEAN)`);
    await exec(db, `DROP FUNCTION IF EXISTS clear_tenant_context()`);
  },
};
