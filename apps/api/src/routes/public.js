const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

module.exports = (db, deps) => {

const { authenticateToken } = deps;
const getEmitUpdate = () => deps.emitUpdate;
const getNotificationService = () => deps.notificationService;

const skipTenantRouterIfSaaS = require('../middleware/skipTenantRouterIfSaaS');
const PUBLIC_TENANT_EXEMPT = new Set(['/api/public/payments/config']);
router.use(skipTenantRouterIfSaaS);
router.use((req, res, next) => {
  if (PUBLIC_TENANT_EXEMPT.has(req.path)) return next();
  const tid = req.tenantId ?? req.tenant?.id;
  if (tid == null) {
    return res.status(400).json({
      error: 'Tenant context required',
      message: 'Send X-Tenant-ID header or use your restaurant subdomain.',
    });
  }
  req.tenantId = tid;
  next();
});

// ==================== PUBLIC API (Online Ordering) ====================

// Public menu (no auth)
router.get('/api/public/menu', (req, res) => {
  db.all(`SELECT mi.*, mi.allergens, mc.name as category_name, mc.display_order as cat_order
          FROM menu_items mi
          LEFT JOIN menu_categories mc ON mi.category = mc.name AND mc.tenant_id = ?
          WHERE mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0 AND mi.tenant_id = ?
          ORDER BY mc.display_order, mi.name`, [req.tenantId, req.tenantId], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT * FROM menu_categories WHERE is_active = 1 AND tenant_id = ? ORDER BY display_order`, [req.tenantId], (err, categories) => {
      db.all(`SELECT * FROM dietary_tags WHERE tenant_id = ?`, [req.tenantId], (err, tags) => {
        db.all(`SELECT mit.menu_item_id, dt.name as tag_name, dt.icon
                FROM menu_item_tags mit
                INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
                WHERE mit.tenant_id = ?`, [req.tenantId], (err, itemTags) => {
          db.all(`SELECT mg.*, mimg.menu_item_id
                  FROM modifier_groups mg
                  INNER JOIN menu_item_modifier_groups mimg ON mg.id = mimg.modifier_group_id
                  WHERE mg.tenant_id = ?`, [req.tenantId], (err, modGroups) => {
            db.all(`SELECT * FROM modifiers WHERE tenant_id = ?`, [req.tenantId], (err, modifiers) => {
              res.json({
                items: items || [],
                categories: categories || [],
                dietary_tags: tags || [],
                item_tags: itemTags || [],
                modifier_groups: modGroups || [],
                modifiers: modifiers || []
              });
            });
          });
        });
      });
    });
  });
});

// Get menu recommendations (supports optional types and limit filters)
router.get('/api/public/menu/recommendations', (req, res) => {
  const { item_id, types, limit } = req.query;
  if (!item_id) return res.status(400).json({ error: 'item_id required' });

  // Check upsell_enabled setting
  const checkSetting = (cb) => {
    if (req.tenant?.settings) return cb(req.tenant.settings);
    db.get(`SELECT value FROM restaurant_settings WHERE key = 'upsell_enabled' AND tenant_id = ?`, [req.tenantId], (e, r) => {
      cb({ upsell_enabled: r?.value || 'true' });
    });
  };

  checkSetting((settings) => {
    if (settings.upsell_enabled === 'false') return res.json({ recommendations: [] });

    const maxItems = Math.min(parseInt(limit) || 5, 10);
    let sql = `SELECT mir.*, mi.name, mi.price, mi.image_url, mi.description
               FROM menu_item_recommendations mir
               INNER JOIN menu_items mi ON mir.recommended_item_id = mi.id
               WHERE mir.menu_item_id = ? AND mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0
               AND mir.tenant_id = ? AND mi.tenant_id = ?`;
    const params = [item_id, req.tenantId, req.tenantId];

    if (types) {
      const typeList = types.split(',').map(t => t.trim()).filter(Boolean);
      if (typeList.length > 0) {
        sql += ` AND mir.recommendation_type IN (${typeList.map(() => '?').join(',')})`;
        params.push(...typeList);
      }
    }

    sql += ` ORDER BY mir.priority DESC, mir.recommendation_type LIMIT ?`;
    params.push(maxItems);

    db.all(sql, params, (err, recommendations) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ recommendations: recommendations || [] });
    });
  });
});

// Cart-based recommendations: get upsells for multiple items in cart
router.get('/api/public/menu/cart-recommendations', (req, res) => {
  const { item_ids, limit } = req.query;
  if (!item_ids) return res.json({ recommendations: [] });

  const ids = item_ids.split(',').map(id => parseInt(id)).filter(id => id > 0);
  if (ids.length === 0) return res.json({ recommendations: [] });

  const maxItems = Math.min(parseInt(limit) || 5, 10);
  const placeholders = ids.map(() => '?').join(',');

  db.all(
    `SELECT DISTINCT mi.id as recommended_item_id, mi.name, mi.price, mi.image_url, mi.description,
            MAX(mir.priority) as priority, mir.recommendation_type
     FROM menu_item_recommendations mir
     INNER JOIN menu_items mi ON mir.recommended_item_id = mi.id
     WHERE mir.menu_item_id IN (${placeholders})
       AND mir.recommended_item_id NOT IN (${placeholders})
       AND mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0
       AND mir.tenant_id = ? AND mi.tenant_id = ?
     GROUP BY mi.id
     ORDER BY priority DESC
     LIMIT ?`,
    [...ids, ...ids, req.tenantId, req.tenantId, maxItems],
    (err, recommendations) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ recommendations: recommendations || [] });
    }
  );
});

// Dine-in pairing recommendations (wine/food pairing)
router.get('/api/public/menu/pairings', (req, res) => {
  const { item_id } = req.query;
  if (!item_id) return res.status(400).json({ error: 'item_id required' });

  // Check if pairings are enabled
  const checkSetting = (cb) => {
    if (req.tenant?.settings) return cb(req.tenant.settings);
    db.get(`SELECT value FROM restaurant_settings WHERE key = 'dine_in_pairing_enabled' AND tenant_id = ?`, [req.tenantId], (e, r) => {
      cb({ dine_in_pairing_enabled: r?.value || 'true' });
    });
  };

  checkSetting((settings) => {
    if (settings.dine_in_pairing_enabled === 'false') return res.json({ pairings: [] });

    db.all(
      `SELECT mir.recommendation_type, mi.id as recommended_item_id, mi.name, mi.price, mi.image_url, mi.description, mir.priority
       FROM menu_item_recommendations mir
       INNER JOIN menu_items mi ON mir.recommended_item_id = mi.id
       WHERE mir.menu_item_id = ? AND mir.recommendation_type IN ('wine_pairing', 'food_pairing')
         AND mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0
         AND mir.tenant_id = ? AND mi.tenant_id = ?
       ORDER BY mir.recommendation_type, mir.priority DESC
       LIMIT 5`,
      [item_id, req.tenantId, req.tenantId],
      (err, pairings) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ pairings: pairings || [] });
      }
    );
  });
});

// Get menu bundles
router.get('/api/public/menu/bundles', (req, res) => {
  db.all(`SELECT * FROM menu_bundles WHERE is_active = 1 AND tenant_id = ?`, [req.tenantId], (err, bundles) => {
    if (err) return res.status(500).json({ error: err.message });

    const bundlePromises = (bundles || []).map(bundle => new Promise((resolve) => {
      db.all(`SELECT mbi.*, mi.name, mi.price, mi.image_url
              FROM menu_bundle_items mbi
              INNER JOIN menu_items mi ON mbi.menu_item_id = mi.id
              WHERE mbi.bundle_id = ? AND mbi.tenant_id = ?`, [bundle.id, req.tenantId], (err, items) => {
        const totalPrice = (items || []).reduce((sum, item) => sum + (item.price * item.quantity), 0);
        resolve({
          ...bundle,
          items: items || [],
          savings: totalPrice - bundle.price,
          savings_percent: totalPrice > 0 ? Math.round(((totalPrice - bundle.price) / totalPrice) * 100) : 0
        });
      });
    }));

    Promise.all(bundlePromises).then(bundlesWithItems => {
      res.json({ bundles: bundlesWithItems });
    });
  });
});

// Get daily specials
router.get('/api/public/menu/specials', (req, res) => {
  const now = new Date();
  const currentDay = now.getDay();
  const currentTime = now.toTimeString().slice(0, 5);

  db.all(`SELECT ds.*, mi.name, mi.price, mi.image_url, mi.description
          FROM daily_specials ds
          INNER JOIN menu_items mi ON ds.menu_item_id = mi.id
          WHERE ds.is_active = 1 
            AND mi.is_available = 1 
            AND COALESCE(mi.is_86d, 0) = 0
            AND ds.tenant_id = ? AND mi.tenant_id = ?
            AND (ds.day_of_week IS NULL OR ds.day_of_week = ?)
            AND (ds.start_time IS NULL OR ds.start_time <= ?)
            AND (ds.end_time IS NULL OR ds.end_time >= ?)`, 
    [req.tenantId, req.tenantId, currentDay, currentTime, currentTime], (err, specials) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ specials: specials || [] });
  });
});

// Trending menu items (most ordered in last 7 days)
router.get('/api/public/menu/trending', (req, res) => {
  db.all(`SELECT mi.id, mi.name, mi.price, mi.image_url, mi.description, mi.category,
          COUNT(oi.id) as order_count
          FROM order_items oi
          INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
          INNER JOIN orders o ON oi.order_id = o.id
          WHERE o.created_at >= datetime('now', '-7 days')
            AND mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0
            AND o.tenant_id = ? AND mi.tenant_id = ? AND oi.tenant_id = ?
          GROUP BY mi.id
          ORDER BY order_count DESC
          LIMIT 8`, [req.tenantId, req.tenantId, req.tenantId], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ trending: items || [] });
  });
});

// Order feedback
router.post('/api/public/orders/:orderNumber/feedback', (req, res) => {
  const { rating, comment } = req.body;
  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5' });
  }
  db.get(`SELECT id, status FROM orders WHERE order_number = ? AND tenant_id = ?`, [req.params.orderNumber, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    db.run(`UPDATE orders SET feedback_rating = ?, feedback_comment = ? WHERE id = ? AND tenant_id = ?`,
      [rating, comment || null, order.id, req.tenantId], (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json({ success: true });
      });
  });
});

// Extract online ordering config from settings object
function getOnlineOrderingConfig(settings) {
  return {
    enabled_order_types: {
      dine_in: settings.order_type_dine_in_enabled !== 'false',
      takeaway: settings.order_type_takeaway_enabled !== 'false',
      delivery: settings.order_type_delivery_enabled !== 'false',
    },
    payment_methods: {
      cash: settings.payment_method_cash_enabled !== 'false',
      card: settings.payment_method_card_enabled !== 'false',
      online: settings.payment_method_online_enabled !== 'false',
    },
    table_ordering_mode: settings.table_ordering_mode || 'both',
    upsell_enabled: settings.upsell_enabled !== 'false',
    upsell_max_items: parseInt(settings.upsell_max_items || '5', 10),
    upsell_cart_enabled: settings.upsell_cart_enabled !== 'false',
    dine_in_pairing_enabled: settings.dine_in_pairing_enabled !== 'false',
    restaurant_open: settings.restaurant_open || null,
    restaurant_close: settings.restaurant_close || null,
  };
}

// Public restaurant info (no auth) - now tenant-aware
router.get('/api/public/restaurant', (req, res) => {
  if (req.tenant) {
    const tenant = req.tenant;
    const settings = tenant.settings || {};

    res.json({
      name: tenant.name || 'Restaurant',
      address: settings.restaurant_address || '',
      phone: settings.restaurant_phone || '',
      currency: settings.currency || 'NZD',
      currency_symbol: settings.currency_symbol || '$',
      tax_rate: parseFloat(settings.tax_rate || '15'),
      tax_inclusive: settings.tax_inclusive === 'true',
      branding: tenant.branding || {},
      ...getOnlineOrderingConfig(settings),
    });
  } else {
    db.all(`SELECT key, value FROM restaurant_settings`, (err, rows) => {
      const settings = {};
      (rows || []).forEach(r => { settings[r.key] = r.value; });
      res.json({
        name: settings.restaurant_name || 'TKawa Restaurant',
        address: settings.restaurant_address || '',
        phone: settings.restaurant_phone || '',
        currency: settings.currency || 'NZD',
        currency_symbol: settings.currency_symbol || '$',
        tax_rate: parseFloat(settings.tax_rate || '15'),
        tax_inclusive: settings.tax_inclusive === 'true',
        ...getOnlineOrderingConfig(settings),
      });
    });
  }
});

// Tenant-specific branding API
router.get('/api/public/tenant/:slug/branding', (req, res) => {
  const slug = req.params.slug;
  
  db.get(`SELECT * FROM tenants WHERE slug = ?`, [slug], (err, tenant) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    const branding = tenant.branding_json ? JSON.parse(tenant.branding_json) : {};
    const settings = tenant.settings_json ? JSON.parse(tenant.settings_json) : {};

    res.json({
      name: tenant.name,
      logo: branding.logo || null,
      primary_color: branding.primary_color || '#3B82F6',
      secondary_color: branding.secondary_color || '#1E40AF',
      font_family: branding.font_family || 'Inter',
      custom_css: branding.custom_css || null,
      favicon: branding.favicon || null,
      settings: settings
    });
  });
});

// ==================== STRIPE PAYMENT ====================

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
let stripe = null;
if (STRIPE_SECRET_KEY) {
  stripe = require('stripe')(STRIPE_SECRET_KEY);
}

// Create payment intent
router.post('/api/public/payments/create-intent', async (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Online payments are not configured. Please pay at the counter.' });
  const { amount, currency, order_number } = req.body;
  if (!amount || amount <= 0) return res.status(400).json({ error: 'Valid amount required' });
  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency: (currency || 'nzd').toLowerCase(),
      metadata: { order_number: order_number || '' },
      automatic_payment_methods: { enabled: true },
    });
    res.json({ clientSecret: paymentIntent.client_secret, paymentIntentId: paymentIntent.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Confirm payment and update order
router.post('/api/public/payments/confirm', async (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Online payments not configured' });
  const { payment_intent_id, order_id } = req.body;
  try {
    const pi = await stripe.paymentIntents.retrieve(payment_intent_id);
    if (pi.status === 'succeeded') {
      if (order_id) {
        db.run(`INSERT INTO payments (order_id, payment_method, amount, status, notes, tenant_id) VALUES (?, 'card_online', ?, 'completed', ?, ?)`,
          [order_id, pi.amount / 100, `Stripe PI: ${pi.id}`, req.tenantId]);
      }
      res.json({ success: true, status: pi.status });
    } else {
      res.json({ success: false, status: pi.status });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Check if Stripe is configured (public endpoint for the frontend)
router.get('/api/public/payments/config', (req, res) => {
  res.json({
    stripe_enabled: !!STRIPE_SECRET_KEY,
    publishable_key: process.env.STRIPE_PUBLISHABLE_KEY || null,
  });
});

// ==================== ORDER PLACEMENT ====================

// Public order placement (no auth)
router.post('/api/public/orders', (req, res) => {
  let customerId = null;
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded.type === 'customer') {
          customerId = decoded.id;
        }
      } catch (err) {
        // Invalid token, continue as guest
      }
    }
  }
  
  const { customer_name, customer_phone, order_type, items, delivery_address, special_instructions, split_payments, scheduled_time, tip_amount, payment_method } = req.body;
  if (!customer_name || !items || items.length === 0) {
    return res.status(400).json({ error: 'Customer name and items are required' });
  }

  const orderNum = `ON-${Date.now()}`;
  const oType = order_type || 'takeaway';
  let total = 0;
  items.forEach(i => { total += (i.price || 0) * (i.quantity || 1); });
  const tipValue = parseFloat(tip_amount) || 0;
  total += tipValue;

  db.get(
    `SELECT value FROM restaurant_settings WHERE key = 'tax_rate' AND (tenant_id = ? OR tenant_id IS NULL)
     ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END LIMIT 1`,
    [req.tenantId, req.tenantId],
    (err, taxRow) => {
    if (err) return res.status(500).json({ error: err.message });
    const taxRate = parseFloat(taxRow?.value || req.tenant?.settings?.tax_rate || '15');
    const taxAmount = (total - tipValue) * taxRate / (100 + taxRate);
    const subtotal = total - taxAmount - tipValue;

    let scheduledTimeValue = null;
    if (scheduled_time) {
      const scheduled = new Date(scheduled_time);
      const now = new Date();
      if (scheduled <= now) {
        return res.status(400).json({ error: 'Scheduled time must be in the future' });
      }
      scheduledTimeValue = scheduled_time;
    }

    db.run(
      `INSERT INTO orders (order_number, status, total_amount, subtotal, tax_amount, order_type, customer_name, customer_phone, customer_id, scheduled_time, tip_amount, tenant_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [orderNum, scheduledTimeValue ? 'scheduled' : 'pending', total, subtotal, taxAmount, oType, customer_name, customer_phone || null, customerId, scheduledTimeValue, tipValue, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        const orderId = this.lastID;

        if (oType === 'delivery' && delivery_address) {
          const zoneId = req.body.zone_id || null;
          db.run(`INSERT INTO deliveries (order_id, delivery_address, zone_id, status, tenant_id) VALUES (?, ?, ?, 'pending', ?)`, [orderId, delivery_address, zoneId, req.tenantId]);
        }

        if (items.length > 0) {
          let itemsProcessed = 0;
          const totalItems = items.length;
          
          const processItem = (itemIndex) => {
            if (itemIndex >= totalItems) {
              if (customerId) {
                db.run(`UPDATE customers 
                        SET total_orders = total_orders + 1,
                            total_spent = total_spent + ?,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = ? AND tenant_id = ?`,
                  [total, customerId, req.tenantId],
                  (err) => {
                    if (err) {
                      console.error('Error updating customer stats:', err);
                    }

                    const pointsToEarn = Math.floor(total * 0.1);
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
                            
                            let tier = 'Bronze';
                            if (newBalance >= 1000) {
                              tier = 'Gold';
                            } else if (newBalance >= 500) {
                              tier = 'Silver';
                            }
                            db.run(`UPDATE loyalty_points SET tier = ? WHERE customer_id = ? AND tenant_id = ?`, [tier, customerId, req.tenantId]);
                          }
                          db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                                  VALUES (?, ?, ?, ?, ?, ?)`,
                            [customerId, pointsToEarn, 'earned', orderId, `Points earned from order ${orderNum}`, req.tenantId]);
                        }
                      });
                    }
                  }
                );
              }
              
              if (split_payments && Array.isArray(split_payments) && split_payments.length > 0) {
                split_payments.forEach((split, index) => {
                  db.run(`INSERT INTO payments (order_id, payment_method, amount, status, notes, tenant_id)
                          VALUES (?, 'split', ?, 'pending', ?, ?)`,
                    [orderId, split.amount, `Split payment ${index + 1}/${split_payments.length} - ${split.name || 'Person ' + (index + 1)}`, req.tenantId]);
                });
              }

              if (getNotificationService() && (customer_name || customer_phone)) {
                db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
                  if (!err && order) {
                    db.all(`SELECT oi.*, mi.name as menu_item_name
                            FROM order_items oi
                            LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
                            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, items) => {
                      getNotificationService().notifyOrderPlaced({ ...order, customer_email: null, customer_phone }, items || []);
                    });
                  }
                });
              }

              const itemCount = items.length;
              const baseTime = oType === 'delivery' ? 45 : 20;
              const complexityTime = Math.ceil(itemCount * 2);
              const estimatedMinutes = baseTime + complexityTime;

              db.run(`UPDATE orders SET estimated_time = ? WHERE id = ? AND tenant_id = ?`, [`${estimatedMinutes} min`, orderId, req.tenantId]);

              getEmitUpdate()('orders:updated', null);
              res.status(201).json({ 
                order_id: orderId, 
                order_number: orderNum, 
                estimated_time: `${estimatedMinutes} min`,
                estimated_minutes: estimatedMinutes,
                points_earned: customerId ? Math.floor(total * 0.1) : 0
              });
              return;
            }
            
            const item = items[itemIndex];
            db.run(
              `INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
              [orderId, item.menu_item_id, item.quantity || 1, item.price, item.special_instructions || null, req.tenantId],
              function(err) {
                if (err) {
                  console.error('Error inserting order item:', err);
                  itemsProcessed++;
                  processItem(itemIndex + 1);
                  return;
                }
                
                const orderItemId = this.lastID;
                
                if (item.modifiers && Array.isArray(item.modifiers) && item.modifiers.length > 0) {
                  const modifierStmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                  let modifiersProcessed = 0;
                  
                  if (item.modifiers.length === 0) {
                    modifierStmt.finalize();
                    itemsProcessed++;
                    processItem(itemIndex + 1);
                  } else {
                    item.modifiers.forEach(modifierId => {
                      modifierStmt.run([orderItemId, modifierId, req.tenantId], (err) => {
                        if (err) console.error('Error inserting modifier:', err);
                        modifiersProcessed++;
                        if (modifiersProcessed === item.modifiers.length) {
                          modifierStmt.finalize();
                          itemsProcessed++;
                          processItem(itemIndex + 1);
                        }
                      });
                    });
                  }
                } else {
                  itemsProcessed++;
                  processItem(itemIndex + 1);
                }
              }
            );
          };
          
          processItem(0);
        } else {
          getEmitUpdate()('orders:updated', null);
          res.status(201).json({ order_id: orderId, order_number: orderNum, estimated_time: oType === 'delivery' ? '45 min' : '20 min' });
        }

        if (oType === 'delivery' && delivery_address) {
          db.run(`INSERT INTO deliveries (order_id, delivery_address, status, tenant_id) VALUES (?, ?, 'pending', ?)`, [orderId, delivery_address, req.tenantId]);
        }
      }
    );
  });
});

// Public order status tracking (no auth)
router.get('/api/public/orders/:orderNumber/status', (req, res) => {
  db.get(`SELECT id, order_number, status, order_type, total_amount, tip_amount, created_at, customer_name, estimated_time, feedback_rating, feedback_comment
          FROM orders WHERE order_number = ? AND tenant_id = ?`, [req.params.orderNumber, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all(`SELECT oi.quantity, oi.price, oi.menu_item_id, mi.name as item_name
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [order.id, req.tenantId], (err, items) => {
      res.json({ order, items: items || [] });
    });
  });
});

