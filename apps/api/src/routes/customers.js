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

// ==================== CUSTOMER MANAGEMENT API ====================

// Get all customers
router.get('/api/customers', (req, res) => {
  const { search } = req.query;
  let query = `SELECT * FROM customers WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (search) {
    query += ` AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)`;
    const searchTerm = `%${search}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  query += ` ORDER BY name ASC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get single customer
router.get('/api/customers/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, customer) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // Get customer orders
    db.all(`SELECT * FROM orders WHERE customer_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 20`, [id, req.tenantId], (err, orders) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ ...customer, orders: orders || [] });
    });
  });
});

// Create customer
router.post('/api/customers', (req, res) => {
  const { name, phone, email, address } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO customers (name, phone, email, address, tenant_id)
          VALUES (?, ?, ?, ?, ?)`,
    [name, phone || null, email || null, address || null, req.tenantId],
    function(err) {
      if (err) {
        if (err.message.includes('UNIQUE constraint')) {
          return res.status(400).json({ error: 'Phone number already exists' });
        }
        return res.status(500).json({ error: err.message });
      }

      // Emit real-time update
      db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [this.lastID, req.tenantId], (err, customer) => {
        if (!err && customer) {
          emitUpdate('customer:created', customer);
        }
      });

      res.status(201).json({ id: this.lastID, message: 'Customer created successfully' });
    }
  );
});

// Update customer
router.put('/api/customers/:id', (req, res) => {
  const id = req.params.id;
  const { name, phone, email, address } = req.body;

  db.run(`UPDATE customers 
          SET name = ?, phone = ?, email = ?, address = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tenant_id = ?`,
    [name, phone, email, address, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Customer not found' });
      }

      // Emit real-time update
      db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, customer) => {
        if (!err && customer) {
          emitUpdate('customer:updated', customer);
        }
      });

      res.json({ message: 'Customer updated successfully' });
    }
  );
});

// Delete customer
router.delete('/api/customers/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    emitUpdate('customer:deleted', { id });
    res.json({ message: 'Customer deleted successfully' });
  });
});

// Search customers
router.get('/api/customers/search/:query', (req, res) => {
  const query = req.params.query;
  const searchTerm = `%${query}%`;

  db.all(`SELECT * FROM customers 
          WHERE tenant_id = ? AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)
          ORDER BY name ASC
          LIMIT 20`,
    [req.tenantId, searchTerm, searchTerm, searchTerm],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    }
  );
});

// ==================== LOYALTY PROGRAM API ====================

// Get loyalty points for customer
router.get('/api/customers/:id/loyalty', (req, res) => {
  const customerId = req.params.id;

  db.get(`SELECT id FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, cust) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!cust) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, points) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!points) {
        // Initialize loyalty account
        db.run(`INSERT INTO loyalty_points (customer_id, tenant_id) VALUES (?, ?)`, [customerId, req.tenantId], function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }
          db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, newPoints) => {
            if (err) {
              return res.status(500).json({ error: err.message });
            }
            res.json(newPoints);
          });
        });
      } else {
        res.json(points);
      }
    });
  });
});

// Get loyalty transaction history
router.get('/api/customers/:id/loyalty/transactions', (req, res) => {
  const customerId = req.params.id;

  db.all(`SELECT * FROM loyalty_transactions 
          WHERE customer_id = ? AND tenant_id = ?
          ORDER BY created_at DESC 
          LIMIT 50`, [customerId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Earn points from order (called after order completion)
router.post('/api/customers/:id/loyalty/earn', (req, res) => {
  const customerId = req.params.id;
  const { orderId, amount, pointsRate } = req.body;

  const pointsToEarn = Math.floor((amount || 0) * (pointsRate || 0.1)); // Default 10% of order value

  if (pointsToEarn <= 0) {
    return res.json({ message: 'No points earned', points: 0 });
  }

  db.get(`SELECT id FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, cust) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!cust) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // Get or create loyalty account
    db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, loyalty) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      if (!loyalty) {
        // Create loyalty account
        db.run(`INSERT INTO loyalty_points (customer_id, points_balance, total_points_earned, tenant_id)
                VALUES (?, ?, ?, ?)`,
          [customerId, pointsToEarn, pointsToEarn, req.tenantId],
          function(err) {
            if (err) {
              return res.status(500).json({ error: err.message });
            }
            // Log transaction
            db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                    VALUES (?, ?, ?, ?, ?, ?)`,
              [customerId, pointsToEarn, 'earned', orderId, `Points earned from order`, req.tenantId]);

            updateTier(customerId, pointsToEarn, req.tenantId);
            res.json({ points_earned: pointsToEarn, new_balance: pointsToEarn });
          }
        );
      } else {
        // Update points
        const newBalance = loyalty.points_balance + pointsToEarn;
        db.run(`UPDATE loyalty_points 
                SET points_balance = ?, total_points_earned = total_points_earned + ?, updated_at = CURRENT_TIMESTAMP
                WHERE customer_id = ? AND tenant_id = ?`,
          [newBalance, pointsToEarn, customerId, req.tenantId],
          function(err) {
            if (err) {
              return res.status(500).json({ error: err.message });
            }
            // Log transaction
            db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                    VALUES (?, ?, ?, ?, ?, ?)`,
              [customerId, pointsToEarn, 'earned', orderId, `Points earned from order`, req.tenantId]);

            updateTier(customerId, newBalance, req.tenantId);
            res.json({ points_earned: pointsToEarn, new_balance: newBalance });
          }
        );
      }
    });
  });
});

// Redeem points
router.post('/api/customers/:id/loyalty/redeem', (req, res) => {
  const customerId = req.params.id;
  const { points, orderId, notes } = req.body;

  if (!points || points <= 0) {
    return res.status(400).json({ error: 'Valid points amount is required' });
  }

  db.get(`SELECT id FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, cust) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!cust) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, loyalty) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!loyalty || loyalty.points_balance < points) {
        return res.status(400).json({ error: 'Insufficient points balance' });
      }

      const newBalance = loyalty.points_balance - points;
      db.run(`UPDATE loyalty_points 
              SET points_balance = ?, updated_at = CURRENT_TIMESTAMP
              WHERE customer_id = ? AND tenant_id = ?`,
        [newBalance, customerId, req.tenantId],
        function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          // Log transaction
          db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?)`,
            [customerId, -points, 'redeemed', orderId || null, notes || 'Points redeemed', req.tenantId]);

          emitUpdate('loyalty:updated', { customerId, newBalance });

          res.json({ 
            message: 'Points redeemed successfully',
            points_redeemed: points,
            new_balance: newBalance
          });
        }
      );
    });
  });
});

// Helper function to update loyalty tier
function updateTier(customerId, totalPoints, tenantId) {
  let tier = 'Bronze';
  if (totalPoints >= 1000) {
    tier = 'Gold';
  } else if (totalPoints >= 500) {
    tier = 'Silver';
  }

  db.run(`UPDATE loyalty_points SET tier = ? WHERE customer_id = ? AND tenant_id = ?`, [tier, customerId, tenantId]);
}

// Get all loyalty accounts with customer data
router.get('/api/loyalty', (req, res) => {
  db.all(`SELECT 
    lp.*, 
    c.name as customer_name, 
    c.phone, 
    c.email,
    c.total_orders,
    c.total_spent
    FROM loyalty_points lp
    INNER JOIN customers c ON lp.customer_id = c.id AND c.tenant_id = ?
    WHERE lp.tenant_id = ?
    ORDER BY lp.points_balance DESC`, [req.tenantId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

  return router;
};
