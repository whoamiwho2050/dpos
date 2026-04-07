const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');

module.exports = (db, { authenticateToken, requirePermission, emitUpdate }) => {

  const requireTenant = (req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({
        error: 'Tenant context required',
        message: 'Send X-Tenant-ID header or use your restaurant subdomain.',
      });
    }
    req.tenantId = tid;
    next();
  };
  router.use(skipTenantRouterIfSaaS);
  router.use(requireTenant);

// ==================== TABLE TRANSFER API ====================

// Transfer order to different table
router.post('/api/orders/:id/transfer', authenticateToken, requirePermission('tables.transfer'), (req, res) => {
  const orderId = req.params.id;
  const { to_table_id, reason } = req.body;
  const userId = req.user?.id;

  if (!to_table_id) {
    return res.status(400).json({ error: 'Target table ID is required' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!order.table_id) return res.status(400).json({ error: 'Order is not a dine-in order' });

    db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [to_table_id, req.tenantId], (err, targetTable) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!targetTable) return res.status(404).json({ error: 'Target table not found' });
      if (targetTable.status === 'occupied' && targetTable.current_order_id !== orderId) {
        return res.status(400).json({ error: 'Target table is already occupied' });
      }

      const fromTableId = order.table_id;

      // Update order
      db.run(`UPDATE orders SET table_id = ?, transferred_from_table_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
        [to_table_id, fromTableId, orderId, req.tenantId], (err) => {
          if (err) return res.status(500).json({ error: err.message });

          // Update table sessions
          db.run(`UPDATE table_sessions SET table_id = ? WHERE order_id = ? AND closed_at IS NULL AND tenant_id = ?`, [to_table_id, orderId, req.tenantId]);

          // Update table statuses
          db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0 WHERE id = ? AND tenant_id = ?`, [fromTableId, req.tenantId]);
          db.run(`UPDATE restaurant_tables SET status = 'occupied', current_order_id = ? WHERE id = ? AND tenant_id = ?`, [orderId, to_table_id, req.tenantId]);

          // Log transfer
          db.run(`INSERT INTO table_transfers (order_id, from_table_id, to_table_id, transferred_by, reason, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?)`,
            [orderId, fromTableId, to_table_id, userId, reason || null, req.tenantId]);

          emitUpdate('tables:updated', null);
          emitUpdate('orders:updated', null);
          res.json({ message: 'Order transferred successfully' });
        }
      );
    });
  });
});