// ==================== QR TABLE ORDERING ====================

// Get menu for a table (no auth)
router.get('/api/public/tables/:tableId/menu', (req, res) => {
  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND is_active = 1 AND tenant_id = ?`, [req.params.tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });

    db.all(`SELECT mi.*, mc.name as category_name, mc.display_order
            FROM menu_items mi
            LEFT JOIN menu_categories mc ON mi.category = mc.name AND mc.tenant_id = ?
            WHERE mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0 AND mi.tenant_id = ?
            ORDER BY mc.display_order, mi.name`, [req.tenantId, req.tenantId], (err, items) => {
      db.all(`SELECT * FROM menu_categories WHERE is_active = 1 AND tenant_id = ? ORDER BY display_order`, [req.tenantId], (err, categories) => {
        db.all(`SELECT * FROM modifiers WHERE tenant_id = ?`, [req.tenantId], (err, modifiers) => {
          const settings = req.tenant?.settings || {};
          res.json({
            table,
            items: items || [],
            categories: categories || [],
            modifiers: modifiers || [],
            restaurant: {
              name: req.tenant?.name || settings.restaurant_name || 'Restaurant',
              currency_symbol: settings.currency_symbol || '$',
            }
          });
        });
      });
    });
  });
});

// Place order from QR (no auth)
router.post('/api/public/tables/:tableId/order', (req, res) => {
  const tableId = req.params.tableId;
  const { customer_name, items, special_instructions, tip_amount, customer_phone } = req.body;
  if (!items || items.length === 0) return res.status(400).json({ error: 'Items required' });

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND is_active = 1 AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });

    let total = 0;
    items.forEach(i => { total += (i.price || 0) * (i.quantity || 1); });
    const tipValue = parseFloat(tip_amount) || 0;
    total += tipValue;
    const orderNum = `QR-${Date.now()}`;

    const itemCount = items.reduce((s, i) => s + (i.quantity || 1), 0);
    const estimatedMinutes = 15 + Math.ceil(itemCount * 2);

    db.run(
      `INSERT INTO orders (order_number, status, total_amount, order_type, customer_name, customer_phone, table_id, covers, tip_amount, special_instructions, tenant_id)
       VALUES (?, 'pending', ?, 'dine_in', ?, ?, ?, 1, ?, ?, ?)`,
      [orderNum, total, customer_name || 'Table Guest', customer_phone || null, tableId, tipValue, special_instructions || null, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        const orderId = this.lastID;

        let itemsProcessed = 0;
        const processItem = (idx) => {
          if (idx >= items.length) {
            if (table.status === 'available') {
              db.run(`UPDATE restaurant_tables SET status = 'occupied', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId]);
              getEmitUpdate()('tables:updated', null);
            }
            getEmitUpdate()('orders:updated', null);
            res.status(201).json({
              order_id: orderId,
              order_number: orderNum,
              estimated_time: `${estimatedMinutes} min`,
              estimated_minutes: estimatedMinutes,
              table_number: table.table_number
            });
            return;
          }
          const item = items[idx];
          db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
            [orderId, item.menu_item_id, item.quantity || 1, item.price, item.special_instructions || null, req.tenantId],
            function(err2) {
              if (!err2 && item.modifiers && item.modifiers.length > 0) {
                const oiId = this.lastID;
                const stmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                item.modifiers.forEach(mid => stmt.run([oiId, mid, req.tenantId]));
                stmt.finalize(() => processItem(idx + 1));
              } else {
                processItem(idx + 1);
              }
            });
        };
        processItem(0);
      }
    );
  });
});

