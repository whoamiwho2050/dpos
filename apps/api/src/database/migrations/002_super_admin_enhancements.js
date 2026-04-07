/**
 * Migration 002: Super Admin Portal Enhancements
 * Adds new tables and columns for onboarding, offboarding,
 * tenant notes, announcements, and platform settings.
 *
 * DEPRECATED: This DDL is merged into `database/schema.js` (idempotent CREATE/ALTER).
 * The MigrationRunner in `index.js` does not execute this file, to avoid duplicate
 * application. Kept for historical reference only.
 */

module.exports = {
  name: '002_super_admin_enhancements',
  
  up: (db) => {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        // New columns on tenants table
        const alterStatements = [
          `ALTER TABLE tenants ADD COLUMN onboarding_status TEXT DEFAULT 'pending_setup'`,
          `ALTER TABLE tenants ADD COLUMN onboarding_checklist TEXT DEFAULT '{}'`,
          `ALTER TABLE tenants ADD COLUMN deleted_at DATETIME`,
          `ALTER TABLE tenants ADD COLUMN cancelled_at DATETIME`,
          `ALTER TABLE tenants ADD COLUMN cancel_reason TEXT`,
          `ALTER TABLE tenants ADD COLUMN business_type TEXT DEFAULT 'restaurant'`,
          `ALTER TABLE tenants ADD COLUMN phone TEXT`,
          `ALTER TABLE tenants ADD COLUMN address TEXT`,
          `ALTER TABLE tenants ADD COLUMN contact_email TEXT`,
        ];

        alterStatements.forEach(sql => {
          db.run(sql, (err) => {
            if (err && !err.message.includes('duplicate column')) {
              console.warn('Migration 002 alter warning:', err.message);
            }
          });
        });

        // Tenant notes for internal admin comments
        db.run(`CREATE TABLE IF NOT EXISTS tenant_notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tenant_id INTEGER NOT NULL,
          admin_id INTEGER NOT NULL,
          content TEXT NOT NULL,
          is_pinned INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (tenant_id) REFERENCES tenants(id)
        )`);

        // Announcements system
        db.run(`CREATE TABLE IF NOT EXISTS announcements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          type TEXT DEFAULT 'info',
          target_type TEXT DEFAULT 'all',
          target_filter TEXT,
          scheduled_at DATETIME,
          published_at DATETIME,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.run(`CREATE TABLE IF NOT EXISTS announcement_reads (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          announcement_id INTEGER NOT NULL,
          tenant_id INTEGER NOT NULL,
          read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (announcement_id) REFERENCES announcements(id),
          FOREIGN KEY (tenant_id) REFERENCES tenants(id),
          UNIQUE(announcement_id, tenant_id)
        )`);

        // Platform settings (key-value store)
        db.run(`CREATE TABLE IF NOT EXISTS platform_settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          updated_by INTEGER,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Seed default platform settings
        const defaults = [
          ['default_trial_days', '14'],
          ['max_tenants', '1000'],
          ['maintenance_mode', 'false'],
          ['basic_plan_price', '29'],
          ['pro_plan_price', '79'],
          ['enterprise_plan_price', '299'],
        ];
        const settingsStmt = db.prepare(
          `INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)`
        );
        defaults.forEach(([k, v]) => settingsStmt.run([k, v]));
        settingsStmt.finalize();

        // Add role column to super_admins if missing
        db.run(`ALTER TABLE super_admins ADD COLUMN role TEXT DEFAULT 'super_admin'`, (err) => {
          if (err && !err.message.includes('duplicate column')) {
            console.warn('Migration 002: super_admins role column:', err.message);
          }
        });

        // Sentinel to signal completion
        db.run("SELECT 1", [], (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    });
  }
};
