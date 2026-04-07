const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');

module.exports = (db, { authenticateToken, requirePermission, emitUpdate }) => {

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({ error: 'Tenant context required', message: 'Send X-Tenant-ID header or JWT with tenant_id.' });
    }
    req.tenantId = tid;
    next();
  });

// ==================== PAYMENT PROCESSING ====================

// Process payment
router.post('/api/orders/:id/payment', (req, res) => {
  const orderId = req.params.id;
  const { payments } = req.body; // Array of { payment_method, amount }

  if (!payments || !Array.isArray(payments) || payments.length === 0) {
    return res.status(400).json({ error: 'Payments array is required' });
  }

  // Get order total
  db.get(`SELECT total_amount FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const totalPaid = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
    const changeAmount = totalPaid - parseFloat(order.total_amount);

    if (changeAmount < 0) {
      return res.status(400).json({ error: 'Insufficient payment amount' });
    }

    // Create payment records
    const paymentPromises = payments.map(payment => {
      return new Promise((resolve, reject) => {
        db.run(`INSERT INTO payments (order_id, payment_method, amount, status, change_amount, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          [orderId, payment.payment_method, payment.amount, 'completed', changeAmount, req.tenantId],
          function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
          }
        );
      });
    });

    Promise.all(paymentPromises).then(() => {
      // Update order status to completed
      db.run(`UPDATE orders SET status = 'completed' WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], () => {
        // Release table if dine-in order
        db.get(`SELECT table_id, order_type FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
          if (!err && order && order.table_id && order.order_type === 'dine_in') {
            db.run(`UPDATE restaurant_tables SET status = 'cleaning', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [order.table_id, req.tenantId]);
            db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND order_id = ? AND closed_at IS NULL AND tenant_id = ?`, [order.table_id, orderId, req.tenantId]);
            emitUpdate('tables:updated', null);
          }
        });

        emitUpdate('order:payment-processed', { orderId, totalPaid, changeAmount });
        emitUpdate('orders:updated', null);

        res.json({
          message: 'Payment processed successfully',
          total_paid: totalPaid,
          change_amount: changeAmount
        });
      });
    }).catch(err => {
      res.status(500).json({ error: err.message });
    });
  });
});