// ==================== CUSTOMER AUTHENTICATION API ====================

// Customer registration
router.post('/api/public/customers/register', async (req, res) => {
  const { name, email, phone, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }

  db.get(`SELECT id FROM customers WHERE tenant_id = ? AND (email = ? OR phone = ?)`, [req.tenantId, email, phone || ''], async (err, existing) => {
    if (err) return res.status(500).json({ error: err.message });
    if (existing) {
      return res.status(400).json({ error: 'Email or phone already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    db.run(
      `INSERT INTO customers (name, email, phone, password_hash, tenant_id) VALUES (?, ?, ?, ?, ?)`,
      [name, email, phone || null, passwordHash, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        const customerId = this.lastID;

        const token = jwt.sign(
          { id: customerId, email, type: 'customer', tenant_id: req.tenantId },
          JWT_SECRET,
          { expiresIn: '30d' }
        );

        db.get(`SELECT id, name, email, phone, address, created_at FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, customer) => {
          if (err) return res.status(500).json({ error: err.message });
          res.status(201).json({ token, customer });
        });
      }
    );
  });
});

// Customer login
router.post('/api/public/customers/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  db.get(`SELECT * FROM customers WHERE email = ? AND tenant_id = ?`, [email, req.tenantId], async (err, customer) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!customer) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!customer.password_hash) {
      return res.status(401).json({ error: 'Account not set up for login. Please register.' });
    }

    try {
      const validPassword = await bcrypt.compare(password, customer.password_hash);
      if (!validPassword) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    } catch (bcryptError) {
      return res.status(500).json({ error: 'Authentication error' });
    }

    const token = jwt.sign(
      { id: customer.id, email: customer.email, type: 'customer', tenant_id: req.tenantId },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    const { password_hash, ...customerData } = customer;
    res.json({ token, customer: customerData });
  });
});

// Get current customer (authenticated)
router.get('/api/public/customers/me', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.get(`SELECT id, name, email, phone, address, total_orders, total_spent, created_at FROM customers WHERE id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, customer) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    res.json(customer);
  });
});

// Update customer profile
router.put('/api/public/customers/me', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { name, phone, address } = req.body;
  const updates = [];
  const values = [];

  if (name) { updates.push('name = ?'); values.push(name); }
  if (phone !== undefined) { updates.push('phone = ?'); values.push(phone); }
  if (address !== undefined) { updates.push('address = ?'); values.push(address); }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }

  updates.push('updated_at = CURRENT_TIMESTAMP');
  values.push(req.user.id, req.tenantId);

  db.run(
    `UPDATE customers SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`,
    values,
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT id, name, email, phone, address, total_orders, total_spent, created_at FROM customers WHERE id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, customer) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(customer);
      });
    }
  );
});

