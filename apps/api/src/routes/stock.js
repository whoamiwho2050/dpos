const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');

module.exports = (db, { authenticateToken, emitUpdate }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({ error: 'Tenant context required', message: 'Send X-Tenant-ID header or JWT with tenant_id.' });
    }
    req.tenantId = tid;
    next();
  });

// Get all stock items
router.get('/api/stock', (req, res) => {
  const { category } = req.query;
  let query = `SELECT * FROM stock WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (category) {
    query += ` AND category = ?`;
    params.push(category);
  }

  query += ` ORDER BY name`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get stock categories
router.get('/api/stock/categories', (req, res) => {
  db.all(`SELECT * FROM stock_categories WHERE tenant_id = ? ORDER BY name`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Create stock category
router.post('/api/stock/categories', (req, res) => {
  const { name, description } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO stock_categories (name, description, tenant_id) VALUES (?, ?, ?)`,
    [name, description || null, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ id: this.lastID, message: 'Category created successfully' });
    }
  );
});

// Delete stock category
router.delete('/api/stock/categories/:id', (req, res) => {
  const id = req.params.id;

  // Check if category is used
  db.get(`SELECT COUNT(*) as count FROM stock WHERE category = (SELECT name FROM stock_categories WHERE id = ? AND tenant_id = ?) AND tenant_id = ?`, [id, req.tenantId, req.tenantId], (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (result.count > 0) {
      return res.status(400).json({ error: 'Cannot delete category. It is being used by stock items.' });
    }

    db.run(`DELETE FROM stock_categories WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Category not found' });
      }
      res.json({ message: 'Category deleted successfully' });
    });
  });
});

// Get stock items with low stock alert
router.get('/api/stock/low-stock', (req, res) => {
  db.all(`SELECT * FROM stock WHERE tenant_id = ? AND quantity <= min_threshold ORDER BY quantity ASC`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get stock items expiring soon
router.get('/api/stock/expiring', (req, res) => {
  const days = req.query.days || 7;
  const query = `
    SELECT * FROM stock 
    WHERE tenant_id = ?
    AND track_expiry = 1 
    AND expiry_date IS NOT NULL 
    AND expiry_date <= date('now', '+' || ? || ' days')
    AND expiry_date >= date('now')
    ORDER BY expiry_date ASC
  `;
  db.all(query, [req.tenantId, days], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get expired stock items
router.get('/api/stock/expired', (req, res) => {
  db.all(`
    SELECT * FROM stock 
    WHERE tenant_id = ?
    AND track_expiry = 1 
    AND expiry_date IS NOT NULL 
    AND expiry_date < date('now')
    ORDER BY expiry_date ASC
  `, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Barcode lookup - Stock
router.get('/api/stock/barcode/:barcode', (req, res) => {
  const barcode = req.params.barcode;
  db.get(`SELECT * FROM stock WHERE barcode = ? AND tenant_id = ?`, [barcode, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'No stock item found with this barcode' });
    res.json(row);
  });
});

// Barcode lookup - Menu Items
router.get('/api/menu-items/barcode/:barcode', (req, res) => {
  const barcode = req.params.barcode;
  db.get(`SELECT * FROM menu_items WHERE barcode = ? AND tenant_id = ?`, [barcode, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'No menu item found with this barcode' });
    res.json(row);
  });
});

// Get stock batches for a stock item
router.get('/api/stock/:id/batches', (req, res) => {
  const stockId = req.params.id;
  db.all(`
    SELECT * FROM stock_batches 
    WHERE stock_id = ? AND tenant_id = ?
    ORDER BY expiry_date ASC, received_date DESC
  `, [stockId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Create stock batch
router.post('/api/stock/:id/batches', (req, res) => {
  const stockId = req.params.id;
  const { batch_number, quantity, expiry_date, cost_per_unit, received_date } = req.body;

  if (!quantity || quantity <= 0) {
    return res.status(400).json({ error: 'Quantity is required and must be greater than 0' });
  }

  db.run(`INSERT INTO stock_batches (stock_id, batch_number, quantity, expiry_date, cost_per_unit, received_date, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [stockId, batch_number || null, quantity, expiry_date || null, cost_per_unit || null, received_date || new Date().toISOString().split('T')[0], req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ id: this.lastID, message: 'Batch created successfully' });
    }
  );
});

// Get stock transaction history
router.get('/api/stock/transactions', (req, res) => {
  const { stockId, transactionType, startDate, endDate, limit = 100 } = req.query;
  
  let query = `
    SELECT 
      st.*,
      s.name as stock_name,
      s.unit as stock_unit,
      u.username as user_name
    FROM stock_transactions st
    INNER JOIN stock s ON st.stock_id = s.id
    LEFT JOIN users u ON st.user_id = u.id
    WHERE st.tenant_id = ?
  `;
  const params = [req.tenantId];

  if (stockId) {
    query += ` AND st.stock_id = ?`;
    params.push(stockId);
  }

  if (transactionType) {
    query += ` AND st.transaction_type = ?`;
    params.push(transactionType);
  }

  if (startDate) {
    query += ` AND DATE(st.created_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(st.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` ORDER BY st.created_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get transaction history for a specific stock item
router.get('/api/stock/:id/transactions', (req, res) => {
  const stockId = req.params.id;
  const { startDate, endDate, limit = 50 } = req.query;
  
  let query = `
    SELECT 
      st.*,
      u.username as user_name
    FROM stock_transactions st
    LEFT JOIN users u ON st.user_id = u.id
    WHERE st.stock_id = ? AND st.tenant_id = ?
  `;
  const params = [stockId, req.tenantId];

  if (startDate) {
    query += ` AND DATE(st.created_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(st.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` ORDER BY st.created_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get stock valuation
router.get('/api/stock/valuation', (req, res) => {
  db.all(`
    SELECT 
      s.id,
      s.name,
      s.quantity,
      s.cost_per_unit,
      (s.quantity * s.cost_per_unit) as total_value,
      s.unit
    FROM stock s
    WHERE s.tenant_id = ? AND s.quantity > 0
    ORDER BY total_value DESC
  `, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const totalValue = rows.reduce((sum, item) => sum + (item.total_value || 0), 0);
    const itemCount = rows.length;

    res.json({
      items: rows,
      summary: {
        total_value: totalValue,
        item_count: itemCount,
        average_value_per_item: itemCount > 0 ? totalValue / itemCount : 0
      }
    });
  });
});

// Get smart reorder point suggestions
router.get('/api/stock/reorder-suggestions', (req, res) => {
  // Calculate sales velocity for each stock item based on order history
  db.all(`
    SELECT 
      s.id,
      s.name,
      s.quantity,
      s.min_threshold,
      s.cost_per_unit,
      s.unit,
      COALESCE(SUM(oi.quantity), 0) as total_ordered,
      COUNT(DISTINCT o.id) as order_count,
      COUNT(DISTINCT DATE(o.created_at)) as days_with_orders,
      MAX(o.created_at) as last_order_date
    FROM stock s
    LEFT JOIN menu_item_ingredients mii ON s.id = mii.stock_id
    LEFT JOIN order_items oi ON mii.menu_item_id = oi.menu_item_id
    LEFT JOIN orders o ON oi.order_id = o.id AND o.status != 'cancelled'
      AND o.tenant_id = ?
      AND o.created_at >= datetime('now', '-30 days')
    WHERE s.tenant_id = ?
    GROUP BY s.id, s.name, s.quantity, s.min_threshold, s.cost_per_unit, s.unit
  `, [req.tenantId, req.tenantId], (err, stockItems) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const suggestions = stockItems.map(item => {
      // Calculate average daily usage
      const daysAnalyzed = 30;
      const avgDailyUsage = item.days_with_orders > 0 
        ? item.total_ordered / item.days_with_orders 
        : item.total_ordered / daysAnalyzed;

      // Estimate lead time (default 7 days, can be customized per supplier)
      const leadTimeDays = 7;
      
      // Safety stock (buffer for variability) - 20% of average usage
      const safetyStock = avgDailyUsage * 0.2 * leadTimeDays;
      
      // Reorder point = (average daily usage × lead time) + safety stock
      const suggestedReorderPoint = Math.ceil((avgDailyUsage * leadTimeDays) + safetyStock);
      
      // Suggested order quantity (enough for 2 weeks)
      const suggestedOrderQuantity = Math.ceil(avgDailyUsage * 14);
      
      // Current status
      const currentStock = item.quantity || 0;
      const daysUntilReorder = avgDailyUsage > 0 
        ? Math.floor((currentStock - suggestedReorderPoint) / avgDailyUsage)
        : null;
      
      const needsReorder = currentStock <= suggestedReorderPoint;
      const urgency = needsReorder 
        ? (currentStock <= suggestedReorderPoint * 0.5 ? 'critical' : 'high')
        : (daysUntilReorder !== null && daysUntilReorder <= 3 ? 'medium' : 'low');

      return {
        stock_id: item.id,
        stock_name: item.name,
        current_quantity: currentStock,
        current_min_threshold: item.min_threshold,
        suggested_reorder_point: suggestedReorderPoint,
        suggested_order_quantity: suggestedOrderQuantity,
        average_daily_usage: parseFloat(avgDailyUsage.toFixed(2)),
        days_until_reorder: daysUntilReorder,
        needs_reorder: needsReorder,
        urgency: urgency,
        last_order_date: item.last_order_date,
        order_count_30d: item.order_count,
        days_with_orders: item.days_with_orders
      };
    });

    // Sort by urgency and current stock level
    suggestions.sort((a, b) => {
      const urgencyOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
        return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
      }
      return a.current_quantity - b.current_quantity;
    });

    res.json({
      suggestions: suggestions,
      summary: {
        total_items: suggestions.length,
        needs_reorder: suggestions.filter(s => s.needs_reorder).length,
        critical: suggestions.filter(s => s.urgency === 'critical').length,
        high_priority: suggestions.filter(s => s.urgency === 'high').length
      }
    });
  });
});

// Get stock valuation by category (if categories exist)
router.get('/api/stock/valuation/by-category', (req, res) => {
  db.all(`
    SELECT 
      COALESCE(s.category, 'Uncategorized') as category,
      COUNT(*) as item_count,
      SUM(s.quantity * s.cost_per_unit) as total_value,
      AVG(s.cost_per_unit) as avg_cost_per_unit
    FROM stock s
    WHERE s.tenant_id = ? AND s.quantity > 0
    GROUP BY COALESCE(s.category, 'Uncategorized')
    ORDER BY total_value DESC
  `, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get cost of goods sold (COGS) for a date range
router.get('/api/stock/cogs', (req, res) => {
  const { startDate, endDate } = req.query;
  
  let query = `
    SELECT 
      s.name,
      s.unit,
      SUM(ABS(st.quantity_change)) as total_quantity_sold,
      AVG(st.cost_at_transaction) as avg_cost,
      SUM(ABS(st.quantity_change) * COALESCE(st.cost_at_transaction, 0)) as total_cogs
    FROM stock_transactions st
    INNER JOIN stock s ON st.stock_id = s.id
    WHERE st.tenant_id = ? AND st.transaction_type = 'sale'
  `;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(st.created_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(st.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` GROUP BY s.id, s.name, s.unit ORDER BY total_cogs DESC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const totalCOGS = rows.reduce((sum, item) => sum + (item.total_cogs || 0), 0);

    res.json({
      items: rows,
      summary: {
        total_cogs: totalCOGS,
        item_count: rows.length
      }
    });
  });
});

// Get single stock item
router.get('/api/stock/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!row) {
      return res.status(404).json({ error: 'Stock item not found' });
    }
    res.json(row);
  });
});

// Create stock item
router.post('/api/stock', (req, res) => {
  const { name, unit, quantity, min_threshold, cost_per_unit, supplier, category, track_expiry, expiry_date, expiry_alert_days } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO stock (name, unit, quantity, min_threshold, cost_per_unit, supplier, category, track_expiry, expiry_date, expiry_alert_days, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, unit || 'pieces', quantity || 0, min_threshold || 10, cost_per_unit || 0, supplier || null, category || null, track_expiry ? 1 : 0, expiry_date || null, expiry_alert_days || 7, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const stockId = this.lastID;
      db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, cost_at_transaction, notes, tenant_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [stockId, quantity || 0, 0, quantity || 0, 'initial', cost_per_unit || 0, 'Initial stock entry', req.tenantId], () => {
          db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [stockId, req.tenantId], (err, stockItem) => {
            if (!err && stockItem) {
              emitUpdate('stock:created', stockItem);
              emitUpdate('stock:updated', null);
            }
          });
        });

      res.status(201).json({ id: stockId, message: 'Stock item created successfully' });
    }
  );
});

// Update stock item
router.put('/api/stock/:id', (req, res) => {
  const id = req.params.id;
  const { name, unit, quantity, min_threshold, cost_per_unit, supplier, category, track_expiry, expiry_date, expiry_alert_days } = req.body;

  db.get(`SELECT quantity FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, current) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!current) {
      return res.status(404).json({ error: 'Stock item not found' });
    }

    const quantityChange = (quantity || 0) - current.quantity;

    db.run(`UPDATE stock 
            SET name = ?, unit = ?, quantity = ?, min_threshold = ?, cost_per_unit = ?, supplier = ?, category = ?, track_expiry = ?, expiry_date = ?, expiry_alert_days = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND tenant_id = ?`,
      [name, unit, quantity, min_threshold, cost_per_unit, supplier, category || null, track_expiry ? 1 : 0, expiry_date || null, expiry_alert_days || 7, id, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        if (quantityChange !== 0) {
          db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, cost_at_transaction, notes, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, quantityChange, current.quantity, quantity || 0, quantityChange > 0 ? 'restock' : 'adjustment', cost_per_unit || current.cost_per_unit || 0, 'Stock update', req.tenantId]);
        }

        db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, stockItem) => {
          if (!err && stockItem) {
            emitUpdate('stock:updated', stockItem);
            emitUpdate('stock:list-updated', null);
            // Check if low stock
            if (stockItem.quantity <= stockItem.min_threshold) {
              emitUpdate('stock:low-stock', stockItem);
            }
          }
        });

        res.json({ message: 'Stock item updated successfully' });
      }
    );
  });
});

// Restock item
router.post('/api/stock/:id/restock', (req, res) => {
  const id = req.params.id;
  const { quantity, notes } = req.body;

  if (!quantity || quantity <= 0) {
    return res.status(400).json({ error: 'Valid quantity is required' });
  }

  db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, current) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!current) {
      return res.status(404).json({ error: 'Stock item not found' });
    }

    const quantityBefore = current.quantity;
    const quantityAfter = quantityBefore + quantity;
    const userId = req.user?.id;

    db.run(`UPDATE stock 
            SET quantity = quantity + ?, last_restocked = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND tenant_id = ?`,
      [quantity, id, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, user_id, cost_at_transaction, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, quantity, quantityBefore, quantityAfter, 'restock', userId || null, current.cost_per_unit || 0, notes || 'Stock restocked', req.tenantId], () => {
          db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, stockItem) => {
            if (!err && stockItem) {
              emitUpdate('stock:restocked', stockItem);
              emitUpdate('stock:updated', stockItem);
              emitUpdate('stock:list-updated', null);
            }
          });
        });

      res.json({ message: 'Stock restocked successfully' });
    }
  );
  });
});

