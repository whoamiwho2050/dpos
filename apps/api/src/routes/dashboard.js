const express = require('express');
const router = express.Router();

module.exports = (db, { authenticateToken }) => {

  // Get comprehensive dashboard stats
  router.get('/api/dashboard/comprehensive', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const { startDate, endDate } = req.query;
    const dateFilter = startDate && endDate 
      ? `AND DATE(created_at) BETWEEN ? AND ?`
      : '';
    const dateParams = startDate && endDate ? [startDate, endDate] : [];

    const stats = {};

    // Total revenue
    db.get(`SELECT 
      COALESCE(SUM(total_amount), 0) as total_revenue,
      COUNT(*) as total_orders,
      COALESCE(AVG(total_amount), 0) as avg_order_value
      FROM orders 
      WHERE tenant_id = ? AND status != 'cancelled' ${dateFilter}`,
      [tenantId, ...dateParams],
      (err, revenue) => {
        if (err) return res.status(500).json({ error: err.message });
        stats.revenue = revenue;

        // Top selling items
        db.all(`SELECT 
          mi.name,
          SUM(oi.quantity) as total_sold,
          SUM(oi.quantity * oi.price) as revenue
          FROM order_items oi
          INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
          INNER JOIN orders o ON oi.order_id = o.id
          WHERE o.tenant_id = ? AND mi.tenant_id = ? AND o.status != 'cancelled' ${dateFilter}
          GROUP BY mi.id, mi.name
          ORDER BY total_sold DESC
          LIMIT 10`,
          [tenantId, tenantId, ...dateParams],
          (err, topItems) => {
            if (err) return res.status(500).json({ error: err.message });
            stats.topItems = topItems;

            // Payment methods breakdown
            db.all(`SELECT 
              payment_method,
              COUNT(*) as count,
              SUM(amount) as total
              FROM payments
              WHERE tenant_id = ? ${dateFilter}
              GROUP BY payment_method`,
              [tenantId, ...dateParams],
              (err, payments) => {
                if (err) return res.status(500).json({ error: err.message });
                stats.payments = payments;

                // Hourly sales distribution
                db.all(`SELECT 
                  strftime('%H', created_at) as hour,
                  COUNT(*) as order_count,
                  SUM(total_amount) as revenue
                  FROM orders
                  WHERE tenant_id = ? AND status != 'cancelled' ${dateFilter}
                  GROUP BY hour
                  ORDER BY hour`,
                  [tenantId, ...dateParams],
                  (err, hourly) => {
                    if (err) return res.status(500).json({ error: err.message });
                    stats.hourly = hourly;

                    // Customer stats
                    db.get(`SELECT 
                      COUNT(DISTINCT customer_id) as unique_customers,
                      COUNT(*) as customer_orders
                      FROM orders
                      WHERE tenant_id = ? AND customer_id IS NOT NULL ${dateFilter}`,
                      [tenantId, ...dateParams],
                      (err, customers) => {
                        if (err) return res.status(500).json({ error: err.message });
                        stats.customers = customers;

                        // Low stock items
                        db.all(`SELECT name, quantity, min_threshold, unit
                                FROM stock
                                WHERE tenant_id = ? AND quantity <= min_threshold
                                ORDER BY (quantity / min_threshold) ASC
                                LIMIT 10`,
                                [tenantId],
                          (err, lowStock) => {
                            if (err) return res.status(500).json({ error: err.message });
                            stats.lowStock = lowStock;

                            res.json(stats);
                          }
                        );
                      }
                    );
                  }
                );
              }
            );
          }
        );
      }
    );
  });

  // Get sales forecast (simple linear projection)
  router.get('/api/dashboard/forecast', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const days = parseInt(req.query.days) || 7;
    
    // Get last 30 days of sales data
    db.all(`SELECT 
      DATE(created_at) as date,
      SUM(total_amount) as revenue,
      COUNT(*) as orders
      FROM orders
      WHERE tenant_id = ? AND status != 'cancelled'
        AND DATE(created_at) >= date('now', '-30 days')
      GROUP BY DATE(created_at)
      ORDER BY date`,
      [tenantId],
      (err, historical) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        if (historical.length < 2) {
          return res.json({ forecast: [], message: 'Insufficient data for forecasting' });
        }

        // Simple moving average forecast
        const avgRevenue = historical.reduce((sum, d) => sum + d.revenue, 0) / historical.length;
        const avgOrders = historical.reduce((sum, d) => sum + d.orders, 0) / historical.length;

        const forecast = [];
        const today = new Date();
        for (let i = 1; i <= days; i++) {
          const date = new Date(today);
          date.setDate(date.getDate() + i);
          forecast.push({
            date: date.toISOString().split('T')[0],
            projected_revenue: Math.round(avgRevenue),
            projected_orders: Math.round(avgOrders)
          });
        }

        res.json({ forecast, historical: historical.slice(-7) });
      }
    );
  });

  // Get performance metrics
  router.get('/api/dashboard/performance', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const { period } = req.query; // 'today', 'week', 'month'
    
    let dateFilter = '';
    switch(period) {
      case 'today':
        dateFilter = "AND DATE(created_at) = DATE('now')";
        break;
      case 'week':
        dateFilter = "AND DATE(created_at) >= DATE('now', '-7 days')";
        break;
      case 'month':
        dateFilter = "AND DATE(created_at) >= DATE('now', '-30 days')";
        break;
      default:
        dateFilter = "AND DATE(created_at) >= DATE('now', '-30 days')";
    }

    db.all(`SELECT 
      DATE(created_at) as date,
      COUNT(*) as orders,
      SUM(total_amount) as revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_id) as unique_customers
      FROM orders
      WHERE tenant_id = ? AND status != 'cancelled' ${dateFilter}
      GROUP BY DATE(created_at)
      ORDER BY date DESC`,
      [tenantId],
      (err, metrics) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Calculate growth rates
        const growth = metrics.length >= 2 ? {
          revenue: ((metrics[0].revenue - metrics[1].revenue) / metrics[1].revenue * 100).toFixed(1),
          orders: ((metrics[0].orders - metrics[1].orders) / metrics[1].orders * 100).toFixed(1)
        } : { revenue: 0, orders: 0 };

        res.json({ metrics, growth });
      }
    );
  });

  // Get customer insights
  router.get('/api/dashboard/customer-insights', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    db.all(`SELECT 
      c.id,
      c.name,
      c.total_orders,
      c.total_spent,
      lp.points_balance,
      lp.tier,
      MAX(o.created_at) as last_order_date
      FROM customers c
      LEFT JOIN loyalty_points lp ON c.id = lp.customer_id
      LEFT JOIN orders o ON c.id = o.customer_id
      WHERE c.tenant_id = ? AND c.total_orders > 0
      GROUP BY c.id
      ORDER BY c.total_spent DESC
      LIMIT 20`,
      [tenantId],
      (err, topCustomers) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Customer acquisition
        db.all(`SELECT 
          DATE(created_at) as date,
          COUNT(*) as new_customers
          FROM customers
          WHERE tenant_id = ? AND DATE(created_at) >= DATE('now', '-30 days')
          GROUP BY DATE(created_at)
          ORDER BY date`,
          [tenantId],
          (err, acquisition) => {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            res.json({ topCustomers, acquisition });
          }
        );
      }
    );
  });

  // Get dashboard statistics
  router.get('/api/dashboard/stats', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const stats = {};

    // Total sales
    db.get(`SELECT 
      COUNT(*) as total_orders,
      COALESCE(SUM(total_amount), 0) as total_revenue,
      COALESCE(AVG(total_amount), 0) as avg_order_value
      FROM orders WHERE tenant_id = ?`, [tenantId], (err, sales) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      stats.sales = sales;

      // Today's sales
      db.get(`SELECT 
        COUNT(*) as today_orders,
        COALESCE(SUM(total_amount), 0) as today_revenue
        FROM orders 
        WHERE tenant_id = ? AND DATE(created_at) = DATE('now')`, [tenantId], (err, today) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        stats.today = today;

        // Inventory stats
        db.get(`SELECT 
          COUNT(*) as total_items,
          COUNT(CASE WHEN quantity <= min_threshold THEN 1 END) as low_stock_count,
          COALESCE(SUM(quantity * cost_per_unit), 0) as total_inventory_value
          FROM stock WHERE tenant_id = ?`, [tenantId], (err, inventory) => {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          stats.inventory = inventory;

          // Menu stats
          db.get(`SELECT 
            COUNT(*) as total_items,
            COUNT(CASE WHEN is_available = 1 THEN 1 END) as available_items
            FROM menu_items WHERE tenant_id = ?`, [tenantId], (err, menu) => {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            stats.menu = menu;
            res.json(stats);
          });
        });
      });
    });
  });

  // Get sales data for charts (last 7 days, 30 days, etc.)
  router.get('/api/dashboard/sales', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const period = req.query.period || '7'; // 7, 30, or all

    let dateFilter = '';
    if (period === '7') {
      dateFilter = "AND created_at >= datetime('now', '-7 days')";
    } else if (period === '30') {
      dateFilter = "AND created_at >= datetime('now', '-30 days')";
    }

    db.all(`SELECT 
      DATE(created_at) as date,
      COUNT(*) as orders,
      SUM(total_amount) as revenue
      FROM orders
      WHERE tenant_id = ? ${dateFilter}
      GROUP BY DATE(created_at)
      ORDER BY date ASC`, [tenantId], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });

  // Get top selling menu items
  router.get('/api/dashboard/top-items', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const limit = req.query.limit || 10;

    db.all(`SELECT 
      mi.id,
      mi.name,
      mi.category,
      SUM(oi.quantity) as total_sold,
      SUM(oi.quantity * oi.price) as total_revenue
      FROM order_items oi
      INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
      INNER JOIN orders o ON oi.order_id = o.id
      WHERE o.tenant_id = ? AND mi.tenant_id = ?
      GROUP BY mi.id, mi.name, mi.category
      ORDER BY total_sold DESC
      LIMIT ?`, [tenantId, tenantId, limit], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });

  // Get sales by category
  router.get('/api/dashboard/sales-by-category', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    db.all(`SELECT 
      mi.category,
      COUNT(DISTINCT oi.order_id) as orders,
      SUM(oi.quantity) as items_sold,
      SUM(oi.quantity * oi.price) as revenue
      FROM order_items oi
      INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
      INNER JOIN orders o ON oi.order_id = o.id
      WHERE mi.category IS NOT NULL AND o.tenant_id = ? AND mi.tenant_id = ?
      GROUP BY mi.category
      ORDER BY revenue DESC`, [tenantId, tenantId], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });

  // Get inventory status
  router.get('/api/dashboard/inventory-status', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    db.all(`SELECT 
      name,
      quantity,
      min_threshold,
      unit,
      CASE 
        WHEN quantity <= min_threshold THEN 'low'
        WHEN quantity <= min_threshold * 1.5 THEN 'warning'
        ELSE 'good'
      END as status
      FROM stock
      WHERE tenant_id = ?
      ORDER BY 
        CASE status
          WHEN 'low' THEN 1
          WHEN 'warning' THEN 2
          ELSE 3
        END,
        quantity ASC`, [tenantId], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });

  // Get recent orders
  router.get('/api/dashboard/recent-orders', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const limit = req.query.limit || 10;

    db.all(`SELECT 
      o.id,
      o.order_number,
      o.total_amount,
      o.status,
      o.customer_name,
      o.created_at,
      COUNT(oi.id) as item_count
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.tenant_id = ?
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT ?`, [tenantId, limit], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });

  // Get stock transactions summary
  router.get('/api/dashboard/stock-movements', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const period = req.query.period || '7';

    let dateFilter = '';
    if (period === '7') {
      dateFilter = "AND st.created_at >= datetime('now', '-7 days')";
    } else if (period === '30') {
      dateFilter = "AND st.created_at >= datetime('now', '-30 days')";
    }

    db.all(`SELECT 
      s.name,
      SUM(CASE WHEN st.quantity_change > 0 THEN st.quantity_change ELSE 0 END) as restocked,
      ABS(SUM(CASE WHEN st.quantity_change < 0 THEN st.quantity_change ELSE 0 END)) as used
      FROM stock_transactions st
      INNER JOIN stock s ON st.stock_id = s.id
      WHERE s.tenant_id = ? ${dateFilter}
      GROUP BY s.id, s.name
      ORDER BY restocked DESC, used DESC
      LIMIT 20`, [tenantId], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });

  // Table & reservation stats
  router.get('/api/dashboard/table-stats', authenticateToken, (req, res) => {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    const queries = {
      occupancy: `SELECT 
        COUNT(*) as total_tables,
        SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) as occupied,
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as available,
        SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as reserved,
        SUM(CASE WHEN status = 'cleaning' THEN 1 ELSE 0 END) as cleaning,
        SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END) as blocked
        FROM restaurant_tables WHERE tenant_id = ? AND is_active = 1`,
      todayReservations: `SELECT COUNT(*) as count FROM reservations 
        WHERE tenant_id = ? AND reservation_date = DATE('now') AND status IN ('confirmed', 'seated')`,
      avgSessionDuration: `SELECT AVG(
        (julianday(closed_at) - julianday(opened_at)) * 24 * 60
      ) as avg_minutes FROM table_sessions WHERE tenant_id = ? AND closed_at IS NOT NULL AND opened_at >= datetime('now', '-7 days')`,
      revenueByType: `SELECT 
        COALESCE(order_type, 'takeaway') as order_type,
        COUNT(*) as order_count,
        SUM(total_amount) as revenue
        FROM orders
        WHERE tenant_id = ? AND created_at >= datetime('now', '-7 days')
        GROUP BY COALESCE(order_type, 'takeaway')`,
      todayCovers: `SELECT COALESCE(SUM(covers), 0) as total_covers
        FROM orders WHERE tenant_id = ? AND DATE(created_at) = DATE('now') AND order_type = 'dine_in'`
    };

    const results = {};

    db.get(queries.occupancy, [tenantId], (err, row) => {
      results.occupancy = row || { total_tables: 0, occupied: 0, available: 0, reserved: 0, cleaning: 0, blocked: 0 };

      db.get(queries.todayReservations, [tenantId], (err, row) => {
        results.today_reservations = row?.count || 0;

        db.get(queries.avgSessionDuration, [tenantId], (err, row) => {
          results.avg_session_minutes = Math.round(row?.avg_minutes || 0);

          db.all(queries.revenueByType, [tenantId], (err, rows) => {
            results.revenue_by_type = rows || [];

            db.get(queries.todayCovers, [tenantId], (err, row) => {
              results.today_covers = row?.total_covers || 0;
              res.json(results);
            });
          });
        });
      });
    });
  });

  return router;
};