// Get saved addresses
router.get('/api/public/customers/me/addresses', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.all(`SELECT * FROM customer_saved_addresses WHERE customer_id = ? AND tenant_id = ? ORDER BY is_default DESC, created_at DESC`, [req.user.id, req.tenantId], (err, addresses) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(addresses || []);
  });
});

// Add saved address
router.post('/api/public/customers/me/addresses', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { label, address, city, postcode, is_default } = req.body;

  if (!label || !address) {
    return res.status(400).json({ error: 'Label and address are required' });
  }

  if (is_default) {
    db.run(`UPDATE customer_saved_addresses SET is_default = 0 WHERE customer_id = ? AND tenant_id = ?`, [req.user.id, req.tenantId]);
  }

  db.run(
    `INSERT INTO customer_saved_addresses (customer_id, label, address, city, postcode, is_default, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [req.user.id, label, address, city || null, postcode || null, is_default ? 1 : 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT * FROM customer_saved_addresses WHERE id = ? AND tenant_id = ?`, [this.lastID, req.tenantId], (err, address) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json(address);
      });
    }
  );
});

// Get customer favorites
router.get('/api/public/customers/me/favorites', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.all(
    `SELECT mi.*, cf.created_at as favorited_at
     FROM customer_favorites cf
     INNER JOIN menu_items mi ON cf.menu_item_id = mi.id
     WHERE cf.customer_id = ? AND mi.is_available = 1 AND cf.tenant_id = ? AND mi.tenant_id = ?
     ORDER BY cf.created_at DESC`,
    [req.user.id, req.tenantId, req.tenantId],
    (err, favorites) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(favorites || []);
    }
  );
});