// Get payment history for an order
router.get('/api/orders/:id/payments', (req, res) => {
  const orderId = req.params.id;

  db.all(`SELECT * FROM payments WHERE order_id = ? AND tenant_id = ? ORDER BY created_at DESC`, [orderId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get all payments
router.get('/api/payments', (req, res) => {
  const { startDate, endDate, method } = req.query;
  let query = `SELECT p.*, o.order_number, o.total_amount as order_total
               FROM payments p
               INNER JOIN orders o ON p.order_id = o.id
               WHERE p.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(p.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(p.created_at) <= ?`;
    params.push(endDate);
  }
  if (method) {
    query += ` AND p.payment_method = ?`;
    params.push(method);
  }

  query += ` ORDER BY p.created_at DESC LIMIT 100`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// ==================== DISCOUNTS API ====================

// Get all discounts
router.get('/api/discounts', authenticateToken, (req, res) => {
  const { active_only } = req.query;
  let query = `SELECT d.*, u.username as created_by_name 
               FROM discounts d 
               LEFT JOIN users u ON d.created_by = u.id 
               WHERE d.tenant_id = ?`;
  const params = [req.tenantId];

  if (active_only === 'true') {
    query += ` AND d.is_active = 1 AND (d.start_date IS NULL OR d.start_date <= CURRENT_TIMESTAMP) AND (d.end_date IS NULL OR d.end_date >= CURRENT_TIMESTAMP)`;
  }

  query += ` ORDER BY d.created_at DESC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get single discount
router.get('/api/discounts/:id', authenticateToken, (req, res) => {
  db.get(`SELECT d.*, u.username as created_by_name 
          FROM discounts d 
          LEFT JOIN users u ON d.created_by = u.id 
          WHERE d.id = ? AND d.tenant_id = ?`, [req.params.id, req.tenantId], (err, discount) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!discount) {
      return res.status(404).json({ error: 'Discount not found' });
    }
    res.json(discount);
  });
});

// Create discount
router.post('/api/discounts', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  const { name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, start_date, end_date } = req.body;
  const userId = req.user?.id;

  if (!name || !type || value === undefined) {
    return res.status(400).json({ error: 'Name, type, and value are required' });
  }

  if (type !== 'percentage' && type !== 'fixed') {
    return res.status(400).json({ error: 'Type must be "percentage" or "fixed"' });
  }

  db.run(`INSERT INTO discounts (name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, start_date, end_date, created_by, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, code || null, type, value, applies_to || 'order', min_order_amount || 0, max_discount_amount || null, is_active !== undefined ? is_active : 1, start_date || null, end_date || null, userId, req.tenantId],
    function(err) {
      if (err) {
        if (err.message.includes('UNIQUE constraint')) {
          return res.status(400).json({ error: 'Discount code already exists' });
        }
        return res.status(500).json({ error: err.message });
      }

      // Log activity
      db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
        [userId, 'discount_created', `Created discount: ${name}`, req.tenantId]);

      res.status(201).json({ id: this.lastID, message: 'Discount created successfully' });
    }
  );
});

// Update discount
router.put('/api/discounts/:id', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  const { name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, start_date, end_date } = req.body;

  db.get(`SELECT * FROM discounts WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, discount) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!discount) return res.status(404).json({ error: 'Discount not found' });

    db.run(`UPDATE discounts 
            SET name = ?, code = ?, type = ?, value = ?, applies_to = ?, min_order_amount = ?, max_discount_amount = ?, is_active = ?, start_date = ?, end_date = ?
            WHERE id = ? AND tenant_id = ?`,
      [name || discount.name, code !== undefined ? code : discount.code, type || discount.type, value !== undefined ? value : discount.value, applies_to || discount.applies_to, min_order_amount !== undefined ? min_order_amount : discount.min_order_amount, max_discount_amount !== undefined ? max_discount_amount : discount.max_discount_amount, is_active !== undefined ? is_active : discount.is_active, start_date !== undefined ? start_date : discount.start_date, end_date !== undefined ? end_date : discount.end_date, req.params.id, req.tenantId],
      function(err) {
        if (err) {
          if (err.message.includes('UNIQUE constraint')) {
            return res.status(400).json({ error: 'Discount code already exists' });
          }
          return res.status(500).json({ error: err.message });
        }

        // Log activity
        db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
          [req.user?.id, 'discount_updated', `Updated discount: ${name || discount.name}`, req.tenantId]);

        res.json({ message: 'Discount updated successfully' });
      }
    );
  });
});

// Delete discount
router.delete('/api/discounts/:id', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  db.run(`DELETE FROM discounts WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Discount not found' });
    }

    // Log activity
    db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
      [req.user?.id, 'discount_deleted', `Deleted discount ID: ${req.params.id}`, req.tenantId]);

    res.json({ message: 'Discount deleted successfully' });
  });
});

// ==================== REFUNDS API ====================