// Merge two orders
router.post('/api/orders/:id/merge', authenticateToken, requirePermission('tables.transfer'), (req, res) => {
  const primaryOrderId = req.params.id;
  const { source_order_id } = req.body;
  const userId = req.user?.id;

  if (!source_order_id) {
    return res.status(400).json({ error: 'Source order ID is required' });
  }

  if (primaryOrderId === source_order_id) {
    return res.status(400).json({ error: 'Cannot merge order with itself' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [primaryOrderId, req.tenantId], (err, primaryOrder) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!primaryOrder) return res.status(404).json({ error: 'Primary order not found' });

    db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [source_order_id, req.tenantId], (err, sourceOrder) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!sourceOrder) return res.status(404).json({ error: 'Source order not found' });
      if (sourceOrder.status === 'completed' || sourceOrder.status === 'cancelled') {
        return res.status(400).json({ error: 'Cannot merge completed or cancelled orders' });
      }

      // Get source order items
      db.all(`SELECT * FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [source_order_id, req.tenantId], (err, sourceItems) => {
        if (err) return res.status(500).json({ error: err.message });

        // Move items to primary order
        db.run(`UPDATE order_items SET order_id = ? WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [primaryOrderId, source_order_id, req.tenantId], (err) => {
          if (err) return res.status(500).json({ error: err.message });

          // Recalculate primary order totals
          db.get(`SELECT SUM(price * quantity) as total FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [primaryOrderId, req.tenantId], (err, row) => {
            if (err) return res.status(500).json({ error: err.message });

            // Update primary order with merged totals (simplified - should use calculateOrderTotals)
            const newTotal = (parseFloat(primaryOrder.total_amount) || 0) + (parseFloat(sourceOrder.total_amount) || 0);
            db.run(`UPDATE orders SET 
                    total_amount = ?,
                    subtotal = COALESCE(subtotal, 0) + COALESCE((SELECT subtotal FROM orders WHERE id = ? AND tenant_id = ?), 0),
                    merged_with_order_id = ?,
                    updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND tenant_id = ?`,
              [newTotal, source_order_id, req.tenantId, source_order_id, primaryOrderId, req.tenantId], (err) => {
                if (err) return res.status(500).json({ error: err.message });

                // Close source order
                db.run(`UPDATE orders SET status = 'cancelled', cancel_reason = 'Merged into order ' || ?, cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ? WHERE id = ? AND tenant_id = ?`,
                  [primaryOrder.order_number, userId, source_order_id, req.tenantId], (err) => {
                    if (err) return res.status(500).json({ error: err.message });

                    emitUpdate('orders:updated', null);
                    res.json({ message: 'Orders merged successfully' });
                  }
                );
              }
            );
          });
        });
      });
    });
  });
});

// ==================== WAITLIST API ====================

// Add to waitlist
router.post('/api/waitlist', authenticateToken, (req, res) => {
  const { customer_name, customer_phone, party_size, notes } = req.body;

  if (!customer_name || !party_size) {
    return res.status(400).json({ error: 'Customer name and party size are required' });
  }

  // Calculate estimated wait (simplified - count available tables)
  db.all(`SELECT COUNT(*) as available_count FROM restaurant_tables WHERE status = 'available' AND tenant_id = ?`, [req.tenantId], (err, result) => {
    const availableTables = result[0]?.available_count || 0;
    const estimatedWait = availableTables > 0 ? 0 : 30; // 30 min if no tables available

    db.run(`INSERT INTO waitlist (customer_name, customer_phone, party_size, estimated_wait, notes, tenant_id)
            VALUES (?, ?, ?, ?, ?, ?)`,
      [customer_name, customer_phone || null, party_size, estimatedWait, notes || null, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID, estimated_wait: estimatedWait });
      }
    );
  });
});

// Get waitlist
router.get('/api/waitlist', authenticateToken, (req, res) => {
  const { status } = req.query;
  let query = `SELECT * FROM waitlist WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (status) {
    query += ` AND status = ?`;
    params.push(status);
  } else {
    query += ` AND status = 'waiting'`;
  }

  query += ` ORDER BY added_at ASC`;

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Mark as seated
router.put('/api/waitlist/:id/seat', authenticateToken, (req, res) => {
  db.run(`UPDATE waitlist SET status = 'seated', seated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Waitlist entry not found' });
      res.json({ message: 'Marked as seated' });
    }
  );
});

// ==================== TABLE MANAGEMENT API ====================

// --- Areas CRUD ---
router.get('/api/areas', (req, res) => {
  db.all(`SELECT ra.*, (SELECT COUNT(*) FROM restaurant_tables WHERE area_id = ra.id AND tenant_id = ?) as table_count
    FROM restaurant_areas ra WHERE ra.tenant_id = ? ORDER BY ra.display_order`, [req.tenantId, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

router.post('/api/areas', (req, res) => {
  const { name, display_order, is_active } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  db.run(`INSERT INTO restaurant_areas (name, display_order, is_active, tenant_id) VALUES (?, ?, ?, ?)`,
    [name, display_order || 0, is_active !== undefined ? is_active : 1, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.status(201).json({ id: this.lastID, message: 'Area created' });
  });
});

router.put('/api/areas/:id', (req, res) => {
  const { name, display_order, is_active } = req.body;
  db.run(`UPDATE restaurant_areas SET name = ?, display_order = ?, is_active = ? WHERE id = ? AND tenant_id = ?`,
    [name, display_order, is_active, req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Area updated' });
  });
});

router.delete('/api/areas/:id', (req, res) => {
  db.run(`DELETE FROM restaurant_areas WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Area deleted' });
  });
});

// --- Tables CRUD ---
router.get('/api/tables', (req, res) => {
  const { area_id, status } = req.query;
  // One row per table: join only the latest *open* session (multiple open sessions would duplicate rows)
  let query = `SELECT rt.*, ra.name as area_name, o.order_number, o.total_amount as order_total, o.created_at as order_created_at,
    (SELECT COUNT(*) FROM order_items WHERE order_id = rt.current_order_id AND voided_at IS NULL AND tenant_id = ?) as order_item_count,
    ts.seated_at, ts.opened_at as session_opened_at
    FROM restaurant_tables rt
    LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
    LEFT JOIN orders o ON rt.current_order_id = o.id
    LEFT JOIN (
      SELECT ts1.*
      FROM table_sessions ts1
      INNER JOIN (
        SELECT table_id, MAX(id) AS max_sess_id
        FROM table_sessions
        WHERE closed_at IS NULL
        GROUP BY table_id
      ) open_one ON open_one.max_sess_id = ts1.id
    ) ts ON ts.table_id = rt.id
    WHERE rt.tenant_id = ?`;
  const params = [req.tenantId, req.tenantId];
  if (area_id) { query += ` AND rt.area_id = ?`; params.push(area_id); }
  if (status) { query += ` AND rt.status = ?`; params.push(status); }
  query += ` ORDER BY ra.display_order, rt.table_number`;
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });

    // For occupied tables, fetch course progress
    const occupiedTables = (rows || []).filter(r => r.status === 'occupied' && r.current_order_id);
    if (occupiedTables.length === 0) return res.json(rows || []);

    let processed = 0;
    occupiedTables.forEach(table => {
      db.all(`SELECT oc.status, c.name as course_name, oc.fired_at, oc.ready_at, oc.served_at
              FROM order_courses oc
              INNER JOIN courses c ON oc.course_id = c.id
              WHERE oc.order_id = ? AND oc.tenant_id = ?
              ORDER BY c.display_order`, [table.current_order_id, req.tenantId], (err, courses) => {
        table.courses = courses || [];
        processed++;
        if (processed === occupiedTables.length) {
          res.json(rows || []);
        }
      });
    });
  });
});

router.get('/api/tables/:id', (req, res) => {
  db.get(`SELECT rt.*, ra.name as area_name, o.order_number, o.total_amount as order_total, o.status as order_status, o.created_at as order_created_at
    FROM restaurant_tables rt
    LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
    LEFT JOIN orders o ON rt.current_order_id = o.id
    WHERE rt.id = ? AND rt.tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Table not found' });
    res.json(row);
  });
});

router.post('/api/tables', (req, res) => {
  const { area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active } = req.body;
  if (!table_number) return res.status(400).json({ error: 'Table number is required' });
  db.run(`INSERT INTO restaurant_tables (area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [area_id, table_number, capacity || 4, shape || 'square', pos_x || 0, pos_y || 0, width || 80, height || 80, is_active !== undefined ? is_active : 1, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.status(201).json({ id: this.lastID, message: 'Table created' });
  });
});

router.put('/api/tables/:id', (req, res) => {
  const { area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active } = req.body;
  db.run(`UPDATE restaurant_tables SET area_id = ?, table_number = ?, capacity = ?, shape = ?, pos_x = ?, pos_y = ?, width = ?, height = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active, req.params.id, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Table updated' });
  });
});

router.delete('/api/tables/:id', (req, res) => {
  db.run(`DELETE FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Table deleted' });
  });
});

// Update table status
router.put('/api/tables/:id/status', (req, res) => {
  const { status } = req.body;
  const validStatuses = ['available', 'occupied', 'reserved', 'cleaning', 'blocked'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });

  const updates = { status };
  if (status === 'available') {
    updates.current_order_id = null;
    updates.current_covers = 0;
  }

  db.run(`UPDATE restaurant_tables SET status = ?, current_order_id = CASE WHEN ? = 'available' THEN NULL ELSE current_order_id END, current_covers = CASE WHEN ? = 'available' THEN 0 ELSE current_covers END, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [status, status, status, req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    emitUpdate('table:status-changed', { id: parseInt(req.params.id), status });
    res.json({ message: 'Table status updated' });
  });
});

// Open table - start a session
router.post('/api/tables/:id/open', (req, res) => {
  const { covers } = req.body;
  const tableId = req.params.id;
  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });
    if (table.status === 'occupied') return res.status(400).json({ error: 'Table is already occupied' });

    db.run(`UPDATE restaurant_tables SET status = 'occupied', current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
      [covers || 0, tableId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });

      db.run(`INSERT INTO table_sessions (table_id, covers, seated_at, tenant_id) VALUES (?, ?, CURRENT_TIMESTAMP, ?)`, [tableId, covers || 0, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        emitUpdate('tables:updated', null);
        emitUpdate('table:status-changed', { id: parseInt(tableId), status: 'occupied' });
        res.json({ message: 'Table opened', session_id: this.lastID });
      });
    });
  });
});

