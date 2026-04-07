/**
 * Terminal Management API Routes
 * Handles terminal registration, listing, and management
 */

const express = require('express');
const router = express.Router();

module.exports = (db, authenticateToken, requireRole, terminalContext) => {
  // Register new terminal
  router.post('/api/terminals/register', authenticateToken, terminalContext(db), (req, res) => {
    const { device_id, terminal_name, location } = req.body;
    const tenantId = req.tenant?.id;
    const userId = req.user?.id;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    if (!device_id) {
      return res.status(400).json({ error: 'device_id is required' });
    }

    // Check if terminal already exists
    db.get(`SELECT * FROM terminals WHERE device_id = ? AND tenant_id = ?`, 
      [device_id, tenantId], 
      (err, existing) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        if (existing) {
          // Terminal exists, return it
          return res.json({
            id: existing.id,
            terminal_code: existing.terminal_code,
            terminal_name: existing.terminal_name,
            device_id: existing.device_id,
            is_new: false
          });
        }

        // Generate unique terminal code
        const terminalCode = `TERM-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
        const name = terminal_name || `Terminal ${terminalCode.split('-')[2]}`;
        const deviceType = req.headers['user-agent']?.includes('Mobile') ? 'mobile' : 'browser';

        // Determine next order_prefix (T1, T2, T3 …) for this tenant
        db.get(
          `SELECT COUNT(*) as cnt FROM terminals WHERE tenant_id = ?`,
          [tenantId],
          (cntErr, row) => {
            if (cntErr) return res.status(500).json({ error: cntErr.message });
            const orderPrefix = `T${(row?.cnt || 0) + 1}`;

            db.run(
              `INSERT INTO terminals
               (tenant_id, terminal_code, terminal_name, device_id, device_type,
                location, is_active, order_prefix, last_seen_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
              [tenantId, terminalCode, name, device_id, deviceType, location || null, 1, orderPrefix],
              function (err) {
                if (err) return res.status(500).json({ error: err.message });

                db.run(
                  `INSERT INTO terminal_activity
                   (terminal_id, user_id, action, resource_type, details_json)
                   VALUES (?, ?, ?, ?, ?)`,
                  [this.lastID, userId, 'terminal_registered', 'terminal',
                   JSON.stringify({ terminal_code: terminalCode, terminal_name: name, order_prefix: orderPrefix })]
                );

                res.status(201).json({
                  id:            this.lastID,
                  terminal_code: terminalCode,
                  terminal_name: name,
                  device_id,
                  order_prefix:  orderPrefix,
                  is_new:        true,
                });
              }
            );
          }
        );
      }
    );
  });

  // List terminals for tenant
  router.get('/api/terminals', authenticateToken, terminalContext(db), (req, res) => {
    const tenantId = req.tenant?.id;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    db.all(`SELECT t.*, 
            (SELECT COUNT(*) FROM terminal_sessions ts 
             WHERE ts.terminal_id = t.id AND ts.logged_out_at IS NULL) as active_sessions,
            (SELECT MAX(ts.logged_in_at) FROM terminal_sessions ts 
             WHERE ts.terminal_id = t.id) as last_session_at
            FROM terminals t
            WHERE t.tenant_id = ? AND t.is_active = 1
            ORDER BY t.last_seen_at DESC, t.created_at DESC`,
      [tenantId],
      (err, terminals) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Determine online status (last_seen_at within last 5 minutes)
        const now = new Date();
        const terminalsWithStatus = terminals.map(term => ({
          ...term,
          is_online: term.last_seen_at && 
            (now - new Date(term.last_seen_at)) < 5 * 60 * 1000
        }));

        res.json(terminalsWithStatus);
      }
    );
  });

  // ─── List online peers (must be before /:id to avoid param collision) ────
  router.get('/api/terminals/peers', authenticateToken, terminalContext(db), (req, res) => {
    const tenantId = req.tenant?.id || req.user?.tenant_id;
    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    db.all(
      `SELECT id, terminal_code, terminal_name, order_prefix, is_leader,
              device_type, location, last_seen_at
       FROM terminals
       WHERE tenant_id = ? AND is_active = 1
         AND last_seen_at >= datetime('now', '-30 seconds')
       ORDER BY id ASC`,
      [tenantId],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
      }
    );
  });

  // Get single terminal
  router.get('/api/terminals/:id', authenticateToken, terminalContext(db), (req, res) => {
    const terminalId = req.params.id;
    const tenantId = req.tenant?.id;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    db.get(`SELECT * FROM terminals WHERE id = ? AND tenant_id = ?`, 
      [terminalId, tenantId], 
      (err, terminal) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!terminal) {
          return res.status(404).json({ error: 'Terminal not found' });
        }

        res.json(terminal);
      }
    );
  });

  // Update terminal
  router.put('/api/terminals/:id', authenticateToken, terminalContext(db), (req, res) => {
    const terminalId = req.params.id;
    const tenantId = req.tenant?.id;
    const { terminal_name, location, is_active } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    // Verify terminal belongs to tenant
    db.get(`SELECT * FROM terminals WHERE id = ? AND tenant_id = ?`, 
      [terminalId, tenantId], 
      (err, terminal) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!terminal) {
          return res.status(404).json({ error: 'Terminal not found' });
        }

        const updates = [];
        const values = [];

        if (terminal_name !== undefined) {
          updates.push('terminal_name = ?');
          values.push(terminal_name);
        }
        if (location !== undefined) {
          updates.push('location = ?');
          values.push(location);
        }
        if (is_active !== undefined) {
          updates.push('is_active = ?');
          values.push(is_active ? 1 : 0);
        }

        if (updates.length === 0) {
          return res.status(400).json({ error: 'No updates provided' });
        }

        updates.push('updated_at = CURRENT_TIMESTAMP');
        values.push(terminalId);

        db.run(`UPDATE terminals SET ${updates.join(', ')} WHERE id = ?`,
          values,
          function(err) {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            // Log activity
            db.run(`INSERT INTO terminal_activity 
                    (terminal_id, user_id, action, resource_type, details_json)
                    VALUES (?, ?, ?, ?, ?)`,
              [terminalId, req.user.id, 'terminal_updated', 'terminal', 
               JSON.stringify({ updates })]);

            res.json({ message: 'Terminal updated successfully' });
          }
        );
      }
    );
  });

  // Deactivate terminal
  router.delete('/api/terminals/:id', authenticateToken, terminalContext(db), (req, res) => {
    const terminalId = req.params.id;
    const tenantId = req.tenant?.id;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    // Verify terminal belongs to tenant
    db.get(`SELECT * FROM terminals WHERE id = ? AND tenant_id = ?`, 
      [terminalId, tenantId], 
      (err, terminal) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!terminal) {
          return res.status(404).json({ error: 'Terminal not found' });
        }

        // Soft delete - set is_active = 0
        db.run(`UPDATE terminals SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [terminalId],
          function(err) {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            // Log activity
            db.run(`INSERT INTO terminal_activity 
                    (terminal_id, user_id, action, resource_type, details_json)
                    VALUES (?, ?, ?, ?, ?)`,
              [terminalId, req.user.id, 'terminal_deactivated', 'terminal', 
               JSON.stringify({})]);

            res.json({ message: 'Terminal deactivated successfully' });
          }
        );
      }
    );
  });

  // Get terminal sessions
  router.get('/api/terminals/:id/sessions', authenticateToken, terminalContext(db), (req, res) => {
    const terminalId = req.params.id;
    const tenantId = req.tenant?.id;
    const { limit = 50 } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    // Verify terminal belongs to tenant
    db.get(`SELECT * FROM terminals WHERE id = ? AND tenant_id = ?`, 
      [terminalId, tenantId], 
      (err, terminal) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!terminal) {
          return res.status(404).json({ error: 'Terminal not found' });
        }

        db.all(`SELECT ts.*, u.username, u.role
                FROM terminal_sessions ts
                LEFT JOIN users u ON ts.user_id = u.id
                WHERE ts.terminal_id = ?
                ORDER BY ts.logged_in_at DESC
                LIMIT ?`,
          [terminalId, parseInt(limit)],
          (err, sessions) => {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            res.json(sessions);
          }
        );
      }
    );
  });

  // Get terminal activity log
  router.get('/api/terminals/:id/activity', authenticateToken, terminalContext(db), (req, res) => {
    const terminalId = req.params.id;
    const tenantId = req.tenant?.id;
    const { limit = 100 } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant context required' });
    }

    // Verify terminal belongs to tenant
    db.get(`SELECT * FROM terminals WHERE id = ? AND tenant_id = ?`, 
      [terminalId, tenantId], 
      (err, terminal) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!terminal) {
          return res.status(404).json({ error: 'Terminal not found' });
        }

        db.all(`SELECT ta.*, u.username
                FROM terminal_activity ta
                LEFT JOIN users u ON ta.user_id = u.id
                WHERE ta.terminal_id = ?
                ORDER BY ta.created_at DESC
                LIMIT ?`,
          [terminalId, parseInt(limit)],
          (err, activities) => {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            res.json(activities);
          }
        );
      }
    );
  });

  // ─── Heartbeat ────────────────────────────────────────────────────────────
  // Called every ~10 s by each terminal. Updates last_seen_at and returns peer list.
  router.post('/api/terminals/heartbeat', authenticateToken, (req, res) => {
    const { terminal_code, device_id } = req.body;
    const tenantId = req.tenant?.id || req.user?.tenant_id;

    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    const identifier = terminal_code || device_id;
    if (!identifier) return res.status(400).json({ error: 'terminal_code or device_id required' });

    const whereClause = terminal_code
      ? 'terminal_code = ? AND tenant_id = ?'
      : 'device_id = ? AND tenant_id = ?';

    db.get(`SELECT * FROM terminals WHERE ${whereClause}`, [identifier, tenantId], (err, terminal) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!terminal) return res.status(404).json({ error: 'Terminal not found' });

      // Update last_seen_at
      db.run(
        `UPDATE terminals SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [terminal.id]
      );

      // Return list of online peers (last_seen within 30 s)
      db.all(
        `SELECT id, terminal_code, terminal_name, order_prefix, is_leader, last_seen_at
         FROM terminals
         WHERE tenant_id = ? AND is_active = 1 AND id != ?
           AND last_seen_at >= datetime('now', '-30 seconds')`,
        [tenantId, terminal.id],
        (err2, peers) => {
          if (err2) return res.status(500).json({ error: err2.message });

          res.json({
            terminal_id:   terminal.id,
            terminal_code: terminal.terminal_code,
            order_prefix:  terminal.order_prefix,
            is_leader:     !!terminal.is_leader,
            peers:         peers || [],
          });
        }
      );
    });
  });

  // ─── Bulk sync (offline order flush) ─────────────────────────────────────
  // Accepts an array of orders created while the terminal was offline.
  // Each order must have an `offline_id` for deduplication.
  router.post('/api/terminals/bulk-sync', authenticateToken, (req, res) => {
    const { orders } = req.body;
    const tenantId  = req.tenant?.id || req.user?.tenant_id;
    const userId    = req.user?.id;

    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });
    if (!Array.isArray(orders) || orders.length === 0)
      return res.status(400).json({ error: 'orders array is required' });

    const results = [];
    let processed = 0;

    const finish = () => {
      if (processed === orders.length) res.json({ results });
    };

    for (const order of orders) {
      const offlineId = order.offline_id;

      if (!offlineId) {
        results.push({ offline_id: null, status: 'error', error: 'Missing offline_id' });
        processed++;
        finish();
        continue;
      }

      // Check duplicate
      db.get(
        `SELECT id FROM offline_sync_queue WHERE offline_id = ?`,
        [offlineId],
        (err, existing) => {
          if (err || existing) {
            results.push({ offline_id: offlineId, status: existing ? 'duplicate' : 'error', server_order_id: existing?.server_order_id });
            processed++;
            finish();
            return;
          }

          // Insert the real order
          const items = order.items || [];
          db.run(
            `INSERT INTO orders
              (order_number, tenant_id, table_id, status, total_amount,
               order_type, customer_id, waiter_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              offlineId,  // use offline_id as order_number — guaranteed unique
              tenantId,
              order.table_id || null,
              order.status || 'pending',
              order.total_amount || 0,
              order.order_type || 'dine_in',
              order.customer_id || null,
              userId,
              order.created_at || new Date().toISOString(),
            ],
            function (err2) {
              if (err2) {
                db.run(
                  `INSERT INTO offline_sync_queue
                    (tenant_id, terminal_id, offline_id, order_data, status, error_message)
                   VALUES (?, ?, ?, ?, 'error', ?)`,
                  [tenantId, order.terminal_id || 0, offlineId, JSON.stringify(order), err2.message]
                );
                results.push({ offline_id: offlineId, status: 'error', error: err2.message });
                processed++;
                finish();
                return;
              }

              const serverOrderId = this.lastID;

              // Insert order items
              for (const item of items) {
                db.run(
                  `INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id)
                   VALUES (?, ?, ?, ?, ?, ?)`,
                  [serverOrderId, item.menu_item_id, item.quantity || 1,
                   item.unit_price || item.price || 0,
                   item.notes || item.special_instructions || null,
                   tenantId]
                );
              }

              // Mark as synced in queue
              db.run(
                `INSERT INTO offline_sync_queue
                  (tenant_id, terminal_id, offline_id, order_data, status, server_order_id, synced_at)
                 VALUES (?, ?, ?, ?, 'synced', ?, CURRENT_TIMESTAMP)`,
                [tenantId, order.terminal_id || 0, offlineId, JSON.stringify(order), serverOrderId]
              );

              results.push({ offline_id: offlineId, status: 'synced', server_order_id: serverOrderId });
              processed++;
              finish();
            }
          );
        }
      );
    }
  });

  return router;
};
