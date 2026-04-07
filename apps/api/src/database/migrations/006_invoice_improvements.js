module.exports = async function (db) {
  const all = (sql) =>
    new Promise((resolve, reject) => {
      db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows)));
    });
  const run = (sql) =>
    new Promise((resolve, reject) => {
      db.run(sql, (err) => (err ? reject(err) : resolve()));
    });

  // ── New tables ──────────────────────────────────────────────────────────────

  await run(`
    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      raw_name TEXT NOT NULL,
      matched_stock_id INTEGER,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL DEFAULT 0,
      line_total REAL DEFAULT 0,
      match_method TEXT,
      price_variance_pct REAL,
      is_price_alert BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
      FOREIGN KEY (matched_stock_id) REFERENCES stock(id) ON DELETE SET NULL
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_invoice_items_tenant ON invoice_items(tenant_id)`);

  await run(`
    CREATE TABLE IF NOT EXISTS customer_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL,
      invoice_number TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT,
      customer_address TEXT,
      issue_date TEXT NOT NULL,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      subtotal REAL DEFAULT 0,
      tax_amount REAL DEFAULT 0,
      tax_rate REAL DEFAULT 0,
      total_amount REAL DEFAULT 0,
      notes TEXT,
      pdf_path TEXT,
      sent_at DATETIME,
      viewed_at DATETIME,
      paid_at DATETIME,
      reminder_sent_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(tenant_id, invoice_number)
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_customer_invoices_tenant ON customer_invoices(tenant_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_customer_invoices_status ON customer_invoices(tenant_id, status)`);

  await run(`
    CREATE TABLE IF NOT EXISTS customer_invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_invoice_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (customer_invoice_id) REFERENCES customer_invoices(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS invoice_approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      requested_by INTEGER NOT NULL,
      reviewed_by INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      notes TEXT,
      requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_invoice_approvals_invoice ON invoice_approvals(invoice_id)`);

  // ── ALTER TABLE additions to invoices (idempotent via PRAGMA) ───────────────

  const cols = await all(`PRAGMA table_info(invoices)`);
  const colNames = cols.map((c) => c.name);

  const newCols = [
    ['invoice_number', 'TEXT'],
    ['invoice_number_raw', 'TEXT'],
    ['tax_amount', 'REAL'],
    ['subtotal', 'REAL'],
    ['approval_status', "TEXT DEFAULT 'not_required'"],
    ['approved_by', 'INTEGER'],
    ['approved_at', 'DATETIME'],
    ['amended_at', 'DATETIME'],
    ['amended_by', 'INTEGER'],
    ['amendment_notes', 'TEXT'],
  ];

  for (const [col, type] of newCols) {
    if (!colNames.includes(col)) {
      await run(`ALTER TABLE invoices ADD COLUMN ${col} ${type}`);
    }
  }
};