// Process refund
router.post('/api/orders/:id/refund', authenticateToken, requirePermission('pos.refund'), (req, res) => {
  const orderId = req.params.id;
  const { refund_type, items, reason, payment_method } = req.body;
  const userId = req.user?.id;

  if (!refund_type || !reason) {
    return res.status(400).json({ error: 'Refund type and reason are required' });
  }

  if (refund_type !== 'full' && refund_type !== 'partial') {
    return res.status(400).json({ error: 'Refund type must be "full" or "partial"' });
  }

  if (refund_type === 'partial' && (!items || items.length === 0)) {
    return res.status(400).json({ error: 'Items are required for partial refund' });
  }

  // Get order
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status !== 'completed') {
      return res.status(400).json({ error: 'Can only refund completed orders' });
    }

    let refundAmount = 0;
    let itemsToRefund = [];

    if (refund_type === 'full') {
      refundAmount = parseFloat(order.total_amount);
      // Get all order items
      db.all(`SELECT * FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, allItems) => {
        if (err) return res.status(500).json({ error: err.message });
        itemsToRefund = allItems.map(item => ({ order_item_id: item.id, quantity: item.quantity, amount: item.price * item.quantity }));
        processRefund();
      });
    } else {
      // Partial refund - calculate from selected items
      const itemIds = items.map(i => i.order_item_id);
      db.all(`SELECT * FROM order_items WHERE id IN (${itemIds.map(() => '?').join(',')}) AND order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [...itemIds, orderId, req.tenantId], (err, selectedItems) => {
        if (err) return res.status(500).json({ error: err.message });
        
        items.forEach(item => {
          const orderItem = selectedItems.find(oi => oi.id === item.order_item_id);
          if (orderItem) {
            const qty = Math.min(item.quantity || orderItem.quantity, orderItem.quantity);
            const amount = (orderItem.price * qty);
            itemsToRefund.push({ order_item_id: orderItem.id, quantity: qty, amount });
            refundAmount += amount;
          }
        });
        processRefund();
      });
    }

    function processRefund() {
      // Create refund record
      db.run(`INSERT INTO refunds (order_id, refund_type, amount, reason, payment_method, processed_by, tenant_id)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, refund_type, refundAmount, reason, payment_method || 'original', userId, req.tenantId],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          const refundId = this.lastID;

          // Create refund_items records
          const stmt = db.prepare(`INSERT INTO refund_items (refund_id, order_item_id, quantity, amount, tenant_id) VALUES (?, ?, ?, ?, ?)`);
          itemsToRefund.forEach(item => {
            stmt.run([refundId, item.order_item_id, item.quantity, item.amount, req.tenantId]);
          });
          stmt.finalize();

          // Reverse stock for refunded items
          itemsToRefund.forEach(refundItem => {
            db.get(`SELECT oi.menu_item_id, oi.quantity FROM order_items oi WHERE oi.id = ? AND oi.tenant_id = ?`, [refundItem.order_item_id, req.tenantId], (err, orderItem) => {
              if (err || !orderItem) return;

              db.all(`SELECT s.id as stock_id, mii.quantity_required
                      FROM stock s
                      INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                      WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [orderItem.menu_item_id, req.tenantId], (err, ingredients) => {
                if (!err && ingredients) {
                  ingredients.forEach(ing => {
                    const restoreQty = ing.quantity_required * refundItem.quantity;
                    db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [ing.stock_id, req.tenantId], (err, stockItem) => {
                      if (err || !stockItem) return;
                      const qBefore = stockItem.quantity;
                      const qAfter = qBefore + restoreQty;
                      db.run(`UPDATE stock SET quantity = quantity + ? WHERE id = ? AND tenant_id = ?`, [restoreQty, ing.stock_id, req.tenantId]);
                      db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes, tenant_id)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [ing.stock_id, restoreQty, qBefore, qAfter, 'refund', orderId, stockItem.cost_per_unit || 0, `Refund for order ${order.order_number}`, req.tenantId]);
                    });
                  });
                }
              });
            });
          });

          // Update order status if full refund
          if (refund_type === 'full') {
            db.run(`UPDATE orders SET status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId]);
          }

          // Log activity
          db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
            [userId, 'refund_processed', `Processed ${refund_type} refund of $${refundAmount.toFixed(2)} for order ${order.order_number}`, req.tenantId]);

          emitUpdate('orders:updated', null);
          res.json({ 
            message: 'Refund processed successfully', 
            refund_id: refundId,
            refund_amount: refundAmount,
            refund_type: refund_type
          });
        }
      );
    }
  });
});

// Get all refunds
router.get('/api/refunds', authenticateToken, requirePermission('pos.refund'), (req, res) => {
  const { startDate, endDate, order_id } = req.query;
  let query = `SELECT r.*, o.order_number, u.username as processed_by_name
               FROM refunds r
               INNER JOIN orders o ON r.order_id = o.id
               LEFT JOIN users u ON r.processed_by = u.id
               WHERE r.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(r.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(r.created_at) <= ?`;
    params.push(endDate);
  }
  if (order_id) {
    query += ` AND r.order_id = ?`;
    params.push(order_id);
  }

  query += ` ORDER BY r.created_at DESC LIMIT 100`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get refunds for specific order
router.get('/api/orders/:id/refunds', authenticateToken, (req, res) => {
  const orderId = req.params.id;

  db.all(`SELECT r.*, u.username as processed_by_name
          FROM refunds r
          LEFT JOIN users u ON r.processed_by = u.id
          WHERE r.order_id = ? AND r.tenant_id = ?
          ORDER BY r.created_at DESC`, [orderId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    // Get refund items for each refund
    const refundPromises = rows.map(refund => {
      return new Promise((resolve) => {
        db.all(`SELECT ri.*, oi.menu_item_id, mi.name as menu_item_name
                FROM refund_items ri
                INNER JOIN order_items oi ON ri.order_item_id = oi.id
                INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
                WHERE ri.refund_id = ? AND ri.tenant_id = ?`, [refund.id, req.tenantId], (err, items) => {
          resolve({ ...refund, items: items || [] });
        });
      });
    });

    Promise.all(refundPromises).then(refundsWithItems => {
      res.json(refundsWithItems);
    });
  });
});

// ==================== SHIFTS API ====================

// Open shift
router.post('/api/shifts/open', authenticateToken, (req, res) => {
  const { opening_float } = req.body;
  const userId = req.user?.id;

  if (opening_float === undefined || opening_float < 0) {
    return res.status(400).json({ error: 'Opening float amount is required and must be >= 0' });
  }

  // Check if user has an open shift
  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, existingShift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (existingShift) {
      return res.status(400).json({ error: 'You already have an open shift' });
    }

    db.run(`INSERT INTO shifts (user_id, opening_float, status, tenant_id) VALUES (?, ?, 'open', ?)`,
      [userId, opening_float, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        db.get(`SELECT * FROM shifts WHERE id = ?`, [this.lastID], (err, shift) => {
          if (err) return res.status(500).json({ error: err.message });
          emitUpdate('shift:opened', shift);
          res.status(201).json(shift);
        });
      }
    );
  });
});

// Close shift
router.post('/api/shifts/close', authenticateToken, (req, res) => {
  const { closing_cash, notes } = req.body;
  const userId = req.user?.id;

  if (closing_cash === undefined || closing_cash < 0) {
    return res.status(400).json({ error: 'Closing cash amount is required and must be >= 0' });
  }

  // Get current open shift
  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) return res.status(404).json({ error: 'No open shift found' });

    // Calculate expected cash: opening_float + cash payments - cash out movements
    db.all(`SELECT p.amount FROM payments p
            INNER JOIN orders o ON p.order_id = o.id
            WHERE p.payment_method = 'cash' 
            AND p.created_at >= ? 
            AND o.status = 'completed'
            AND p.tenant_id = ?`, [shift.opened_at, req.tenantId], (err, cashPayments) => {
      if (err) return res.status(500).json({ error: err.message });

      const totalCashPayments = (cashPayments || []).reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);

      db.all(`SELECT amount FROM cash_movements 
              WHERE shift_id = ? AND type IN ('cash_out', 'tip_out', 'petty_cash')`, [shift.id], (err, cashOuts) => {
        if (err) return res.status(500).json({ error: err.message });

        const totalCashOuts = (cashOuts || []).reduce((sum, m) => sum + parseFloat(m.amount || 0), 0);
        const expectedCash = shift.opening_float + totalCashPayments - totalCashOuts;
        const cashDifference = parseFloat(closing_cash) - expectedCash;

        db.run(`UPDATE shifts 
                SET closed_at = CURRENT_TIMESTAMP, 
                    closing_cash = ?, 
                    expected_cash = ?, 
                    cash_difference = ?, 
                    notes = ?, 
                    status = 'closed' 
                WHERE id = ?`,
          [closing_cash, expectedCash, cashDifference, notes || null, shift.id],
          function(err) {
            if (err) return res.status(500).json({ error: err.message });

            db.get(`SELECT * FROM shifts WHERE id = ?`, [shift.id], (err, closedShift) => {
              if (err) return res.status(500).json({ error: err.message });
              emitUpdate('shift:closed', closedShift);
              res.json(closedShift);
            });
          }
        );
      });
    });
  });
});

// Get current open shift
router.get('/api/shifts/current', authenticateToken, (req, res) => {
  const userId = req.user?.id;

  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) {
      return res.json(null);
    }

    // Get cash movements
    db.all(`SELECT cm.*, u.username as user_name 
            FROM cash_movements cm
            LEFT JOIN users u ON cm.user_id = u.id
            WHERE cm.shift_id = ?
            ORDER BY cm.created_at DESC`, [shift.id], (err, movements) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...shift, movements: movements || [] });
    });
  });
});

// Record cash movement
router.post('/api/shifts/current/cash-movement', authenticateToken, (req, res) => {
  const { type, amount, reason } = req.body;
  const userId = req.user?.id;

  if (!type || !amount) {
    return res.status(400).json({ error: 'Type and amount are required' });
  }

  const validTypes = ['cash_in', 'cash_out', 'tip_out', 'petty_cash'];
  if (!validTypes.includes(type)) {
    return res.status(400).json({ error: `Type must be one of: ${validTypes.join(', ')}` });
  }

  // Get current open shift
  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) return res.status(404).json({ error: 'No open shift found' });

    db.run(`INSERT INTO cash_movements (shift_id, type, amount, reason, user_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [shift.id, type, amount, reason || null, userId, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        db.get(`SELECT cm.*, u.username as user_name 
                FROM cash_movements cm
                LEFT JOIN users u ON cm.user_id = u.id
                WHERE cm.id = ?`, [this.lastID], (err, movement) => {
          if (err) return res.status(500).json({ error: err.message });
          emitUpdate('shift:movement', movement);
          res.status(201).json(movement);
        });
      }
    );
  });
});