// Add favorite
router.post('/api/public/customers/me/favorites', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { menu_item_id } = req.body;
  if (!menu_item_id) {
    return res.status(400).json({ error: 'Menu item ID is required' });
  }

  db.run(
    `INSERT OR IGNORE INTO customer_favorites (customer_id, menu_item_id, tenant_id) VALUES (?, ?, ?)`,
    [req.user.id, menu_item_id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ message: 'Added to favorites' });
    }
  );
});

// Remove favorite
router.delete('/api/public/customers/me/favorites/:menuItemId', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.run(
    `DELETE FROM customer_favorites WHERE customer_id = ? AND menu_item_id = ? AND tenant_id = ?`,
    [req.user.id, req.params.menuItemId, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Removed from favorites' });
    }
  );
});

// ==================== DELIVERY ZONES API ====================

// Get all delivery zones (public)
router.get('/api/public/delivery-zones', (req, res) => {
  db.all(`SELECT * FROM delivery_zones WHERE is_active = 1 AND tenant_id = ? ORDER BY name`, [req.tenantId], (err, zones) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(zones || []);
  });
});

// Calculate delivery fee based on address/postcode
router.post('/api/public/delivery-zones/calculate-fee', (req, res) => {
  const { address, postcode, subtotal } = req.body;

  if (!address && !postcode) {
    return res.status(400).json({ error: 'Address or postcode is required' });
  }

  db.all(`SELECT * FROM delivery_zones WHERE is_active = 1 AND tenant_id = ?`, [req.tenantId], (err, zones) => {
    if (err) return res.status(500).json({ error: err.message });

    let matchedZone = null;
    if (postcode) {
      matchedZone = zones.find(zone => {
        const postcodes = zone.postcodes.split(',').map(p => p.trim());
        return postcodes.some(p => postcode.toString().startsWith(p) || postcode.toString().includes(p));
      });
    }

    if (!matchedZone && zones.length > 0) {
      matchedZone = zones[0];
    }

    if (!matchedZone) {
      return res.json({ zone: null, fee: 0, message: 'No delivery zones configured' });
    }

    if (subtotal && matchedZone.min_order_amount > 0 && subtotal < matchedZone.min_order_amount) {
      return res.json({
        zone: matchedZone,
        fee: matchedZone.base_fee || 0,
        min_order_required: matchedZone.min_order_amount,
        message: `Minimum order of $${matchedZone.min_order_amount} required for delivery`
      });
    }

    const fee = matchedZone.base_fee || 0;

    res.json({
      zone: matchedZone,
      fee: fee,
      zone_name: matchedZone.name
    });
  });
});

// Get customer order history
router.get('/api/public/customers/me/orders', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { status, limit = 50 } = req.query;
  let query = `SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id AND tenant_id = ?) as item_count
    FROM orders o
    WHERE o.customer_id = ? AND o.tenant_id = ?`;
  
  const params = [req.tenantId, req.user.id, req.tenantId];
  if (status) {
    query += ` AND o.status = ?`;
    params.push(status);
  }
  
  query += ` ORDER BY o.created_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, orders) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(orders || []);
  });
});

// Get single order with items for customer
router.get('/api/public/customers/me/orders/:orderId', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND customer_id = ? AND tenant_id = ?`, [req.params.orderId, req.user.id, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all(`SELECT oi.*, mi.name as menu_item_name, mi.image_url
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?
            ORDER BY oi.id ASC`, [order.id, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      const itemsWithModifiers = items.map(item => {
        return new Promise((resolve) => {
          db.all(`SELECT m.id, m.name, m.price_adjustment
                  FROM order_item_modifiers oim
                  INNER JOIN modifiers m ON oim.modifier_id = m.id
                  WHERE oim.order_item_id = ? AND oim.tenant_id = ?`, [item.id, req.tenantId], (err, modifiers) => {
            resolve({ ...item, modifiers: modifiers || [] });
          });
        });
      });

      Promise.all(itemsWithModifiers).then(itemsWithMods => {
        res.json({ order, items: itemsWithMods });
      });
    });
  });
});

// Get customer loyalty points
router.get('/api/public/customers/me/loyalty', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, points) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!points) {
      db.run(`INSERT INTO loyalty_points (customer_id, tenant_id) VALUES (?, ?)`, [req.user.id, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, newPoints) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json(newPoints);
        });
      });
    } else {
      res.json(points);
    }
  });
});

// Redeem loyalty points (for discount)
router.post('/api/public/customers/me/loyalty/redeem', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { points, orderId, notes } = req.body;

  if (!points || points <= 0) {
    return res.status(400).json({ error: 'Valid points amount is required' });
  }

  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, loyalty) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!loyalty || loyalty.points_balance < points) {
      return res.status(400).json({ error: 'Insufficient points balance' });
    }

    const newBalance = loyalty.points_balance - points;
    db.run(`UPDATE loyalty_points 
            SET points_balance = ?, updated_at = CURRENT_TIMESTAMP
            WHERE customer_id = ? AND tenant_id = ?`,
      [newBalance, req.user.id, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          [req.user.id, -points, 'redeemed', orderId || null, notes || 'Points redeemed', req.tenantId]);

        res.json({ 
          message: 'Points redeemed successfully',
          points_redeemed: points,
          new_balance: newBalance
        });
      }
    );
  });
});

// Call waiter from QR (no auth)
router.post('/api/public/tables/:tableId/call-waiter', (req, res) => {
  const tableId = req.params.tableId;
  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });
    getEmitUpdate()('waiter:call', { table_id: tableId, table_name: table.name, area: table.area_id, time: new Date().toISOString() });
    res.json({ success: true, message: 'Waiter has been notified' });
  });
});

// ==================== GROUP ORDERING ====================

function generateSessionCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

// Create group order session
router.post('/api/public/group-orders', (req, res) => {
  const { host_name, table_id } = req.body;
  if (!host_name) return res.status(400).json({ error: 'Host name required' });
  const sessionCode = generateSessionCode();
  db.run(`INSERT INTO group_orders (session_code, host_name, table_id, tenant_id) VALUES (?, ?, ?, ?)`,
    [sessionCode, host_name, table_id || null, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, session_code: sessionCode });
    });
});

// Get group order details
router.get('/api/public/group-orders/:code', (req, res) => {
  db.get(`SELECT * FROM group_orders WHERE session_code = ? AND tenant_id = ?`, [req.params.code, req.tenantId], (err, group) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!group) return res.status(404).json({ error: 'Group order not found' });
    db.all(`SELECT goi.*, mi.name as item_name, mi.image_url
            FROM group_order_items goi
            INNER JOIN menu_items mi ON goi.menu_item_id = mi.id
            WHERE goi.group_order_id = ? AND goi.tenant_id = ?
            ORDER BY goi.participant_name, goi.created_at`, [group.id, req.tenantId], (err2, items) => {
      const participants = {};
      (items || []).forEach(item => {
        if (!participants[item.participant_name]) participants[item.participant_name] = [];
        participants[item.participant_name].push(item);
      });
      const total = (items || []).reduce((s, i) => s + i.price * i.quantity, 0);
      res.json({ ...group, items: items || [], participants, total });
    });
  });
});

