const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');

module.exports = (db, { authenticateToken, requirePermission }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({ error: 'Tenant context required', message: 'Send X-Tenant-ID header or JWT with tenant_id.' });
    }
    req.tenantId = tid;
    next();
  });

// Generate sales report
router.get('/api/reports/sales', (req, res) => {
  const { startDate, endDate, format } = req.query;

  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }

  db.all(`SELECT 
    o.*,
    COUNT(oi.id) as item_count,
    GROUP_CONCAT(mi.name, ', ') as items
    FROM orders o
    LEFT JOIN order_items oi ON o.id = oi.order_id
    LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
    WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.tenant_id = ?
    GROUP BY o.id
    ORDER BY o.created_at DESC`,
    [startDate, endDate, req.tenantId],
    (err, orders) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const summary = {
        total_orders: orders.length,
        total_revenue: orders.reduce((sum, o) => sum + parseFloat(o.total_amount || 0), 0),
        completed_orders: orders.filter(o => o.status === 'completed').length,
        cancelled_orders: orders.filter(o => o.status === 'cancelled').length
      };

      if (format === 'csv') {
        const csv = [
          ['Order Number', 'Date', 'Customer', 'Status', 'Total Amount', 'Items'].join(','),
          ...orders.map(o => [
            o.order_number,
            o.created_at,
            o.customer_name || o.customer_phone || 'Walk-in',
            o.status,
            o.total_amount,
            o.items || ''
          ].join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=sales-report-${startDate}-to-${endDate}.csv`);
        return res.send(csv);
      }

      res.json({ summary, orders });
    }
  );
});

// Generate inventory report
router.get('/api/reports/inventory', (req, res) => {
  const { format } = req.query;

  db.all(`SELECT 
    s.*,
    COUNT(DISTINCT mii.menu_item_id) as used_in_items
    FROM stock s
    LEFT JOIN menu_item_ingredients mii ON s.id = mii.stock_id
    WHERE s.tenant_id = ?
    GROUP BY s.id
    ORDER BY s.name`,
    [req.tenantId],
    (err, inventory) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const summary = {
        total_items: inventory.length,
        low_stock_count: inventory.filter(i => i.quantity <= i.min_threshold).length,
        total_value: inventory.reduce((sum, i) => sum + (parseFloat(i.quantity) * parseFloat(i.cost_per_unit || 0)), 0)
      };

      if (format === 'csv') {
        const csv = [
          ['Item Name', 'Quantity', 'Unit', 'Min Threshold', 'Cost Per Unit', 'Total Value', 'Status'].join(','),
          ...inventory.map(i => [
            i.name,
            i.quantity,
            i.unit,
            i.min_threshold,
            i.cost_per_unit || 0,
            (parseFloat(i.quantity) * parseFloat(i.cost_per_unit || 0)).toFixed(2),
            i.quantity <= i.min_threshold ? 'Low' : 'Good'
          ].join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=inventory-report.csv');
        return res.send(csv);
      }

      res.json({ summary, inventory });
    }
  );
});

// Generate customer report
router.get('/api/reports/customers', (req, res) => {
  const { format } = req.query;

  db.all(`SELECT 
    c.*,
    lp.points_balance,
    lp.tier,
    COUNT(DISTINCT o.id) as order_count,
    MAX(o.created_at) as last_order_date
    FROM customers c
    LEFT JOIN loyalty_points lp ON c.id = lp.customer_id AND lp.tenant_id = ?
    LEFT JOIN orders o ON c.id = o.customer_id AND o.tenant_id = ?
    WHERE c.tenant_id = ?
    GROUP BY c.id
    ORDER BY c.total_spent DESC`,
    [req.tenantId, req.tenantId, req.tenantId],
    (err, customers) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const summary = {
        total_customers: customers.length,
        active_customers: customers.filter(c => c.order_count > 0).length,
        total_loyalty_points: customers.reduce((sum, c) => sum + (parseInt(c.points_balance || 0)), 0)
      };

      if (format === 'csv') {
        const csv = [
          ['Name', 'Phone', 'Email', 'Total Orders', 'Total Spent', 'Loyalty Points', 'Tier', 'Last Order'].join(','),
          ...customers.map(c => [
            c.name,
            c.phone || '',
            c.email || '',
            c.order_count || 0,
            c.total_spent || 0,
            c.points_balance || 0,
            c.tier || 'Bronze',
            c.last_order_date || ''
          ].join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=customer-report.csv');
        return res.send(csv);
      }

      res.json({ summary, customers });
    }
  );
});

// Generate payment report
router.get('/api/reports/payments', (req, res) => {
  const { startDate, endDate, format } = req.query;

  let query = `SELECT 
    p.*,
    o.order_number,
    o.total_amount as order_total
    FROM payments p
    INNER JOIN orders o ON p.order_id = o.id
    WHERE p.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate && endDate) {
    query += ` AND DATE(p.created_at) BETWEEN ? AND ?`;
    params.push(startDate, endDate);
  }

  query += ` ORDER BY p.created_at DESC`;

  db.all(query, params, (err, payments) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const summary = {
      total_payments: payments.length,
      total_amount: payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0),
      by_method: {}
    };

    payments.forEach(p => {
      summary.by_method[p.payment_method] = (summary.by_method[p.payment_method] || 0) + parseFloat(p.amount || 0);
    });

    if (format === 'csv') {
      const csv = [
        ['Date', 'Order Number', 'Payment Method', 'Amount', 'Change', 'Status'].join(','),
        ...payments.map(p => [
          p.created_at,
          p.order_number,
          p.payment_method,
          p.amount,
          p.change_amount || 0,
          p.status
        ].join(','))
      ].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=payment-report-${startDate || 'all'}-${endDate || 'all'}.csv`);
      return res.send(csv);
    }

    res.json({ summary, payments });
  });
});

// ==================== DATA EXPORT & BACKUP API ====================

// Export all data as JSON
router.get('/api/export/all', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const exportData = {};

  const tables = ['menu_items', 'modifiers', 'stock', 'orders', 'order_items', 'customers', 'payments', 'loyalty_points', 'users'];

  const exportTable = (tableName) => {
    return new Promise((resolve, reject) => {
      db.all(`SELECT * FROM ${tableName} WHERE tenant_id = ?`, [req.tenantId], (err, rows) => {
        if (err) reject(err);
        else resolve({ [tableName]: rows });
      });
    });
  };

  Promise.all(tables.map(exportTable))
    .then(results => {
      results.forEach(result => {
        Object.assign(exportData, result);
      });

      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename=backup-${new Date().toISOString().split('T')[0]}.json`);
      res.json(exportData);
    })
    .catch(err => {
      res.status(500).json({ error: err.message });
    });
});

