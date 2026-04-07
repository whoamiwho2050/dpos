/**
 * Migration 014 — Hash and range partitioning for high-volume tables.
 *
 * - orders: 16 hash partitions by tenant_id
 * - stock_transactions: 16 hash partitions by tenant_id
 * - sync_change_log: range partitioned by month (created_at)
 *
 * The strategy:
 * 1. Rename original table to {table}_old
 * 2. Create partitioned table with same schema
 * 3. Create partitions
 * 4. Copy data from old table
 * 5. Drop old table
 *
 * This migration is designed for fresh PostgreSQL deployments.
 * For existing deployments with data, use the migrate-sqlite-to-pg script
 * which loads data after the partitioned tables are created.
 */

import type { Migration } from './index';

function exec(db: any, sql: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof db.query === 'function') {
      db.query(sql).then(() => resolve(), reject);
    } else {
      reject(new Error('Migration 014 requires a PostgreSQL connection'));
    }
  });
}

const NUM_HASH_PARTITIONS = 16;

export const migration014: Migration = {
  version: 14,
  name: 'partitioning',

  async up(db: any): Promise<void> {
    // =====================================================================
    // Orders — Hash partitioned by tenant_id
    // =====================================================================

    // Check if orders is already partitioned
    const checkResult = await new Promise<any>((resolve, reject) => {
      db.query(`
        SELECT c.relkind FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relname = 'orders' AND n.nspname = 'public'
      `).then((r: any) => resolve(r.rows?.[0]), reject);
    });

    // Only partition if the table exists and is not already partitioned
    if (checkResult && checkResult.relkind === 'r') {
      // Rename existing table
      await exec(db, `ALTER TABLE orders RENAME TO orders_unpartitioned`);

      // Create partitioned table
      await exec(db, `
        CREATE TABLE orders (
          id SERIAL,
          tenant_id INTEGER REFERENCES tenants(id),
          order_number TEXT NOT NULL,
          total_amount DOUBLE PRECISION NOT NULL,
          status TEXT DEFAULT 'pending',
          customer_name TEXT,
          customer_phone TEXT,
          customer_id INTEGER,
          order_type TEXT DEFAULT 'takeaway',
          table_id INTEGER,
          covers INTEGER,
          subtotal DOUBLE PRECISION,
          tax_amount DOUBLE PRECISION,
          discount_amount DOUBLE PRECISION,
          service_charge DOUBLE PRECISION,
          tip_amount DOUBLE PRECISION,
          tax_inclusive BOOLEAN DEFAULT FALSE,
          discount_id INTEGER,
          discount_reason TEXT,
          waiter_id INTEGER,
          server_name TEXT,
          transferred_from_table_id INTEGER,
          merged_with_order_id INTEGER,
          feedback_rating INTEGER,
          feedback_comment TEXT,
          estimated_time TEXT,
          scheduled_time TIMESTAMPTZ,
          cancelled_at TIMESTAMPTZ,
          cancelled_by INTEGER,
          cancel_reason TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          -- Sync columns (from migration 011)
          _sync_version INTEGER DEFAULT 0,
          _sync_deleted BOOLEAN DEFAULT FALSE,
          _last_modified_at TIMESTAMPTZ DEFAULT NOW(),
          _last_modified_by INTEGER,
          _last_modified_device TEXT,
          PRIMARY KEY (id, tenant_id)
        ) PARTITION BY HASH (tenant_id)
      `);

      // Create 16 hash partitions
      for (let i = 0; i < NUM_HASH_PARTITIONS; i++) {
        await exec(db, `
          CREATE TABLE orders_p${i} PARTITION OF orders
          FOR VALUES WITH (MODULUS ${NUM_HASH_PARTITIONS}, REMAINDER ${i})
        `);
      }

      // Unique index on order_number (must include partition key)
      await exec(db, `CREATE UNIQUE INDEX idx_orders_number ON orders(tenant_id, order_number)`);

      // Copy data from unpartitioned table
      await exec(db, `
        INSERT INTO orders SELECT * FROM orders_unpartitioned
      `);

      // Drop old table
      await exec(db, `DROP TABLE orders_unpartitioned CASCADE`);
    }

    // =====================================================================
    // Stock transactions — Hash partitioned by tenant_id
    // =====================================================================

    const stCheck = await new Promise<any>((resolve, reject) => {
      db.query(`
        SELECT c.relkind FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relname = 'stock_transactions' AND n.nspname = 'public'
      `).then((r: any) => resolve(r.rows?.[0]), reject);
    });

    if (stCheck && stCheck.relkind === 'r') {
      await exec(db, `ALTER TABLE stock_transactions RENAME TO stock_transactions_unpartitioned`);

      await exec(db, `
        CREATE TABLE stock_transactions (
          id SERIAL,
          tenant_id INTEGER REFERENCES tenants(id),
          stock_id INTEGER NOT NULL,
          quantity_change DOUBLE PRECISION NOT NULL,
          quantity_before DOUBLE PRECISION,
          quantity_after DOUBLE PRECISION,
          transaction_type TEXT NOT NULL,
          reason_code TEXT,
          reference_id INTEGER,
          user_id INTEGER,
          cost_at_transaction DOUBLE PRECISION,
          notes TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          _sync_version INTEGER DEFAULT 0,
          _sync_deleted BOOLEAN DEFAULT FALSE,
          _last_modified_at TIMESTAMPTZ DEFAULT NOW(),
          _last_modified_by INTEGER,
          _last_modified_device TEXT,
          PRIMARY KEY (id, tenant_id)
        ) PARTITION BY HASH (tenant_id)
      `);

      for (let i = 0; i < NUM_HASH_PARTITIONS; i++) {
        await exec(db, `
          CREATE TABLE stock_transactions_p${i} PARTITION OF stock_transactions
          FOR VALUES WITH (MODULUS ${NUM_HASH_PARTITIONS}, REMAINDER ${i})
        `);
      }

      await exec(db, `
        INSERT INTO stock_transactions SELECT * FROM stock_transactions_unpartitioned
      `);

      await exec(db, `DROP TABLE stock_transactions_unpartitioned CASCADE`);
    }

    // =====================================================================
    // Sync change log — Range partitioned by month (created_at)
    // =====================================================================

    const sclCheck = await new Promise<any>((resolve, reject) => {
      db.query(`
        SELECT c.relkind FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relname = 'sync_change_log' AND n.nspname = 'public'
      `).then((r: any) => resolve(r.rows?.[0]), reject);
    });

    if (sclCheck && sclCheck.relkind === 'r') {
      await exec(db, `ALTER TABLE sync_change_log RENAME TO sync_change_log_unpartitioned`);

      await exec(db, `
        CREATE TABLE sync_change_log (
          id SERIAL,
          table_name TEXT NOT NULL,
          row_id INTEGER NOT NULL,
          operation TEXT NOT NULL,
          changed_columns TEXT,
          old_values JSONB,
          new_values JSONB,
          sync_version INTEGER NOT NULL,
          device_id TEXT,
          user_id INTEGER,
          tenant_id INTEGER,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          PRIMARY KEY (id, created_at)
        ) PARTITION BY RANGE (created_at)
      `);

      // Create monthly partitions for 12 months from now
      const now = new Date();
      for (let i = 0; i < 12; i++) {
        const start = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const end = new Date(now.getFullYear(), now.getMonth() + i + 1, 1);
        const startStr = start.toISOString().slice(0, 10);
        const endStr = end.toISOString().slice(0, 10);
        const partName = `sync_change_log_y${start.getFullYear()}m${String(start.getMonth() + 1).padStart(2, '0')}`;

        await exec(db, `
          CREATE TABLE ${partName} PARTITION OF sync_change_log
          FOR VALUES FROM ('${startStr}') TO ('${endStr}')
        `);
      }

      // Default partition for anything outside the range
      await exec(db, `
        CREATE TABLE sync_change_log_default PARTITION OF sync_change_log DEFAULT
      `);

      await exec(db, `
        INSERT INTO sync_change_log SELECT * FROM sync_change_log_unpartitioned
      `);

      await exec(db, `DROP TABLE sync_change_log_unpartitioned CASCADE`);
    }

    // =====================================================================
    // Helper function to create future monthly partitions (run via cron)
    // =====================================================================

    await exec(db, `
      CREATE OR REPLACE FUNCTION create_sync_log_partition(
        p_year INTEGER,
        p_month INTEGER
      ) RETURNS TEXT AS $$
      DECLARE
        partition_name TEXT;
        start_date DATE;
        end_date DATE;
      BEGIN
        partition_name := 'sync_change_log_y' || p_year || 'm' || LPAD(p_month::TEXT, 2, '0');
        start_date := make_date(p_year, p_month, 1);
        end_date := start_date + INTERVAL '1 month';

        -- Check if partition already exists
        IF NOT EXISTS (
          SELECT 1 FROM pg_class WHERE relname = partition_name
        ) THEN
          EXECUTE format(
            'CREATE TABLE %I PARTITION OF sync_change_log FOR VALUES FROM (%L) TO (%L)',
            partition_name, start_date, end_date
          );
          RETURN partition_name;
        END IF;

        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql
    `);
  },

  async down(db: any): Promise<void> {
    await exec(db, `DROP FUNCTION IF EXISTS create_sync_log_partition(INTEGER, INTEGER)`);

    // Converting back from partitioned to regular tables is destructive
    // and not recommended. This down migration only drops the helper function.
    // To fully reverse, restore from backup.
  },
};