// Add items to group order
router.post('/api/public/group-orders/:code/items', (req, res) => {
  const { participant_name, items } = req.body;
  if (!participant_name || !items || items.length === 0) {
    return res.status(400).json({ error: 'Participant name and items required' });
  }
  db.get(`SELECT * FROM group_orders WHERE session_code = ? AND status = 'open' AND tenant_id = ?`, [req.params.code, req.tenantId], (err, group) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!group) return res.status(404).json({ error: 'Group order not found or closed' });

    const stmt = db.prepare(`INSERT INTO group_order_items (group_order_id, participant_name, menu_item_id, quantity, price, modifiers, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    items.forEach(item => {
      stmt.run([group.id, participant_name, item.menu_item_id, item.quantity || 1, item.price, JSON.stringify(item.modifiers || []), item.special_instructions || null, req.tenantId]);
    });
    stmt.finalize(() => {
      getEmitUpdate()(`group:${req.params.code}:updated`, null);
      res.json({ success: true });
    });
  });
});

// Close group order and place as real order
router.post('/api/public/group-orders/:code/checkout', (req, res) => {
  const { customer_name } = req.body;
  db.get(`SELECT * FROM group_orders WHERE session_code = ? AND status = 'open' AND tenant_id = ?`, [req.params.code, req.tenantId], (err, group) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!group) return res.status(404).json({ error: 'Group order not found or already closed' });

    db.all(`SELECT * FROM group_order_items WHERE group_order_id = ? AND tenant_id = ?`, [group.id, req.tenantId], (err2, items) => {
      if (!items || items.length === 0) return res.status(400).json({ error: 'No items in group order' });

      let total = items.reduce((s, i) => s + i.price * i.quantity, 0);
      const orderNum = group.table_id ? `GRP-${Date.now()}` : `GRP-${Date.now()}`;
      const oType = group.table_id ? 'dine_in' : 'takeaway';

      db.run(`INSERT INTO orders (order_number, status, total_amount, order_type, customer_name, table_id, special_instructions, tenant_id)
              VALUES (?, 'pending', ?, ?, ?, ?, ?, ?)`,
        [orderNum, total, oType, customer_name || group.host_name, group.table_id, `Group order ${group.session_code}`, req.tenantId],
        function(err3) {
          if (err3) return res.status(500).json({ error: err3.message });
          const orderId = this.lastID;

          const stmt = db.prepare(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`);
          items.forEach(item => {
            stmt.run([orderId, item.menu_item_id, item.quantity, item.price, item.special_instructions || `Added by ${item.participant_name}`, req.tenantId]);
          });
          stmt.finalize(() => {
            db.run(`UPDATE group_orders SET status = 'closed', closed_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [group.id, req.tenantId]);
            getEmitUpdate()('orders:updated', null);
            getEmitUpdate()(`group:${req.params.code}:updated`, { status: 'closed' });
            res.status(201).json({ order_id: orderId, order_number: orderNum });
          });
        });
    });
  });
});

// ==================== TABLE SESSION (running tab) ====================

// Generate a random 8-character guest code
function generateGuestCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

// GET /api/public/tables/:tableId/session
// Returns (or creates) an active table_session with a guest_code.
// Also returns the current active order summary for the table.
router.get('/api/public/tables/:tableId/session', (req, res) => {
  const { tableId } = req.params;
  db.get(
    `SELECT * FROM restaurant_tables WHERE id = ? AND is_active = 1 AND tenant_id = ?`,
    [tableId, req.tenantId],
    (err, table) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!table) return res.status(404).json({ error: 'Table not found' });

      // Find an active (unclosed) session for this table
      db.get(
        `SELECT ts.*, o.id as order_id, o.order_number, o.status as order_status, o.total_amount
         FROM table_sessions ts
         LEFT JOIN orders o ON o.id = ts.order_id
         WHERE ts.table_id = ? AND ts.closed_at IS NULL AND ts.tenant_id = ?
         ORDER BY ts.opened_at DESC LIMIT 1`,
        [tableId, req.tenantId],
        (err2, session) => {
          if (err2) return res.status(500).json({ error: err2.message });

          if (session && session.guest_code) {
            // Session already exists — return it
            if (!session.order_id) return res.json({ session_id: session.id, guest_code: session.guest_code, table_name: table.table_number, table });

            db.all(
              `SELECT oi.*, mi.name as item_name FROM order_items oi
               JOIN menu_items mi ON mi.id = oi.menu_item_id
               WHERE oi.order_id = ? AND oi.tenant_id = ?`,
              [session.order_id, req.tenantId],
              (err3, items) => {
                if (err3) return res.status(500).json({ error: err3.message });
                res.json({
                  session_id: session.id,
                  guest_code: session.guest_code,
                  table_name: table.table_number,
                  table,
                  order_id: session.order_id,
                  order_number: session.order_number,
                  order_status: session.order_status,
                  subtotal: session.total_amount || 0,
                  items: items || [],
                });
              }
            );
          } else {
            // No active session — create one with a guest_code
            const guestCode = generateGuestCode();
            if (session) {
              // Session exists but no guest_code — update it
              db.run(
                `UPDATE table_sessions SET guest_code = ? WHERE id = ?`,
                [guestCode, session.id],
                (err3) => {
                  if (err3) return res.status(500).json({ error: err3.message });
                  res.json({ session_id: session.id, guest_code: guestCode, table_name: table.table_number, table, order_id: null });
                }
              );
            } else {
              // Create brand new session
              db.run(
                `INSERT INTO table_sessions (table_id, guest_code, opened_at, tenant_id) VALUES (?, ?, CURRENT_TIMESTAMP, ?)`,
                [tableId, guestCode, req.tenantId],
                function (err3) {
                  if (err3) return res.status(500).json({ error: err3.message });
                  res.json({ session_id: this.lastID, guest_code: guestCode, table_name: table.table_number, table, order_id: null });
                }
              );
            }
          }
        }
      );
    }
  );
});

// GET /api/public/table-sessions/:guestCode
// Customer re-joins a table session by guest code (from QR URL or shared link).
router.get('/api/public/table-sessions/:guestCode', (req, res) => {
  const { guestCode } = req.params;
  db.get(
    `SELECT ts.*, rt.table_number, rt.id as table_id_val
     FROM table_sessions ts
     JOIN restaurant_tables rt ON rt.id = ts.table_id
     WHERE ts.guest_code = ? AND ts.closed_at IS NULL AND ts.tenant_id = ?`,
    [guestCode, req.tenantId],
    (err, session) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!session) return res.status(404).json({ error: 'Session not found or already closed' });

      if (!session.order_id) {
        return res.json({ session_id: session.id, table_name: session.table_number, table_id: session.table_id_val, order: null });
      }

      db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [session.order_id, req.tenantId], (err2, order) => {
        if (err2) return res.status(500).json({ error: err2.message });
        db.all(
          `SELECT oi.*, mi.name as item_name, mi.price as unit_price
           FROM order_items oi JOIN menu_items mi ON mi.id = oi.menu_item_id
           WHERE oi.order_id = ? AND oi.tenant_id = ?`,
          [session.order_id, req.tenantId],
          (err3, items) => {
            if (err3) return res.status(500).json({ error: err3.message });
            res.json({
              session_id: session.id,
              table_name: session.table_number,
              table_id: session.table_id_val,
              order: order ? { ...order, items: items || [] } : null,
            });
          }
        );
      });
    }
  );
});

// ==================== PUBLIC SPLIT PAYMENT ====================

// POST /api/public/orders/split-checkout
// Pre-order split: creates order in 'awaiting_payment' status, creates splits.
// Each person pays their share; when all paid the order moves to 'pending'.
router.post('/api/public/orders/split-checkout', (req, res) => {
  let customerId = null;
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    if (token) {
      try { const decoded = jwt.verify(token, JWT_SECRET); if (decoded.type === 'customer') customerId = decoded.id; } catch (_) {}
    }
  }

  const { customer_name, customer_phone, order_type, items, delivery_address, special_instructions, tip_amount, discount_id, discount_amount, splits } = req.body;
  if (!customer_name || !items || !items.length) return res.status(400).json({ error: 'Customer name and items are required' });
  if (!splits || !splits.length || splits.length < 2) return res.status(400).json({ error: 'At least 2 splits are required' });

  const orderNum = `ON-${Date.now()}`;
  const oType = order_type || 'takeaway';
  let total = 0;
  items.forEach(i => { total += (i.price || 0) * (i.quantity || 1); });
  const tipValue = parseFloat(tip_amount) || 0;
  const discountValue = parseFloat(discount_amount) || 0;
  total = Math.max(0, total - discountValue) + tipValue;

  db.get(
    `SELECT value FROM restaurant_settings WHERE key = 'tax_rate' AND (tenant_id = ? OR tenant_id IS NULL)
     ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END LIMIT 1`,
    [req.tenantId, req.tenantId],
    (err, taxRow) => {
      if (err) return res.status(500).json({ error: err.message });
      const taxRate = parseFloat(taxRow?.value || '15');
      const taxAmount = (total - tipValue) * taxRate / (100 + taxRate);
      const subtotal = total - taxAmount - tipValue;

      db.run(
        `INSERT INTO orders (order_number, status, total_amount, subtotal, tax_amount, order_type, customer_name, customer_phone, customer_id, tip_amount, split_mode, discount_id, discount_amount, tenant_id)
         VALUES (?, 'awaiting_payment', ?, ?, ?, ?, ?, ?, ?, ?, 'equal', ?, ?, ?)`,
        [orderNum, total, subtotal, taxAmount, oType, customer_name, customer_phone || null, customerId, tipValue, discount_id || null, discountValue || null, req.tenantId],
        function (insErr) {
          if (insErr) return res.status(500).json({ error: insErr.message });
          const orderId = this.lastID;

          // Insert order items
          const itemStmt = db.prepare(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`);
          items.forEach(it => {
            itemStmt.run([orderId, it.menu_item_id, it.quantity || 1, it.price, it.special_instructions || null, req.tenantId]);
          });
          itemStmt.finalize();

          if (oType === 'delivery' && delivery_address) {
            db.run(`INSERT INTO deliveries (order_id, delivery_address, status, tenant_id) VALUES (?, ?, 'pending', ?)`, [orderId, delivery_address, req.tenantId]);
          }

          // Create splits
          const taxRatio = taxAmount / (subtotal || 1);
          const splitStmt = db.prepare(
            `INSERT INTO order_splits (order_id, split_number, person_name, total_amount, subtotal, tax_amount, discount_amount, service_charge, tip_amount, status, tenant_id)
             VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'pending', ?)`
          );
          const createdSplits = [];
          splits.forEach((s, idx) => {
            const splitTotal = parseFloat(s.amount) || +(total / splits.length).toFixed(2);
            const splitSub = +(splitTotal / (1 + taxRatio)).toFixed(2);
            const splitTax = +(splitTotal - splitSub).toFixed(2);
            splitStmt.run([orderId, idx + 1, s.person_name || `Person ${idx + 1}`, splitTotal, splitSub, splitTax, req.tenantId], function () {
              createdSplits.push({ id: this.lastID, split_number: idx + 1, person_name: s.person_name || `Person ${idx + 1}`, total_amount: splitTotal, status: 'pending' });
            });
          });
          splitStmt.finalize(() => {
            getEmitUpdate()('orders:updated', null);
            res.status(201).json({
              order_id: orderId,
              order_number: orderNum,
              total_amount: total,
              splits: createdSplits,
            });
          });
        }
      );
    }
  );
});