// Close table - end session, release table
router.post('/api/tables/:id/close', (req, res) => {
  const tableId = req.params.id;
  db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND closed_at IS NULL AND tenant_id = ?`,
    [tableId, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });

    db.run(`UPDATE restaurant_tables SET status = 'cleaning', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
      [tableId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      emitUpdate('tables:updated', null);
      emitUpdate('table:status-changed', { id: parseInt(tableId), status: 'cleaning' });
      res.json({ message: 'Table closed' });
    });
  });
});

// Transfer order from one table to another
router.post('/api/tables/:id/transfer', (req, res) => {
  const fromTableId = req.params.id;
  const { to_table_id } = req.body;
  if (!to_table_id) return res.status(400).json({ error: 'Destination table is required' });

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [fromTableId, req.tenantId], (err, fromTable) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!fromTable) return res.status(404).json({ error: 'Source table not found' });
    if (!fromTable.current_order_id) return res.status(400).json({ error: 'No active order on source table' });

    db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [to_table_id, req.tenantId], (err, toTable) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!toTable) return res.status(404).json({ error: 'Destination table not found' });
      if (toTable.status === 'occupied') return res.status(400).json({ error: 'Destination table is occupied' });

      const orderId = fromTable.current_order_id;
      const covers = fromTable.current_covers;

      // Move order to new table
      db.run(`UPDATE orders SET table_id = ? WHERE id = ? AND tenant_id = ?`, [to_table_id, orderId, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Update destination table
        db.run(`UPDATE restaurant_tables SET status = 'occupied', current_order_id = ?, current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
          [orderId, covers, to_table_id, req.tenantId], function(err) {
          if (err) return res.status(500).json({ error: err.message });

          // Release source table
          db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
            [fromTableId, req.tenantId], function(err) {
            if (err) return res.status(500).json({ error: err.message });

            // Update session
            db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND closed_at IS NULL AND tenant_id = ?`, [fromTableId, req.tenantId]);
            db.run(`INSERT INTO table_sessions (table_id, order_id, covers, tenant_id) VALUES (?, ?, ?, ?)`, [to_table_id, orderId, covers, req.tenantId]);

            emitUpdate('tables:updated', null);
            res.json({ message: 'Order transferred' });
          });
        });
      });
    });
  });
});