// Stock adjustment with reason codes
router.post('/api/stock/:id/adjust', authenticateToken, (req, res) => {
  const id = req.params.id;
  const { quantity, reason_code, notes } = req.body;

  // Valid reason codes
  const validReasonCodes = [
    'damaged', 'expired', 'theft', 'found', 'waste', 
    'spoilage', 'return', 'correction', 'other'
  ];

  if (quantity === undefined || quantity === null) {
    return res.status(400).json({ error: 'Quantity is required' });
  }

  if (reason_code && !validReasonCodes.includes(reason_code)) {
    return res.status(400).json({ 
      error: `Invalid reason code. Valid codes: ${validReasonCodes.join(', ')}` 
    });
  }

  db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, current) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!current) {
      return res.status(404).json({ error: 'Stock item not found' });
    }

    const quantityBefore = current.quantity;
    const quantityAfter = quantity;
    const quantityChange = quantityAfter - quantityBefore;
    const userId = req.user?.id;

    db.run(`UPDATE stock 
            SET quantity = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND tenant_id = ?`,
      [quantity, id, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        db.run(`INSERT INTO stock_transactions (
                stock_id, quantity_change, quantity_before, quantity_after, 
                transaction_type, reason_code, user_id, cost_at_transaction, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id, 
            quantityChange, 
            quantityBefore, 
            quantityAfter, 
            'adjustment',
            reason_code || null,
            userId || null, 
            current.cost_per_unit || 0, 
            notes || `Stock adjusted from ${quantityBefore} to ${quantityAfter}`,
            req.tenantId
          ], 
          () => {
            db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, stockItem) => {
              if (!err && stockItem) {
                emitUpdate('stock:adjusted', stockItem);
                emitUpdate('stock:updated', stockItem);
                emitUpdate('stock:list-updated', null);
              }
            });
          }
        );

        res.json({ 
          message: 'Stock adjusted successfully',
          quantity_before: quantityBefore,
          quantity_after: quantityAfter,
          quantity_change: quantityChange
        });
      }
    );
  });
});

// Delete stock item
router.delete('/api/stock/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Stock item not found' });
    }
    emitUpdate('stock:deleted', { id });
    emitUpdate('stock:list-updated', null);
    res.json({ message: 'Stock item deleted successfully' });
  });
});

// Check stock availability for menu item
router.get('/api/menu-items/:id/stock-check', (req, res) => {
  const menuItemId = req.params.id;

  db.all(`SELECT s.*, mii.quantity_required, 
          CASE WHEN s.quantity >= mii.quantity_required THEN 1 ELSE 0 END as available
          FROM stock s
          INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
          WHERE mii.menu_item_id = ? AND s.tenant_id = ?`,
    [menuItemId, req.tenantId],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const allAvailable = rows.every(row => row.available === 1);
      res.json({
        available: allAvailable,
        ingredients: rows
      });
    }
  );
});



  return router;
};