// Create database backup
router.post('/api/backup/create', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const backupDir = path.join(__dirname, 'backups');
  
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const backupFileName = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  const backupPath = path.join(backupDir, backupFileName);
  const dbPath = path.join(__dirname, 'database.sqlite');

  fs.copyFile(dbPath, backupPath, (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    res.json({
      message: 'Backup created successfully',
      filename: backupFileName,
      path: backupPath,
      size: fs.statSync(backupPath).size
    });
  });
});

// List all backups
router.get('/api/backup/list', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const backupDir = path.join(__dirname, 'backups');
  
  if (!fs.existsSync(backupDir)) {
    return res.json([]);
  }

  fs.readdir(backupDir, (err, files) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const backups = files
      .filter(f => f.endsWith('.db'))
      .map(f => {
        const filePath = path.join(backupDir, f);
        const stats = fs.statSync(filePath);
        return {
          filename: f,
          size: stats.size,
          created_at: stats.birthtime
        };
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json(backups);
  });
});

// Restore from backup
router.post('/api/backup/restore', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const { filename } = req.body;

  if (!filename) {
    return res.status(400).json({ error: 'Backup filename is required' });
  }

  const backupPath = path.join(__dirname, 'backups', filename);
  const dbPath = path.join(__dirname, 'database.sqlite');

  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: 'Backup file not found' });
  }

  const backupDir = path.join(__dirname, 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const currentBackup = `restore-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  const currentBackupPath = path.join(backupDir, currentBackup);
  
  fs.copyFile(dbPath, currentBackupPath, (err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to backup current database: ' + err.message });
    }

    fs.copyFile(backupPath, dbPath, (err) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to restore backup: ' + err.message });
      }

      res.json({
        message: 'Database restored successfully. Please restart the server.',
        restored_from: filename,
        current_backup: currentBackup
      });
    });
  });
});

// Download backup file
router.get('/api/backup/download/:filename', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const filename = req.params.filename;
  const backupPath = path.join(__dirname, 'backups', filename);

  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: 'Backup file not found' });
  }

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
  res.sendFile(path.resolve(backupPath));
});


router.get('/api/reports/tax', authenticateToken, (req, res) => {
  const { startDate, endDate, period } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  // GST collected from sales
  db.all(`SELECT
    DATE(created_at) as date,
    SUM(subtotal) as total_sales,
    SUM(tax_amount) as gst_collected,
    SUM(total_amount) as total_revenue,
    COUNT(*) as order_count
    FROM orders
    WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled' AND tenant_id = ?
    GROUP BY DATE(created_at)
    ORDER BY date`, [startDate, endDate, req.tenantId], (err, salesByDay) => {
    if (err) return res.status(500).json({ error: err.message });

    // GST on purchases (from invoices)
    db.all(`SELECT
      DATE(created_at) as date,
      SUM(total_amount) as total_purchases,
      SUM(total_amount * 3.0 / 23.0) as gst_on_purchases
      FROM invoices
      WHERE DATE(created_at) BETWEEN ? AND ? AND tenant_id = ?
      GROUP BY DATE(created_at)
      ORDER BY date`, [startDate, endDate, req.tenantId], (err, purchasesByDay) => {

      const totalGSTCollected = (salesByDay || []).reduce((s, r) => s + (r.gst_collected || 0), 0);
      const totalSales = (salesByDay || []).reduce((s, r) => s + (r.total_sales || 0), 0);
      const totalRevenue = (salesByDay || []).reduce((s, r) => s + (r.total_revenue || 0), 0);
      const totalPurchases = (purchasesByDay || []).reduce((s, r) => s + (r.total_purchases || 0), 0);
      const totalGSTPurchases = (purchasesByDay || []).reduce((s, r) => s + (r.gst_on_purchases || 0), 0);

      res.json({
        summary: {
          total_sales: totalSales,
          total_revenue: totalRevenue,
          gst_collected: totalGSTCollected,
          total_purchases: totalPurchases,
          gst_on_purchases: totalGSTPurchases,
          net_gst_payable: totalGSTCollected - totalGSTPurchases,
          period: { startDate, endDate }
        },
        sales_by_day: salesByDay || [],
        purchases_by_day: purchasesByDay || []
      });
    });
  });
});

// Profit & Loss Report
router.get('/api/reports/profit-loss', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.get(`SELECT
    SUM(subtotal) as revenue,
    SUM(tax_amount) as tax_collected,
    SUM(discount_amount) as total_discounts,
    SUM(service_charge) as service_charges,
    SUM(tip_amount) as tips,
    COUNT(*) as total_orders
    FROM orders
    WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled' AND tenant_id = ?`,
    [startDate, endDate, req.tenantId], (err, sales) => {
    if (err) return res.status(500).json({ error: err.message });

    db.get(`SELECT SUM(total_amount) as total_cogs FROM invoices WHERE DATE(created_at) BETWEEN ? AND ? AND tenant_id = ?`,
      [startDate, endDate, req.tenantId], (err, cogs) => {

      db.get(`SELECT SUM(r.amount) as total_refunds FROM refunds r
              INNER JOIN orders o ON r.order_id = o.id
              WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.tenant_id = ? AND r.tenant_id = ?`, [startDate, endDate, req.tenantId, req.tenantId], (err, refunds) => {

        const revenue = sales?.revenue || 0;
        const cogsAmt = cogs?.total_cogs || 0;
        const refundAmt = refunds?.total_refunds || 0;
        const grossProfit = revenue - cogsAmt;
        const netProfit = grossProfit - refundAmt;

        res.json({
          revenue,
          cost_of_goods: cogsAmt,
          gross_profit: grossProfit,
          refunds: refundAmt,
          discounts: sales?.total_discounts || 0,
          service_charges: sales?.service_charges || 0,
          tips: sales?.tips || 0,
          tax_collected: sales?.tax_collected || 0,
          net_profit: netProfit,
          gross_margin: revenue > 0 ? ((grossProfit / revenue) * 100).toFixed(1) : 0,
          total_orders: sales?.total_orders || 0,
          period: { startDate, endDate }
        });
      });
    });
  });
});