// POST /api/public/orders/:orderId/split-request
// Creates splits for an order. Accepts equal/by_items/custom modes.
router.post('/api/public/orders/:orderId/split-request', (req, res) => {
  const { orderId } = req.params;
  const { mode, splits } = req.body; // splits: [{ person_name, items?: [{order_item_id, quantity}], amount? }]

  if (!mode || !splits || !splits.length) return res.status(400).json({ error: 'mode and splits are required' });

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (['completed', 'cancelled', 'refunded'].includes(order.status)) {
      return res.status(400).json({ error: 'Cannot split a completed or cancelled order' });
    }

    // Delete any existing pending splits first (allow re-split)
    db.run(`DELETE FROM order_splits WHERE order_id = ? AND status = 'pending'`, [orderId], (delErr) => {
      if (delErr) return res.status(500).json({ error: delErr.message });

      const totalAmount = order.total_amount || 0;
      const taxRate = order.tax_amount ? (order.tax_amount / (order.subtotal || totalAmount)) : 0;
      const stmt = db.prepare(
        `INSERT INTO order_splits (order_id, split_number, person_name, total_amount, subtotal, tax_amount, discount_amount, service_charge, tip_amount, status, tenant_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      );

      const createdSplits = [];
      let splitNum = 1;

      splits.forEach((s) => {
        let splitTotal;
        if (mode === 'equal') {
          splitTotal = +(totalAmount / splits.length).toFixed(2);
        } else if (mode === 'custom') {
          splitTotal = parseFloat(s.amount) || 0;
        } else {
          // by_items — sum items
          splitTotal = parseFloat(s.amount) || +(totalAmount / splits.length).toFixed(2);
        }
        const splitSubtotal = +(splitTotal / (1 + taxRate)).toFixed(2);
        const splitTax = +(splitTotal - splitSubtotal).toFixed(2);

        stmt.run(
          [orderId, splitNum, s.person_name || `Person ${splitNum}`, splitTotal, splitSubtotal, splitTax, 0, 0, 0, req.tenantId],
          function (runErr) {
            if (!runErr) createdSplits.push({ id: this.lastID, split_number: splitNum, person_name: s.person_name || `Person ${splitNum}`, total_amount: splitTotal, status: 'pending' });
          }
        );
        splitNum++;
      });

      stmt.finalize((finalErr) => {
        if (finalErr) return res.status(500).json({ error: finalErr.message });

        // Update split_mode on order
        db.run(`UPDATE orders SET split_mode = ? WHERE id = ? AND tenant_id = ?`, [mode, orderId, req.tenantId]);

        // For by_items mode — save order_split_items
        if (mode === 'by_items') {
          db.all(`SELECT id FROM order_splits WHERE order_id = ? ORDER BY split_number`, [orderId], (fetchErr, splitRows) => {
            if (fetchErr || !splitRows.length) return res.json({ splits: createdSplits });
            const itemStmt = db.prepare(`INSERT OR IGNORE INTO order_split_items (split_id, order_item_id, quantity) VALUES (?, ?, ?)`);
            splits.forEach((s, idx) => {
              const splitId = splitRows[idx]?.id;
              if (splitId && s.items) {
                s.items.forEach((it) => itemStmt.run([splitId, it.order_item_id, it.quantity || 1]));
              }
            });
            itemStmt.finalize(() => res.json({ splits: createdSplits }));
          });
        } else {
          res.json({ splits: createdSplits });
        }
      });
    });
  });
});

// GET /api/public/orders/:orderId/splits
// Returns all splits for an order with their payment status.
router.get('/api/public/orders/:orderId/splits', (req, res) => {
  const { orderId } = req.params;
  db.get(`SELECT id FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all(
      `SELECT os.*, GROUP_CONCAT(mi.name) as item_names
       FROM order_splits os
       LEFT JOIN order_split_items osi ON osi.split_id = os.id
       LEFT JOIN order_items oi ON oi.id = osi.order_item_id
       LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
       WHERE os.order_id = ? AND os.tenant_id = ?
       GROUP BY os.id
       ORDER BY os.split_number`,
      [orderId, req.tenantId],
      (err2, splits) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json(splits || []);
      }
    );
  });
});