// Merge tables - combine orders from two tables
router.post('/api/tables/:id/merge', (req, res) => {
  const primaryTableId = req.params.id;
  const { merge_table_id } = req.body;
  if (!merge_table_id) return res.status(400).json({ error: 'Merge table is required' });

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [primaryTableId, req.tenantId], (err, primaryTable) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!primaryTable || !primaryTable.current_order_id) return res.status(400).json({ error: 'Primary table has no order' });

    db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [merge_table_id, req.tenantId], (err, mergeTable) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!mergeTable || !mergeTable.current_order_id) return res.status(400).json({ error: 'Merge table has no order' });

      const primaryOrderId = primaryTable.current_order_id;
      const mergeOrderId = mergeTable.current_order_id;

      // Move all items from merge order to primary order
      db.run(`UPDATE order_items SET order_id = ? WHERE order_id = ? AND tenant_id = ?`, [primaryOrderId, mergeOrderId, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Recalculate primary order total
        db.get(`SELECT SUM(price * quantity) as total FROM order_items WHERE order_id = ? AND tenant_id = ?`, [primaryOrderId, req.tenantId], (err, row) => {
          if (err) return res.status(500).json({ error: err.message });
          const newTotal = row?.total || 0;

          db.run(`UPDATE orders SET total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [newTotal, primaryOrderId, req.tenantId]);

          // Cancel the merged order
          db.run(`UPDATE orders SET status = 'cancelled' WHERE id = ? AND tenant_id = ?`, [mergeOrderId, req.tenantId]);

          // Update covers
          const totalCovers = (primaryTable.current_covers || 0) + (mergeTable.current_covers || 0);
          db.run(`UPDATE restaurant_tables SET current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [totalCovers, primaryTableId, req.tenantId]);

          // Release merge table
          db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [merge_table_id, req.tenantId]);
          db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND closed_at IS NULL AND tenant_id = ?`, [merge_table_id, req.tenantId]);

          emitUpdate('tables:updated', null);
          res.json({ message: 'Tables merged', new_total: newTotal, total_covers: totalCovers });
        });
      });
    });
  });
});

// ==================== RESERVATIONS API ====================

router.get('/api/reservations', (req, res) => {
  const { date, status, upcoming } = req.query;
  let query = `SELECT r.*, rt.table_number, ra.name as area_name
    FROM reservations r
    LEFT JOIN restaurant_tables rt ON r.table_id = rt.id
    LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
    WHERE r.tenant_id = ?`;
  const params = [req.tenantId];
  if (date) { query += ` AND r.reservation_date = ?`; params.push(date); }
  if (status) { query += ` AND r.status = ?`; params.push(status); }
  if (upcoming === 'true') {
    query += ` AND (r.reservation_date > date('now') OR (r.reservation_date = date('now') AND r.reservation_time >= time('now')))`;
    query += ` AND r.status IN ('confirmed', 'seated')`;
  }
  query += ` ORDER BY r.reservation_date, r.reservation_time`;
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

router.post('/api/reservations', (req, res) => {
  const { table_id, customer_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes } = req.body;
  if (!customer_name || !reservation_date || !reservation_time) {
    return res.status(400).json({ error: 'Name, date, and time are required' });
  }

  db.run(`INSERT INTO reservations (table_id, customer_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [table_id || null, customer_id || null, customer_name, customer_phone, party_size || 2, reservation_date, reservation_time, duration_minutes || 90, notes, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });

    // If table assigned, mark as reserved
    if (table_id) {
      db.run(`UPDATE restaurant_tables SET status = 'reserved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'available' AND tenant_id = ?`, [table_id, req.tenantId]);
    }
    emitUpdate('reservations:updated', null);
    emitUpdate('tables:updated', null);
    res.status(201).json({ id: this.lastID, message: 'Reservation created' });
  });
});