// Hourly Sales Report
router.get('/api/reports/hourly-sales', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT
    strftime('%w', created_at) as day_of_week,
    strftime('%H', created_at) as hour,
    COUNT(*) as order_count,
    SUM(total_amount) as revenue
    FROM orders
    WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled' AND tenant_id = ?
    GROUP BY day_of_week, hour
    ORDER BY day_of_week, hour`, [startDate, endDate, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Product Mix (PMIX) Report
router.get('/api/reports/product-mix', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT
    mi.id, mi.name, mi.category, mi.price as menu_price,
    SUM(oi.quantity) as total_qty,
    SUM(oi.quantity * oi.price) as total_revenue,
    COUNT(DISTINCT oi.order_id) as order_appearances
    FROM order_items oi
    INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
    INNER JOIN orders o ON oi.order_id = o.id
    WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status != 'cancelled' AND oi.voided_at IS NULL AND o.tenant_id = ? AND oi.tenant_id = ?
    GROUP BY mi.id
    ORDER BY total_revenue DESC`, [startDate, endDate, req.tenantId, req.tenantId], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });

    const totalRev = (items || []).reduce((s, i) => s + (i.total_revenue || 0), 0);
    const totalQty = (items || []).reduce((s, i) => s + (i.total_qty || 0), 0);
    const enriched = (items || []).map(item => ({
      ...item,
      revenue_pct: totalRev > 0 ? ((item.total_revenue / totalRev) * 100).toFixed(1) : 0,
      qty_pct: totalQty > 0 ? ((item.total_qty / totalQty) * 100).toFixed(1) : 0,
    }));

    res.json({ items: enriched, totals: { total_revenue: totalRev, total_quantity: totalQty } });
  });
});