// POST /api/public/orders/:orderId/splits/:splitId/pay
// Creates a Stripe PaymentIntent for a specific split and confirms payment.
router.post('/api/public/orders/:orderId/splits/:splitId/pay', async (req, res) => {
  const { orderId, splitId } = req.params;
  const { payment_method_id } = req.body;

  db.get(
    `SELECT os.*, o.order_number FROM order_splits os JOIN orders o ON o.id = os.order_id
     WHERE os.id = ? AND os.order_id = ? AND os.tenant_id = ?`,
    [splitId, orderId, req.tenantId],
    async (err, split) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!split) return res.status(404).json({ error: 'Split not found' });
      if (split.status === 'paid') return res.json({ status: 'paid', already_paid: true });

      if (!stripe) {
        // No Stripe configured — mark as paid directly (cash/counter payment)
        db.run(`UPDATE order_splits SET status = 'paid' WHERE id = ? AND tenant_id = ?`, [splitId, req.tenantId], (updErr) => {
          if (updErr) return res.status(500).json({ error: updErr.message });
          checkAllSplitsPaid(db, orderId, req.tenantId, getEmitUpdate());
          return res.json({ status: 'paid', paid: true });
        });
        return;
      }

      try {
        const settings = req.tenant?.settings || {};
        const currency = (settings.currency || 'NZD').toLowerCase();
        const pi = await stripe.paymentIntents.create({
          amount: Math.round(split.total_amount * 100),
          currency,
          payment_method: payment_method_id || undefined,
          confirm: !!payment_method_id,
          automatic_payment_methods: { enabled: !payment_method_id },
          metadata: { order_number: split.order_number, split_id: String(splitId), person_name: split.person_name || '' },
        });

        if (pi.status === 'succeeded') {
          db.run(
            `INSERT INTO payments (order_id, payment_method, amount, status, notes, tenant_id) VALUES (?, 'card_online', ?, 'completed', ?, ?)`,
            [orderId, split.total_amount, `Split #${split.split_number} — ${split.person_name || ''} | PI: ${pi.id}`, req.tenantId]
          );
          db.run(`UPDATE order_splits SET status = 'paid' WHERE id = ? AND tenant_id = ?`, [splitId, req.tenantId], () => {
            checkAllSplitsPaid(db, orderId, req.tenantId, getEmitUpdate());
          });
          return res.json({ status: 'paid', paid: true });
        }
        res.json({ client_secret: pi.client_secret, status: pi.status, paid: false });
      } catch (stripeErr) {
        res.status(500).json({ error: stripeErr.message });
      }
    }
  );
});

// Helper: check if all splits are paid → confirm order
function checkAllSplitsPaid(db, orderId, tenantId, emitUpdate) {
  db.get(
    `SELECT COUNT(*) as total, SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) as paid_count FROM order_splits WHERE order_id = ? AND tenant_id = ?`,
    [orderId, tenantId],
    (err, row) => {
      if (!err && row && row.total > 0 && row.total === row.paid_count) {
        // Check current order status to decide next status
        db.get(`SELECT status FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, tenantId], (e2, order) => {
          if (e2 || !order) return;
          // awaiting_payment → pending (pre-order split: now send to kitchen)
          // any other active status → completed (post-order split: bill settled)
          const nextStatus = order.status === 'awaiting_payment' ? 'pending' : 'completed';
          db.run(`UPDATE orders SET status = ? WHERE id = ? AND tenant_id = ?`, [nextStatus, orderId, tenantId], () => {
            if (emitUpdate) {
              emitUpdate('order:status-updated', { id: orderId, status: nextStatus });
              emitUpdate('orders:updated', null);
            }
          });
        });
      }
    }
  );
}

// ==================== PROMO / DISCOUNT CODE VALIDATION ====================

// GET /api/public/discounts/validate?code=XXX
router.get('/api/public/discounts/validate', (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).json({ error: 'code is required' });

  db.get(
    `SELECT * FROM discounts
     WHERE (code = ? OR name = ?) AND is_active = 1 AND tenant_id = ?
     AND (valid_from IS NULL OR DATE(valid_from) <= DATE('now'))
     AND (valid_until IS NULL OR DATE(valid_until) >= DATE('now'))
     LIMIT 1`,
    [code.trim().toUpperCase(), code.trim(), req.tenantId],
    (err, discount) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!discount) return res.json({ valid: false, message: 'Invalid or expired promo code' });
      res.json({
        valid: true,
        discount_id: discount.id,
        type: discount.type,        // 'percentage' | 'fixed'
        value: discount.value,      // e.g. 10 for 10% or $10
        description: discount.name,
        min_order_amount: discount.min_order_amount || 0,
      });
    }
  );
});

// ==================== POST-COMPLETION TIP ====================

// PUT /api/public/orders/:orderNumber/tip
// Allows customer to add a tip after order is completed (within 30 min).
router.put('/api/public/orders/:orderNumber/tip', (req, res) => {
  const { tip_amount } = req.body;
  const tip = parseFloat(tip_amount);
  if (!tip || tip <= 0) return res.status(400).json({ error: 'Valid tip_amount required' });

  db.get(
    `SELECT * FROM orders WHERE order_number = ? AND tenant_id = ?`,
    [req.params.orderNumber, req.tenantId],
    (err, order) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!order) return res.status(404).json({ error: 'Order not found' });
      if (order.status !== 'completed') return res.status(400).json({ error: 'Order is not completed' });

      // Only within 30 min of completion
      const completedAt = new Date(order.updated_at || order.created_at).getTime();
      if (Date.now() - completedAt > 30 * 60 * 1000) {
        return res.status(400).json({ error: 'Tip window has expired (30 min)' });
      }
      if ((order.tip_amount || 0) > 0) {
        return res.status(400).json({ error: 'A tip has already been recorded for this order' });
      }

      const newTotal = (order.total_amount || 0) + tip;
      db.run(
        `UPDATE orders SET tip_amount = ?, total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
        [tip, newTotal, order.id, req.tenantId],
        function (upErr) {
          if (upErr) return res.status(500).json({ error: upErr.message });
          getEmitUpdate()('order:status-updated', { id: order.id, tip_amount: tip, total_amount: newTotal });
          res.json({ success: true, tip_amount: tip, total_amount: newTotal });
        }
      );
    }
  );
});

return router;
};
