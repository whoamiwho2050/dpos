const express = require('express');
const router = express.Router();
const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const marketplaceSync = require('../services/marketplaceSync');

module.exports = (db, deps) => {

const { authenticateToken, requirePermission, generateOrderNumber, calculateOrderTotals, terminalContext, routeAndPrint } = deps;
// Late-initialized services: accessed via deps object so they resolve at request time, not at mount time
const getEmitUpdate = () => deps.emitUpdate;
const getOrderLockService = () => deps.orderLockService;
const getNotificationService = () => deps.notificationService;

  router.use(skipTenantRouterIfSaaS);
  router.use((req, res, next) => {
    const tid = req.tenantId ?? req.tenant?.id;
    if (tid == null) {
      return res.status(400).json({
        error: 'Tenant context required',
        message: 'Send X-Tenant-ID header or use JWT with tenant_id.',
      });
    }
    req.tenantId = tid;
    next();
  });

// ==================== ORDERS API ====================

// Create order (with stock deduction)
router.post('/api/orders', (req, res) => {
  const { items, customer_name, customer_phone, customer_id, order_type, table_id, covers,
          discount_amount, discount_type, discount_id, discount_reason,
          service_charge, tip_amount, tax_inclusive } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Order must have at least one item' });
  }

  const orderNumber = generateOrderNumber();

  // First, check stock availability for all items (unified BOM check + legacy fallback)
  const bomService = require('../services/bomService');
  const stockChecks = [];
  items.forEach(item => {
    stockChecks.push(new Promise((resolve, reject) => {
      // Try unified kitchen_items first
      bomService.dbAll(db,
        `SELECT mc.kitchen_item_id, mc.quantity FROM menu_item_components mc WHERE mc.menu_item_id = ?`,
        [item.menu_item_id])
        .then(components => {
          if (components.length > 0) {
            // Use BOM-based availability check
            const checks = components.map(comp =>
              bomService.checkAvailability(db, comp.kitchen_item_id, comp.quantity * (item.quantity || 1))
            );
            return Promise.all(checks).then(results => {
              const allShortages = results.flatMap(r => r.shortages);
              resolve({ item, ingredients: [], insufficient: allShortages.length > 0 ? allShortages : [] });
            });
          }
          // Fallback to legacy menu_item_ingredients
          db.all(`SELECT s.id, s.quantity, mii.quantity_required, s.name
                  FROM stock s
                  INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                  WHERE mii.menu_item_id = ? AND s.tenant_id = ?`,
            [item.menu_item_id, req.tenantId],
            (err, ingredients) => {
              if (err) return reject(err);
              const insufficient = (ingredients || []).filter(ing => ing.quantity < (ing.quantity_required * item.quantity));
              resolve({ item, ingredients: ingredients || [], insufficient });
            }
          );
        })
        .catch(reject);
    }));
  });

  Promise.all(stockChecks).then(results => {
    const insufficientStock = results.find(r => r.insufficient.length > 0);
    if (insufficientStock) {
      return res.status(400).json({
        error: 'Insufficient stock',
        details: insufficientStock.insufficient.map(ing => ({
          ingredient: ing.name || ing.ingredient,
          required: ing.needed || (ing.quantity_required * insufficientStock.item.quantity),
          available: ing.onHand || ing.quantity
        }))
      });
    }

    // Get default tax rate from settings
    db.get(
      `SELECT value FROM restaurant_settings WHERE key = 'tax_rate' AND (tenant_id = ? OR tenant_id IS NULL)
       ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END LIMIT 1`,
      [req.tenantId, req.tenantId],
      (err, taxSetting) => {
      if (err) {
        return res.status(500).json({ error: 'Error fetching tax rate: ' + err.message });
      }
      const defaultTaxRate = taxSetting ? parseFloat(taxSetting.value) || 15 : 15;
      const taxInclusiveValue = tax_inclusive === true || tax_inclusive === 'true' || tax_inclusive === 1;

      // Calculate order totals with tax, discount, service charge, tip
      calculateOrderTotals(
        items,
        discount_amount || 0,
        discount_type || 'fixed',
        service_charge || 0,
        tip_amount || 0,
        taxInclusiveValue,
        defaultTaxRate,
        (err, totals) => {
          if (err) {
            return res.status(500).json({ error: 'Error calculating order totals: ' + err.message });
          }

          const { subtotal, tax_amount, discount_amount: calcDiscount, service_charge: calcServiceCharge, tip_amount: calcTip, total_amount } = totals;

      // Find or create customer - short-circuit if customer_id already provided
      const findOrCreateCustomer = (callback) => {
        if (customer_id) {
          return callback(customer_id);
        }
        if (!customer_phone) {
          return callback(null);
        }

        db.get(`SELECT id FROM customers WHERE phone = ? AND tenant_id = ?`, [customer_phone, req.tenantId], (err, customer) => {
          if (err) {
            return callback(null);
          }
          if (customer) {
            return callback(customer.id);
          }
          // Create new customer
          if (customer_name) {
            db.run(`INSERT INTO customers (name, phone, tenant_id) VALUES (?, ?, ?)`,
              [customer_name, customer_phone, req.tenantId],
              function(err) {
                if (err) {
                  return callback(null);
                }
                callback(this.lastID);
              }
            );
          } else {
            callback(null);
          }
        });
      };

          findOrCreateCustomer((customerId) => {
            // Auto-assign waiter_id from authenticated user
            const waiterId = req.user?.id || null;
            const serverName = req.user?.username || null;

            // Create order with financial breakdown
            db.run(`INSERT INTO orders (order_number, total_amount, subtotal, tax_amount, discount_amount, service_charge, tip_amount, tax_inclusive, discount_id, discount_reason, customer_name, customer_phone, customer_id, order_type, table_id, covers, waiter_id, server_name, tenant_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [orderNumber, total_amount, subtotal, tax_amount, calcDiscount, calcServiceCharge, calcTip, taxInclusiveValue ? 1 : 0, discount_id || null, discount_reason || null, customer_name || null, customer_phone || null, customerId, order_type || 'takeaway', table_id || null, covers || null, waiterId, serverName, req.tenantId],
          function(err) {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            const orderId = this.lastID;

            // Create order items sequentially
            let itemIndex = 0;
            const createOrderItems = () => {
              if (itemIndex >= totals.items.length) {
                // Update customer stats and earn loyalty points
                if (customerId) {
                  db.run(`UPDATE customers 
                          SET total_orders = total_orders + 1,
                              total_spent = total_spent + ?,
                              updated_at = CURRENT_TIMESTAMP
                          WHERE id = ? AND tenant_id = ?`,
                    [total_amount, customerId, req.tenantId],
                    (err) => {
                      if (err) {
                        console.error('Error updating customer stats:', err);
                      }

                      // Earn loyalty points (10% of order value, rounded down)
                      const pointsToEarn = Math.floor(total_amount * 0.1);
                      if (pointsToEarn > 0) {
                        db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, loyalty) => {
                          if (!err) {
                            if (!loyalty) {
                              db.run(`INSERT INTO loyalty_points (customer_id, points_balance, total_points_earned, tenant_id)
                                      VALUES (?, ?, ?, ?)`,
                                [customerId, pointsToEarn, pointsToEarn, req.tenantId]);
                            } else {
                              const newBalance = loyalty.points_balance + pointsToEarn;
                              db.run(`UPDATE loyalty_points 
                                      SET points_balance = ?, total_points_earned = total_points_earned + ?, updated_at = CURRENT_TIMESTAMP
                                      WHERE customer_id = ? AND tenant_id = ?`,
                                [newBalance, pointsToEarn, customerId, req.tenantId]);
                              
                              // Update tier
                              let tier = 'Bronze';
                              if (newBalance >= 1000) {
                                tier = 'Gold';
                              } else if (newBalance >= 500) {
                                tier = 'Silver';
                              }
                              db.run(`UPDATE loyalty_points SET tier = ? WHERE customer_id = ? AND tenant_id = ?`, [tier, customerId, req.tenantId]);
                            }
                            // Log transaction
                            db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                                    VALUES (?, ?, ?, ?, ?, ?)`,
                              [customerId, pointsToEarn, 'earned', orderId, `Points earned from order ${orderNumber}`, req.tenantId]);
                          }
                        });
                      }
                    }
                  );
                }

                // If dine-in, link table to order and set table as occupied
                if (table_id && order_type === 'dine_in') {
                  db.run(`UPDATE restaurant_tables SET status = 'occupied', current_order_id = ?, current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
                    [orderId, covers || 0, table_id, req.tenantId]);
                  db.run(`INSERT INTO table_sessions (table_id, order_id, covers, tenant_id) VALUES (?, ?, ?, ?)`, [table_id, orderId, covers || 0, req.tenantId]);
                  getEmitUpdate()('tables:updated', null);
                }

                // Emit real-time update for new order
                db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
                  if (!err && order) {
                    getEmitUpdate()('order:created', order);
                    getEmitUpdate()('orders:updated', null);
                    if (customerId) {
                      // Get updated customer data to emit
                      db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, customer) => {
                        if (!err && customer) {
                          getEmitUpdate()('customer:updated', customer);
                        }
                      });
                      getEmitUpdate()('loyalty:updated', { customerId });
                    }
                  }
                });
                return res.status(201).json({ 
                  id: orderId, 
                  order_number: orderNumber, 
                  total_amount: total_amount,
                  subtotal: subtotal,
                  tax_amount: tax_amount,
                  discount_amount: calcDiscount,
                  service_charge: calcServiceCharge,
                  tip_amount: calcTip,
                  message: 'Order created successfully' 
                });
              }

              const item = totals.items[itemIndex];
              const itemPrice = item.itemSubtotal;
              const itemTaxRate = item.itemTaxRate;
              const itemTaxAmount = item.itemTaxAmount;
              const itemDiscountAmount = item.itemDiscountAmount;

              insertOrderItem(item, itemPrice, orderId, orderNumber, itemTaxRate, itemTaxAmount, itemDiscountAmount);
            };

            const insertOrderItem = (item, itemPrice, orderId, orderNumber, itemTaxRate, itemTaxAmount, itemDiscountAmount) => {
              db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, tax_rate, tax_amount, discount_amount, tenant_id)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [orderId, item.menu_item_id, item.quantity || 1, itemPrice, itemTaxRate || null, itemTaxAmount || 0, itemDiscountAmount || 0, req.tenantId],
                function(err) {
                  if (err) {
                    return res.status(500).json({ error: err.message });
                  }

                  const orderItemId = this.lastID;

                  // Add modifiers to order item
                  if (item.modifiers && item.modifiers.length > 0) {
                    const stmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                    item.modifiers.forEach(modifierId => {
                      stmt.run([orderItemId, modifierId, req.tenantId]);
                    });
                    stmt.finalize();
                  }

                  // Deduct stock via BOM cascade (unified kitchen_items model)
                  const bomService = require('../services/bomService');
                  bomService.deductForSale(db, item.menu_item_id, item.quantity || 1, orderId, req.tenantId, req.user?.id)
                    .then((deductions) => {
                      // Also sync to legacy stock table for backward compat
                      for (const d of deductions) {
                        db.run(`UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?`,
                          [d.quantity, d.kitchenItemId, req.tenantId], () => {});
                        db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes, tenant_id)
                                VALUES (?, ?, ?, ?, 'sale', ?, ?, ?, ?)`,
                          [d.kitchenItemId, -d.quantity, 0, 0, orderId, d.costPerUnit || 0, `Order ${orderNumber}`, req.tenantId], () => {});
                      }
                      itemIndex++;
                      createOrderItems();
                    })
                    .catch(() => {
                      // Fallback: legacy direct deduction if BOM fails
                      db.all(`SELECT stock_id, quantity_required FROM menu_item_ingredients WHERE menu_item_id = ? AND tenant_id = ?`,
                        [item.menu_item_id, req.tenantId],
                        (err, ingredients) => {
                          if (!err && ingredients) {
                            ingredients.forEach(ing => {
                              const quantityToDeduct = ing.quantity_required * item.quantity;
                              db.run(`UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?`,
                                [quantityToDeduct, ing.stock_id, req.tenantId]);
                            });
                          }
                          itemIndex++;
                          createOrderItems();
                        }
                      );
                    });
                }
              );
            };

            createOrderItems();
          });
        }
      );
    });
  });
  });
});