// Get shift report (X or Z report)
router.get('/api/shifts/:id/report', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { type } = req.query; // 'x' or 'z'

  db.get(`SELECT * FROM shifts WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) return res.status(404).json({ error: 'Shift not found' });

    // Get all orders during shift
    const startTime = shift.opened_at;
    const endTime = shift.closed_at || new Date().toISOString();

    db.all(`SELECT o.*, COUNT(oi.id) as item_count
            FROM orders o
            LEFT JOIN order_items oi ON o.id = oi.order_id AND oi.voided_at IS NULL
            WHERE o.created_at >= ? AND o.created_at <= ? AND o.tenant_id = ?
            GROUP BY o.id
            ORDER BY o.created_at`, [startTime, endTime, req.tenantId], (err, orders) => {
      if (err) return res.status(500).json({ error: err.message });

      // Get payments
      db.all(`SELECT p.*, o.order_number
              FROM payments p
              INNER JOIN orders o ON p.order_id = o.id
              WHERE p.created_at >= ? AND p.created_at <= ? AND p.tenant_id = ?`, [startTime, endTime, req.tenantId], (err, payments) => {
        if (err) return res.status(500).json({ error: err.message });

        // Get cash movements
        db.all(`SELECT * FROM cash_movements WHERE shift_id = ?`, [id], (err, movements) => {
          if (err) return res.status(500).json({ error: err.message });

          const totalSales = orders.reduce((sum, o) => sum + parseFloat(o.total_amount || 0), 0);
          const totalOrders = orders.length;
          const paymentsByMethod = {};
          (payments || []).forEach(p => {
            paymentsByMethod[p.payment_method] = (paymentsByMethod[p.payment_method] || 0) + parseFloat(p.amount || 0);
          });

          const report = {
            shift,
            summary: {
              total_sales: totalSales,
              total_orders: totalOrders,
              payments_by_method: paymentsByMethod,
              opening_float: shift.opening_float,
              expected_cash: shift.expected_cash,
              closing_cash: shift.closing_cash,
              cash_difference: shift.cash_difference
            },
            orders: orders || [],
            payments: payments || [],
            cash_movements: movements || []
          };

          // If Z report, close the shift if not already closed
          if (type === 'z' && shift.status === 'open') {
            report.note = 'Z report generated. Shift must be closed separately.';
          }

          res.json(report);
        });
      });
    });
  });
});

// Get shift history
router.get('/api/shifts', authenticateToken, (req, res) => {
  const { user_id, status, limit } = req.query;
  let query = `SELECT s.*, u.username as user_name 
               FROM shifts s
               LEFT JOIN users u ON s.user_id = u.id
               WHERE s.tenant_id = ?`;
  const params = [req.tenantId];

  if (user_id) {
    query += ` AND s.user_id = ?`;
    params.push(user_id);
  }
  if (status) {
    query += ` AND s.status = ?`;
    params.push(status);
  }

  query += ` ORDER BY s.opened_at DESC LIMIT ?`;
  params.push(parseInt(limit) || 50);

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

  return router;
};