// Void/Waste Report
router.get('/api/reports/void-waste', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT
    oi.id, oi.order_id, oi.quantity, oi.price, oi.voided_at, oi.voided_by, oi.void_reason,
    mi.name as item_name, u.username as voided_by_name,
    o.order_number
    FROM order_items oi
    INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
    INNER JOIN orders o ON oi.order_id = o.id
    LEFT JOIN users u ON oi.voided_by = u.id
    WHERE oi.voided_at IS NOT NULL AND DATE(o.created_at) BETWEEN ? AND ? AND o.tenant_id = ? AND oi.tenant_id = ?
    ORDER BY oi.voided_at DESC`, [startDate, endDate, req.tenantId, req.tenantId], (err, voids) => {
    if (err) return res.status(500).json({ error: err.message });

    // Cancelled orders
    db.all(`SELECT o.*, u.username as cancelled_by_name
            FROM orders o
            LEFT JOIN users u ON o.cancelled_by = u.id
            WHERE o.status = 'cancelled' AND DATE(o.created_at) BETWEEN ? AND ? AND o.tenant_id = ?
            ORDER BY o.created_at DESC`, [startDate, endDate, req.tenantId], (err, cancelled) => {

      const voidTotal = (voids || []).reduce((s, v) => s + (v.price * v.quantity), 0);
      const cancelTotal = (cancelled || []).reduce((s, c) => s + (c.total_amount || 0), 0);

      // Group by staff
      const byStaff = {};
      (voids || []).forEach(v => {
        const name = v.voided_by_name || 'Unknown';
        if (!byStaff[name]) byStaff[name] = { count: 0, total: 0 };
        byStaff[name].count++;
        byStaff[name].total += v.price * v.quantity;
      });

      res.json({
        voided_items: voids || [],
        cancelled_orders: cancelled || [],
        summary: {
          void_count: (voids || []).length,
          void_total: voidTotal,
          cancel_count: (cancelled || []).length,
          cancel_total: cancelTotal,
          total_waste: voidTotal + cancelTotal,
          by_staff: byStaff
        }
      });
    });
  });
});

// Tip endpoint
router.put('/api/orders/:id/tip', authenticateToken, (req, res) => {
  const { tip_amount } = req.body;
  const orderId = req.params.id;
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const newTotal = (order.subtotal || order.total_amount) + (order.tax_amount || 0) - (order.discount_amount || 0) + (order.service_charge || 0) + (tip_amount || 0);
    db.run(`UPDATE orders SET tip_amount = ?, total_amount = ? WHERE id = ? AND tenant_id = ?`, [tip_amount, newTotal, orderId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, total_amount: newTotal });
    });
  });
});

// ==================== ACCOUNTING EXPORT ====================

// Xero Journal Export
router.get('/api/export/xero-journal', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT key, value FROM restaurant_settings WHERE key LIKE 'accounting_%' AND tenant_id = ?`, [req.tenantId], (err, settRows) => {
    const acctSettings = {};
    (settRows || []).forEach(r => { acctSettings[r.key] = r.value; });
    const salesAcct = acctSettings.accounting_sales_code || '200';
    const taxAcct = acctSettings.accounting_tax_code || '820';
    const cashAcct = acctSettings.accounting_cash_code || '610';

    db.all(`SELECT DATE(created_at) as date, SUM(subtotal) as sales, SUM(tax_amount) as tax, SUM(total_amount) as total
            FROM orders WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled' AND tenant_id = ?
            GROUP BY DATE(created_at) ORDER BY date`, [startDate, endDate, req.tenantId], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });

      const lines = ['*Date,*Description,*Account Code,*Debit,*Credit,Tax Rate,Tax Amount'];
      (rows || []).forEach(r => {
        lines.push(`${r.date},Daily Sales - Revenue,${salesAcct},,${(r.sales || 0).toFixed(2)},GST on Income,${(r.tax || 0).toFixed(2)}`);
        lines.push(`${r.date},Daily Sales - GST,${taxAcct},,${(r.tax || 0).toFixed(2)},,`);
        lines.push(`${r.date},Daily Sales - Cash/Card,${cashAcct},${(r.total || 0).toFixed(2)},,,`);
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=xero-journal-${startDate}-to-${endDate}.csv`);
      res.send(lines.join('\n'));
    });
  });
});

  return router;
};