// Get all orders
router.get('/api/orders', (req, res) => {
  const status = req.query.status;
  let query = `SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id AND tenant_id = o.tenant_id) as item_count,
    rt.table_number
    FROM orders o
    LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
    WHERE o.tenant_id = ?`;
  
  const params = [req.tenantId];
  if (status && status.trim() !== '') {
    query += ` AND o.status = ?`;
    params.push(status);
  }
  
  // Order by id DESC (always exists) as fallback, or created_at if it exists
  query += ` ORDER BY o.id DESC`;
  
  db.all(query, params, (err, rows) => {
    if (err) {
      console.error('Orders query error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get active orders (pending, preparing, ready)
router.get('/api/orders/active', (req, res) => {
  db.all(`SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id AND tenant_id = o.tenant_id) as item_count,
    GROUP_CONCAT(mi.name, ', ') as items,
    rt.table_number
    FROM orders o
    LEFT JOIN order_items oi ON o.id = oi.order_id
    LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
    LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
    WHERE o.status IN ('pending', 'preparing', 'ready') AND o.tenant_id = ?
    GROUP BY o.id
    ORDER BY 
      CASE o.status
        WHEN 'pending' THEN 1
        WHEN 'preparing' THEN 2
        WHEN 'ready' THEN 3
      END,
      o.id ASC`, [req.tenantId], (err, rows) => {
    if (err) {
      console.error('Active orders query error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get order history with filters
router.get('/api/orders/history', (req, res) => {
  const { startDate, endDate, status, customer } = req.query;
  let query = `SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id AND tenant_id = o.tenant_id) as item_count,
    rt.table_number
    FROM orders o
    LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
    WHERE o.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate && startDate.trim() !== '') {
    query += ` AND DATE(o.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate && endDate.trim() !== '') {
    query += ` AND DATE(o.created_at) <= ?`;
    params.push(endDate);
  }
  if (status && status.trim() !== '') {
    query += ` AND o.status = ?`;
    params.push(status);
  }
  if (customer && customer.trim() !== '') {
    query += ` AND (o.customer_name LIKE ? OR o.customer_phone LIKE ?)`;
    const searchTerm = `%${customer}%`;
    params.push(searchTerm, searchTerm);
  }

  query += ` ORDER BY o.id DESC LIMIT 100`;

  db.all(query, params, (err, rows) => {
    if (err) {
      console.error('Order history query error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Search orders
router.get('/api/orders/search', (req, res) => {
  const { q } = req.query;
  if (!q) {
    return res.status(400).json({ error: 'Search query is required' });
  }

  const searchTerm = `%${q}%`;
  db.all(`SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id AND tenant_id = o.tenant_id) as item_count
    FROM orders o
    WHERE o.tenant_id = ? AND (o.order_number LIKE ? 
       OR o.customer_name LIKE ? 
       OR o.customer_phone LIKE ?)
    ORDER BY o.created_at DESC
    LIMIT 50`, [req.tenantId, searchTerm, searchTerm, searchTerm], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get single order with details
router.get('/api/orders/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT o.*, rt.table_number, ra.name as area_name
          FROM orders o
          LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
          LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
          WHERE o.id = ? AND o.tenant_id = ?`, [id, req.tenantId], (err, order) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Get order items with modifiers (include voided items flagged)
    db.all(`SELECT oi.*, mi.name as menu_item_name, mi.price as menu_item_price,
            mi.category_id, mc.name as category_name, mc.color as category_color,
            oi.voided_at, oi.voided_by, oi.void_reason, oi.course_id, oi.special_instructions
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            LEFT JOIN menu_categories mc ON mi.category_id = mc.id
            WHERE oi.order_id = ? AND oi.tenant_id = ?
            ORDER BY oi.id ASC`, [id, req.tenantId], (err, items) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get modifiers for each item
      const itemsWithModifiers = items.map(item => {
        return new Promise((resolve) => {
          db.all(`SELECT m.* FROM modifiers m
                  INNER JOIN order_item_modifiers oim ON m.id = oim.modifier_id
                  WHERE oim.order_item_id = ? AND oim.tenant_id = ? AND m.tenant_id = ?`, [item.id, req.tenantId, req.tenantId], (err, modifiers) => {
            resolve({ ...item, modifiers: modifiers || [] });
          });
        });
      });

      Promise.all(itemsWithModifiers).then(itemsData => {
        // Get courses for this order
        db.all(`SELECT oc.*, c.name as course_name, c.display_order
                FROM order_courses oc
                INNER JOIN courses c ON oc.course_id = c.id
                WHERE oc.order_id = ? AND oc.tenant_id = ?
                ORDER BY c.display_order`, [id, req.tenantId], (err, courses) => {
          // Get table session for timing
          db.get(`SELECT * FROM table_sessions WHERE order_id = ? AND tenant_id = ? ORDER BY opened_at DESC LIMIT 1`, [id, req.tenantId], (err, session) => {
            res.json({
              ...order,
              items: itemsData,
              courses: courses || [],
              session: session || null
            });
          });
        });
      });
    });
  });
});

// Update order status
router.put('/api/orders/:id/status', (req, res) => {
  const id = req.params.id;
  const { status } = req.body;

  const validStatuses = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Valid status is required' });
  }

  db.run(`UPDATE orders 
          SET status = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tenant_id = ?`,
    [status, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // Get updated order and emit real-time update
      db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, order) => {
        if (!err && order) {
          // Get old status before update (we'll fetch it)
          db.get(`SELECT status FROM orders WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, oldOrder) => {
            const oldStatus = oldOrder?.status;
            
            // Get order items for notification
            db.all(`SELECT oi.*, mi.name as menu_item_name
                    FROM order_items oi
                    LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
                    WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [id, req.tenantId], (err, items) => {
              // Send notification if status changed
              if (getNotificationService() && oldStatus && oldStatus !== status && (order.customer_email || order.customer_phone)) {
                getNotificationService().notifyOrderStatusChange(order, oldStatus, status, items || []);
              }
            });
          });

          getEmitUpdate()('order:status-updated', order);
          getEmitUpdate()('orders:updated', null);
        }
      });

      res.json({ message: 'Order status updated successfully' });

      // Fire-and-forget: sync status to marketplace for marketplace-sourced orders
      db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, order) => {
        if (!err && order && (order.source === 'marketplace' || (order.order_number && order.order_number.startsWith('MKT-')))) {
          const tenantId = req.tenantId;
          marketplaceSync.syncOrderStatus(order.id, status, tenantId).catch(() => {});

          if (status === 'completed' || status === 'collected') {
            const totalCents = Math.round((order.total_amount || 0) * 100);
            marketplaceSync.syncSaleComplete(order.id, totalCents).catch(() => {});
          }
        }
      });
    }
  );
});

// ==================== DINE-IN WORKFLOW API ====================

// Add items to an existing order (running order append)
router.post('/api/orders/:id/items', authenticateToken, terminalContext(db), (req, res) => {
  const orderId = req.params.id;
  const { items } = req.body;
  const terminalId = req.terminal?.id;
  const userId = req.user?.id;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Items are required' });
  }

  // Require terminal identification for order modifications
  if (!terminalId) {
    return res.status(400).json({ error: 'Terminal identification required' });
  }

  // Core handler — runs after lock is acquired (or immediately if no lock service)
  const proceedWithAddItems = () => {
      // Verify order exists and is still active
      db.get(`SELECT * FROM orders WHERE id = ? AND status IN ('pending', 'preparing') AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Active order not found' });

    // Check stock availability (unified BOM + legacy fallback)
    const bomSvc2 = require('../services/bomService');
    const stockChecks = items.map(item => new Promise((resolve, reject) => {
      bomSvc2.dbAll(db, `SELECT kitchen_item_id, quantity FROM menu_item_components WHERE menu_item_id = ?`, [item.menu_item_id])
        .then(comps => {
          if (comps.length > 0) {
            Promise.all(comps.map(c => bomSvc2.checkAvailability(db, c.kitchen_item_id, c.quantity * (item.quantity || 1))))
              .then(results => {
                const shorts = results.flatMap(r => r.shortages);
                resolve({ item, ingredients: [], insufficient: shorts });
              });
          } else {
            db.all(`SELECT s.id, s.quantity, mii.quantity_required, s.name
                    FROM stock s INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                    WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, ingredients) => {
              if (err) return reject(err);
              const insufficient = (ingredients || []).filter(ing => ing.quantity < (ing.quantity_required * item.quantity));
              resolve({ item, ingredients: ingredients || [], insufficient });
            });
          }
        })
        .catch(reject);
    }));

    Promise.all(stockChecks).then(results => {
      const insufficientItems = results.filter(r => r.insufficient.length > 0);
      if (insufficientItems.length > 0) {
        return res.status(400).json({
          error: 'Insufficient stock',
          details: insufficientItems.map(r => ({
            menu_item_id: r.item.menu_item_id,
            ingredients: r.insufficient.map(i => ({ ingredient: i.name || i.ingredient, available: i.onHand || i.quantity, required: i.needed || (i.quantity_required * r.item.quantity) }))
          }))
        });
      }

      // Get order's current financial settings
      db.get(`SELECT discount_amount, discount_id, discount_reason, service_charge, tip_amount, tax_inclusive FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, orderSettings) => {
        if (err) return res.status(500).json({ error: err.message });

        // Get default tax rate
        db.get(
          `SELECT value FROM restaurant_settings WHERE key = 'tax_rate' AND (tenant_id = ? OR tenant_id IS NULL)
           ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END LIMIT 1`,
          [req.tenantId, req.tenantId],
          (err, taxSetting) => {
          if (err) return res.status(500).json({ error: err.message });
          const defaultTaxRate = taxSetting ? parseFloat(taxSetting.value) || 15 : 15;
          const taxInclusiveValue = orderSettings?.tax_inclusive === 1 || orderSettings?.tax_inclusive === true;

          // Get prices and insert items
          let itemIndex = 0;

          const insertNextItem = () => {
            if (itemIndex >= items.length) {
              // Recalculate order total using all items (existing + new)
              db.all(`SELECT oi.menu_item_id, oi.quantity, oi.price, oi.tax_rate, oi.tax_amount, oi.discount_amount
                      FROM order_items oi 
                      WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, allOrderItems) => {
                if (err) return res.status(500).json({ error: err.message });

                // Get modifiers for all items
                db.all(`SELECT oim.order_item_id, oi.id as order_item_id, m.id as modifier_id
                        FROM order_item_modifiers oim
                        INNER JOIN modifiers m ON oim.modifier_id = m.id
                        INNER JOIN order_items oi ON oim.order_item_id = oi.id
                        WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, allModifiers) => {
                  if (err) return res.status(500).json({ error: err.message });

                  // Build items array for calculation
                  const itemsForCalc = allOrderItems.map(oi => {
                    const itemModifiers = allModifiers.filter(m => m.order_item_id === oi.id).map(m => m.modifier_id);
                    return {
                      menu_item_id: oi.menu_item_id,
                      quantity: oi.quantity,
                      modifiers: itemModifiers
                    };
                  });

                  // Recalculate totals
                  calculateOrderTotals(
                    itemsForCalc,
                    orderSettings?.discount_amount || 0,
                    'fixed', // Assuming fixed discount for now
                    orderSettings?.service_charge || 0,
                    orderSettings?.tip_amount || 0,
                    taxInclusiveValue,
                    defaultTaxRate,
                    (err, totals) => {
                      if (err) return res.status(500).json({ error: 'Error recalculating totals: ' + err.message });

                      // Update order with new totals
                      db.run(`UPDATE orders SET 
                              total_amount = ?, subtotal = ?, tax_amount = ?, 
                              service_charge = ?, tip_amount = ?, updated_at = CURRENT_TIMESTAMP 
                              WHERE id = ? AND tenant_id = ?`,
                        [totals.total_amount, totals.subtotal, totals.tax_amount, totals.service_charge, totals.tip_amount, orderId, req.tenantId],
                        (err) => {
                          if (err) return res.status(500).json({ error: err.message });
                          getEmitUpdate()('orders:updated', null, { tenantId: req.tenant?.id });
                          getEmitUpdate()('order:items-added', { order_id: parseInt(orderId) }, { tenantId: req.tenant?.id });
                          
                          // Release lock
                          if (getOrderLockService()) getOrderLockService().releaseLock(orderId, terminalId).catch(() => {});
                          
                          res.json({ 
                            message: 'Items added', 
                            total_amount: totals.total_amount,
                            subtotal: totals.subtotal,
                            tax_amount: totals.tax_amount,
                            items_added: items.length 
                          });
                        });
                    }
                  );
                });
              });
              return;
            }

            const item = items[itemIndex];
            db.get(`SELECT price, tax_rate FROM menu_items WHERE id = ? AND tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, menuItem) => {
              if (err || !menuItem) { itemIndex++; insertNextItem(); return; }

              const itemPrice = menuItem.price;
              const itemTaxRate = menuItem.tax_rate || defaultTaxRate;
              // Calculate item tax (will be recalculated later, but store initial value)
              let itemTaxAmount = 0;
              if (taxInclusiveValue) {
                itemTaxAmount = itemPrice * (itemTaxRate / (100 + itemTaxRate));
              } else {
                itemTaxAmount = itemPrice * (itemTaxRate / 100);
              }

              db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, tax_rate, tax_amount, course_id, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [orderId, item.menu_item_id, item.quantity, itemPrice, itemTaxRate, itemTaxAmount, item.course_id || null, item.special_instructions || null, req.tenantId],
            function(err) {
              if (err) { itemIndex++; insertNextItem(); return; }
              const orderItemId = this.lastID;

              // Add modifiers
              if (item.modifiers && item.modifiers.length > 0) {
                const stmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                item.modifiers.forEach(modId => stmt.run([orderItemId, modId, req.tenantId]));
                stmt.finalize();
              }

              // Create order_course row if course_id is set and doesn't exist yet
              if (item.course_id) {
                db.get(`SELECT id FROM order_courses WHERE order_id = ? AND course_id = ? AND tenant_id = ?`, [orderId, item.course_id, req.tenantId], (err, existing) => {
                  if (!existing) {
                    db.run(`INSERT INTO order_courses (order_id, course_id, status, tenant_id) VALUES (?, ?, 'waiting', ?)`, [orderId, item.course_id, req.tenantId]);
                  }
                });
              }

              // Deduct stock via BOM cascade
              bomSvc2.deductForSale(db, item.menu_item_id, item.quantity || 1, parseInt(orderId), req.tenantId, userId)
                .then(deductions => {
                  // Sync legacy stock table
                  deductions.forEach(d => {
                    db.run(`UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?`,
                      [d.quantity, d.kitchenItemId, req.tenantId], () => {});
                  });
                })
                .catch(() => {});

              itemIndex++;
              insertNextItem();
            });
          });
        };

        insertNextItem();
      });
    });
  }); // closes Promise.all stockChecks.then
  }); // closes db.get order check
  }; // end proceedWithAddItems

  // Acquire lock if lock service is available, otherwise proceed directly
  if (getOrderLockService()) {
    getOrderLockService().acquireLock(orderId, terminalId, userId)
      .then(proceedWithAddItems)
      .catch(err => res.status(409).json({ error: err.message || 'Could not acquire order lock' }));
  } else {
    proceedWithAddItems();
  }
});

// Void a single order item
router.delete('/api/orders/:id/items/:itemId', authenticateToken, requirePermission('pos.void_order'), (req, res) => {
  const { id: orderId, itemId } = req.params;
  const { reason } = req.body || {};
  const userId = req.user?.id;

  db.get(`SELECT oi.*, o.order_number FROM order_items oi INNER JOIN orders o ON oi.order_id = o.id WHERE oi.id = ? AND oi.order_id = ? AND oi.tenant_id = ? AND o.tenant_id = ?`, [itemId, orderId, req.tenantId, req.tenantId], (err, item) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!item) return res.status(404).json({ error: 'Order item not found' });
    if (item.voided_at) return res.status(400).json({ error: 'Item already voided' });

    // Mark as voided
    db.run(`UPDATE order_items SET voided_at = CURRENT_TIMESTAMP, voided_by = ?, void_reason = ? WHERE id = ? AND tenant_id = ?`,
      [userId, reason || 'No reason', itemId, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Reverse stock deduction via BOM cascade
        const bomSvc = require('../services/bomService');
        bomSvc.reverseForCancellation(db, item.menu_item_id, item.quantity, parseInt(orderId), req.tenantId, userId)
          .then(() => {
            // Also sync legacy stock table
            db.all(`SELECT s.id as stock_id, mii.quantity_required FROM stock s
                    INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                    WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, ings) => {
              if (!err && ings) {
                ings.forEach(ing => {
                  db.run(`UPDATE stock SET quantity = quantity + ? WHERE id = ? AND tenant_id = ?`,
                    [ing.quantity_required * item.quantity, ing.stock_id, req.tenantId]);
                });
              }
            });
          })
          .catch(() => {});

        // Recalculate order total (exclude voided items)
        db.get(`SELECT COALESCE(SUM(oi.price * oi.quantity), 0) as total FROM order_items oi WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, row) => {
          db.all(`SELECT oim.order_item_id, m.price_adjustment, oi.quantity
                  FROM order_item_modifiers oim
                  INNER JOIN modifiers m ON oim.modifier_id = m.id
                  INNER JOIN order_items oi ON oim.order_item_id = oi.id
                  WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, mods) => {
            const modTotal = (mods || []).reduce((sum, m) => sum + (m.price_adjustment * m.quantity), 0);
            const newTotal = (row?.total || 0) + modTotal;
            db.run(`UPDATE orders SET total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [newTotal, orderId, req.tenantId]);
          });
        });

        getEmitUpdate()('orders:updated', null);
        getEmitUpdate()('order:item-voided', { order_id: parseInt(orderId), item_id: parseInt(itemId) });
        res.json({ message: 'Item voided', void_reason: reason });
      });
  });
});

// Cancel entire order with stock reversal
router.put('/api/orders/:id/cancel', authenticateToken, requirePermission('pos.void_order'), terminalContext(db), (req, res) => {
  const orderId = req.params.id;
  const { reason } = req.body || {};
  const userId = req.user?.id;
  const terminalId = req.terminal?.id;

  // Require terminal identification for order modifications
  if (!terminalId) {
    return res.status(400).json({ error: 'Terminal identification required' });
  }

  const proceedWithCancel = () => {
  db.get(`SELECT * FROM orders WHERE id = ? AND status NOT IN ('completed', 'cancelled') AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Active order not found' });

    // Get all non-voided items to reverse stock
    db.all(`SELECT oi.* FROM order_items oi WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      // Reverse stock for each item via BOM cascade
      const bomSvc = require('../services/bomService');
      const reversePromises = (items || []).map(item =>
        bomSvc.reverseForCancellation(db, item.menu_item_id, item.quantity, parseInt(orderId), req.tenantId, userId)
          .then(() => {
            // Sync legacy stock table
            db.all(`SELECT s.id as stock_id, mii.quantity_required FROM stock s
                    INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                    WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, ings) => {
              if (!err && ings) {
                ings.forEach(ing => {
                  db.run(`UPDATE stock SET quantity = quantity + ? WHERE id = ? AND tenant_id = ?`,
                    [ing.quantity_required * item.quantity, ing.stock_id, req.tenantId]);
                });
              }
            });
          })
          .catch(() => {})
      );

      Promise.all(reversePromises).then(() => {
        // Update order status
        db.run(`UPDATE orders SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
          [userId, reason || 'No reason', orderId, req.tenantId], function(err) {
            if (err) return res.status(500).json({ error: err.message });

            // Release table if dine-in
            if (order.table_id && order.order_type === 'dine_in') {
              db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [order.table_id, req.tenantId]);
              db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND order_id = ? AND closed_at IS NULL AND tenant_id = ?`, [order.table_id, orderId, req.tenantId]);
              getEmitUpdate()('tables:updated', null);
            }

            getEmitUpdate()('order:cancelled', { order_id: parseInt(orderId) });
            getEmitUpdate()('orders:updated', null);
            res.json({ message: 'Order cancelled', cancel_reason: reason });
          });
      });
    });
  });
  }; // end proceedWithCancel

  if (getOrderLockService()) {
    getOrderLockService().acquireLock(orderId, terminalId, userId)
      .then(proceedWithCancel)
      .catch(err => res.status(409).json({ error: err.message || 'Could not acquire order lock' }));
  } else {
    proceedWithCancel();
  }
});

// Get running order for a table
router.get('/api/tables/:id/order', authenticateToken, (req, res) => {
  const tableId = req.params.id;

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });

    // Get the current active order for this table
    db.get(`SELECT o.* FROM orders o WHERE o.table_id = ? AND o.status IN ('pending', 'preparing', 'ready') AND o.tenant_id = ? ORDER BY o.created_at DESC LIMIT 1`, [tableId, req.tenantId], (err, order) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!order) return res.json({ table, order: null, items: [], courses: [], session: null });

      // Get items (including voided ones, flagged)
      db.all(`SELECT oi.*, mi.name as menu_item_name, mi.category_id, mc.name as category_name, mc.color as category_color,
              oi.voided_at, oi.void_reason
              FROM order_items oi
              INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
              LEFT JOIN menu_categories mc ON mi.category_id = mc.id
              WHERE oi.order_id = ? AND oi.tenant_id = ?
              ORDER BY oi.id ASC`, [order.id, req.tenantId], (err, items) => {
        if (err) return res.status(500).json({ error: err.message });

        // Get modifiers for each item
        const modifierPromises = (items || []).map(item => new Promise((resolve) => {
          db.all(`SELECT oim.modifier_id, m.name, m.price_adjustment
                  FROM order_item_modifiers oim
                  INNER JOIN modifiers m ON oim.modifier_id = m.id
                  WHERE oim.order_item_id = ? AND oim.tenant_id = ?`, [item.id, req.tenantId], (err, mods) => {
            resolve({ ...item, modifiers_detail: mods || [] });
          });
        }));

        Promise.all(modifierPromises).then(itemsWithMods => {
          // Get courses
          db.all(`SELECT oc.*, c.name as course_name, c.display_order
                  FROM order_courses oc
                  INNER JOIN courses c ON oc.course_id = c.id
                  WHERE oc.order_id = ? AND oc.tenant_id = ?
                  ORDER BY c.display_order`, [order.id, req.tenantId], (err, courses) => {

            // Get session with seated_at
            db.get(`SELECT * FROM table_sessions WHERE table_id = ? AND order_id = ? AND closed_at IS NULL AND tenant_id = ? ORDER BY opened_at DESC LIMIT 1`, [tableId, order.id, req.tenantId], (err, session) => {

              res.json({
                table,
                order,
                items: itemsWithMods || [],
                courses: courses || [],
                session: session || null
              });
            });
          });
        });
      });
    });
  });
});

// ==================== ORDER SPLITS API ====================

// Create splits from order
router.post('/api/orders/:id/split', authenticateToken, (req, res) => {
  const orderId = req.params.id;
  const { splits } = req.body; // Array of { split_number, seat_number, items: [{ order_item_id, quantity }] }

  if (!splits || splits.length === 0) {
    return res.status(400).json({ error: 'Splits are required' });
  }

  // Get order
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Get all order items
    db.all(`SELECT * FROM order_items WHERE order_id = ? AND voided_at IS NULL`, [orderId], (err, orderItems) => {
      if (err) return res.status(500).json({ error: err.message });

      // Calculate totals for each split
      const splitPromises = splits.map(split => {
        return new Promise((resolve, reject) => {
          let splitSubtotal = 0;
          const splitItems = [];

          split.items.forEach(splitItem => {
            const orderItem = orderItems.find(oi => oi.id === splitItem.order_item_id);
            if (orderItem) {
              const qty = Math.min(splitItem.quantity || orderItem.quantity, orderItem.quantity);
              splitSubtotal += orderItem.price * qty;
              splitItems.push({ order_item_id: orderItem.id, quantity: qty });
            }
          });

          // Calculate tax, discount proportionally
          const proportion = order.subtotal > 0 ? (splitSubtotal / order.subtotal) : 0;
          const splitTax = (order.tax_amount || 0) * proportion;
          const splitDiscount = (order.discount_amount || 0) * proportion;
          const splitServiceCharge = (order.service_charge || 0) * proportion;
          const splitTip = (order.tip_amount || 0) * proportion;
          const splitTotal = splitSubtotal - splitDiscount + (order.tax_inclusive ? 0 : splitTax) + splitServiceCharge + splitTip;

          // Create split
          db.run(`INSERT INTO order_splits (order_id, split_number, seat_number, subtotal, tax_amount, discount_amount, service_charge, tip_amount, total_amount)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [orderId, split.split_number, split.seat_number || null, splitSubtotal, splitTax, splitDiscount, splitServiceCharge, splitTip, splitTotal],
            function(err) {
              if (err) return reject(err);
              const splitId = this.lastID;

              // Create split items
              const stmt = db.prepare(`INSERT INTO order_split_items (split_id, order_item_id, quantity) VALUES (?, ?, ?)`);
              splitItems.forEach(item => stmt.run([splitId, item.order_item_id, item.quantity]));
              stmt.finalize();

              resolve({ split_id: splitId, ...split, total_amount: splitTotal });
            }
          );
        });
      });

      Promise.all(splitPromises).then(results => {
        getEmitUpdate()('orders:updated', null);
        res.json({ message: 'Order split successfully', splits: results });
      }).catch(err => res.status(500).json({ error: err.message }));
    });
  });
});

// Get splits for order
router.get('/api/orders/:id/splits', authenticateToken, (req, res) => {
  const orderId = req.params.id;

  db.all(`SELECT * FROM order_splits WHERE order_id = ? ORDER BY split_number`, [orderId], (err, splits) => {
    if (err) return res.status(500).json({ error: err.message });

    const splitPromises = splits.map(split => {
      return new Promise((resolve) => {
        db.all(`SELECT osi.*, oi.menu_item_id, mi.name as menu_item_name
                FROM order_split_items osi
                INNER JOIN order_items oi ON osi.order_item_id = oi.id
                INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
                WHERE osi.split_id = ?`, [split.id], (err, items) => {
          resolve({ ...split, items: items || [] });
        });
      });
    });

    Promise.all(splitPromises).then(splitsWithItems => {
      res.json(splitsWithItems);
    });
  });
});

// Process payment for specific split
router.post('/api/orders/:id/splits/:splitId/payment', authenticateToken, (req, res) => {
  const { id: orderId, splitId } = req.params;
  const { payments } = req.body;

  db.get(`SELECT * FROM order_splits WHERE id = ? AND order_id = ?`, [splitId, orderId], (err, split) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!split) return res.status(404).json({ error: 'Split not found' });
    if (split.status === 'paid') return res.status(400).json({ error: 'Split already paid' });

    const totalPaid = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
    if (totalPaid < split.total_amount) {
      return res.status(400).json({ error: 'Insufficient payment amount' });
    }

    // Create payment records for this split
    const paymentPromises = payments.map(payment => {
      return new Promise((resolve, reject) => {
        db.run(`INSERT INTO payments (order_id, payment_method, amount, status, change_amount)
                VALUES (?, ?, ?, ?, ?)`,
          [orderId, payment.payment_method, payment.amount, 'completed', totalPaid - split.total_amount],
          function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
          }
        );
      });
    });

    Promise.all(paymentPromises).then(() => {
      // Mark split as paid
      db.run(`UPDATE order_splits SET status = 'paid' WHERE id = ?`, [splitId], (err) => {
        if (err) return res.status(500).json({ error: err.message });

        // Check if all splits are paid
        db.all(`SELECT status FROM order_splits WHERE order_id = ?`, [orderId], (err, allSplits) => {
          if (!err && allSplits.every(s => s.status === 'paid')) {
            db.run(`UPDATE orders SET status = 'completed' WHERE id = ?`, [orderId]);
          }

          getEmitUpdate()('orders:updated', null);
          res.json({ message: 'Split payment processed successfully', change_amount: totalPaid - split.total_amount });
        });
      });
    }).catch(err => res.status(500).json({ error: err.message }));
  });
});

// ==================== REFIRE & REPRINT API ====================

// Refire single item
router.post('/api/orders/:id/items/:itemId/refire', authenticateToken, (req, res) => {
  const { id: orderId, itemId } = req.params;
  const { reason } = req.body || {};

  db.get(`SELECT oi.*, o.order_number, mi.name as menu_item_name 
          FROM order_items oi
          INNER JOIN orders o ON oi.order_id = o.id
          INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
          WHERE oi.id = ? AND oi.order_id = ? AND o.tenant_id = ?`, [itemId, orderId, req.tenantId], (err, item) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!item) return res.status(404).json({ error: 'Order item not found' });

    // Create new KDS ticket (trigger print routing)
    const courseId = item.course_id;
    if (courseId) {
      routeAndPrint(parseInt(orderId), parseInt(courseId));
    }

    // Log activity
    db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
      [req.user?.id, 'item_refired', `Refired item: ${item.menu_item_name} from order ${item.order_number}. Reason: ${reason || 'No reason'}`, req.tenantId]);

    getEmitUpdate()('order:item-refired', { order_id: parseInt(orderId), item_id: parseInt(itemId) });
    res.json({ message: 'Item refired successfully' });
  });
});

// Reprint order docket
router.post('/api/orders/:id/reprint', authenticateToken, (req, res) => {
  const { id: orderId } = req.params;
  const { station_id } = req.body;

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Get all courses for this order
    db.all(`SELECT DISTINCT course_id FROM order_items WHERE order_id = ? AND course_id IS NOT NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, courses) => {
      if (err) return res.status(500).json({ error: err.message });

      if (courses.length === 0) {
        // No courses, print full order
        routeAndPrint(parseInt(orderId), null);
      } else {
        // Reprint each course
        courses.forEach(c => {
          if (station_id) {
            // Print to specific station
            routeAndPrint(parseInt(orderId), c.course_id);
          } else {
            routeAndPrint(parseInt(orderId), c.course_id);
          }
        });
      }

      // Log activity
      db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
        [req.user?.id, 'order_reprinted', `Reprinted order ${order.order_number}`, req.tenantId]);

      res.json({ message: 'Order reprinted successfully' });
    });
  });
});

// ==================== HELD ORDERS API ====================

// Save held order
router.post('/api/held-orders', authenticateToken, (req, res) => {
  const { items, customer_info, order_type, table_id, covers } = req.body;
  const userId = req.user?.id;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Items are required' });
  }

  db.run(`INSERT INTO held_orders (user_id, items, customer_info, order_type, table_id, covers, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, JSON.stringify(items), customer_info ? JSON.stringify(customer_info) : null, order_type || null, table_id || null, covers || null, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Order held successfully' });
    }
  );
});

// Get user's held orders
router.get('/api/held-orders', authenticateToken, (req, res) => {
  const userId = req.user?.id;

  db.all(`SELECT * FROM held_orders WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC`, [userId, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const heldOrders = (rows || []).map(row => ({
      ...row,
      items: JSON.parse(row.items),
      customer_info: row.customer_info ? JSON.parse(row.customer_info) : null
    }));
    res.json(heldOrders);
  });
});

// Delete held order
router.delete('/api/held-orders/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;

  db.run(`DELETE FROM held_orders WHERE id = ? AND user_id = ? AND tenant_id = ?`, [id, userId, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Held order not found' });
    res.json({ message: 'Held order deleted' });
  });
});

// ==================== OPEN ITEMS API ====================

// Add open item (custom pricing)
router.post('/api/orders/:id/open-item', authenticateToken, requirePermission('pos.open_price'), (req, res) => {
  const orderId = req.params.id;
  const { name, price, quantity } = req.body;
  const userId = req.user?.id;

  if (!name || price === undefined || price < 0) {
    return res.status(400).json({ error: 'Name and price are required, price must be >= 0' });
  }

  // Verify order exists
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status === 'completed' || order.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot add items to completed or cancelled orders' });
    }

    // Create temporary menu item entry (or use a special "open_item" menu item)
    // For simplicity, we'll insert directly as order_item with manual price
    const qty = quantity || 1;
    db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, tenant_id)
            VALUES (?, NULL, ?, ?, ?)`,
      [orderId, qty, price, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Log activity
        db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
          [userId, 'open_item_added', `Added open item "${name}" for $${price.toFixed(2)} to order ${order.order_number}`, req.tenantId]);

        // Recalculate order totals (simplified - should use calculateOrderTotals)
        db.get(`SELECT SUM(price * quantity) as total FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, row) => {
          if (!err && row) {
            db.run(`UPDATE orders SET total_amount = ?, subtotal = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
              [row.total || 0, row.total || 0, orderId, req.tenantId]);
          }
        });

        getEmitUpdate()('orders:updated', null);
        res.status(201).json({ id: this.lastID, message: 'Open item added successfully' });
      }
    );
  });
});

  return router;
};