router.put('/api/reservations/:id', (req, res) => {
  const { table_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes } = req.body;
  db.run(`UPDATE reservations SET table_id = ?, customer_name = ?, customer_phone = ?, party_size = ?, reservation_date = ?, reservation_time = ?, duration_minutes = ?, notes = ? WHERE id = ? AND tenant_id = ?`,
    [table_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes, req.params.id, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('reservations:updated', null);
    res.json({ message: 'Reservation updated' });
  });
});

router.delete('/api/reservations/:id', (req, res) => {
  db.get(`SELECT table_id FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`DELETE FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      // Release table if it was reserved
      if (row?.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'reserved' AND tenant_id = ?`, [row.table_id, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Reservation deleted' });
    });
  });
});

// Seat a reservation
router.post('/api/reservations/:id/seat', (req, res) => {
  db.get(`SELECT * FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, reservation) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!reservation) return res.status(404).json({ error: 'Reservation not found' });

    db.run(`UPDATE reservations SET status = 'seated' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });

      // Open the table
      if (reservation.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'occupied', current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
          [reservation.party_size, reservation.table_id, req.tenantId]);
        db.run(`INSERT INTO table_sessions (table_id, covers, tenant_id) VALUES (?, ?, ?)`, [reservation.table_id, reservation.party_size, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Reservation seated' });
    });
  });
});

// Complete a reservation
router.post('/api/reservations/:id/complete', (req, res) => {
  db.run(`UPDATE reservations SET status = 'completed' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('reservations:updated', null);
    res.json({ message: 'Reservation completed' });
  });
});

// Cancel a reservation
router.post('/api/reservations/:id/cancel', (req, res) => {
  db.get(`SELECT table_id FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`UPDATE reservations SET status = 'cancelled' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (row?.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'reserved' AND tenant_id = ?`, [row.table_id, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Reservation cancelled' });
    });
  });
});

// No-show a reservation
router.post('/api/reservations/:id/no-show', (req, res) => {
  db.get(`SELECT table_id FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`UPDATE reservations SET status = 'no-show' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (row?.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'reserved' AND tenant_id = ?`, [row.table_id, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Marked as no-show' });
    });
  });
});

  return router;
};
