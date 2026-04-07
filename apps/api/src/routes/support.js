/**
 * Support Tickets API Routes
 * Manage support tickets for tenants
 */

const express = require('express');
const router = express.Router();
const TicketService = require('../services/ticketService');
const authenticateSuperAdmin = require('../middleware/superAdminAuth');

module.exports = (db, authenticateToken, requireRole) => {
  // Initialize ticket service (notification service will be passed if available)
  let notificationService = null;
  try {
    const NotificationService = require('../services/notificationService');
    notificationService = new NotificationService(db);
  } catch (e) {
    // Notification service not available
  }
  const ticketService = new TicketService(db, notificationService);
  // Super admin JWT only (tenant admin ticket list is not implemented here)
  const authenticateSuperAdminOnly = authenticateSuperAdmin;

  // Get all tickets with filters
  router.get('/api/saas/support/tickets', authenticateSuperAdminOnly, (req, res) => {
    const { status, priority, category, tenant_id, assigned_to, search } = req.query;
    let query = `SELECT 
      st.*,
      t.name as tenant_name,
      t.slug as tenant_slug,
      u.username as user_username,
      u.email as user_email,
      a.username as assigned_username
    FROM support_tickets st
    LEFT JOIN tenants t ON st.tenant_id = t.id
    LEFT JOIN users u ON st.user_id = u.id
    LEFT JOIN users a ON st.assigned_to = a.id
    WHERE 1=1`;
    const params = [];

    if (status) {
      query += ` AND st.status = ?`;
      params.push(status);
    }
    if (priority) {
      query += ` AND st.priority = ?`;
      params.push(priority);
    }
    if (category) {
      query += ` AND st.category = ?`;
      params.push(category);
    }
    if (tenant_id) {
      query += ` AND st.tenant_id = ?`;
      params.push(tenant_id);
    }
    if (assigned_to) {
      query += ` AND st.assigned_to = ?`;
      params.push(assigned_to);
    }
    if (search) {
      query += ` AND (st.title LIKE ? OR st.description LIKE ? OR t.name LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    query += ` ORDER BY 
      CASE st.priority 
        WHEN 'critical' THEN 1
        WHEN 'high' THEN 2
        WHEN 'medium' THEN 3
        WHEN 'low' THEN 4
      END,
      st.created_at DESC`;

    db.all(query, params, (err, tickets) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(tickets || []);
    });
  });

  // Get ticket statistics
  router.get('/api/saas/support/tickets/stats', authenticateSuperAdminOnly, (req, res) => {
    db.all(`SELECT 
      status,
      priority,
      COUNT(*) as count
    FROM support_tickets
    GROUP BY status, priority`, (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const stats = {
        total: 0,
        by_status: {},
        by_priority: {},
        open: 0,
        in_progress: 0,
        resolved: 0,
        closed: 0
      };

      rows.forEach(row => {
        stats.total += row.count;
        stats.by_status[row.status] = (stats.by_status[row.status] || 0) + row.count;
        stats.by_priority[row.priority] = (stats.by_priority[row.priority] || 0) + row.count;
        
        if (row.status === 'open') stats.open += row.count;
        if (row.status === 'in_progress') stats.in_progress += row.count;
        if (row.status === 'resolved') stats.resolved += row.count;
        if (row.status === 'closed') stats.closed += row.count;
      });

      res.json(stats);
    });
  });

  // Get single ticket
  router.get('/api/saas/support/tickets/:id', authenticateSuperAdminOnly, (req, res) => {
    const ticketId = req.params.id;

    db.get(`SELECT 
      st.*,
      t.name as tenant_name,
      t.slug as tenant_slug,
      t.plan as tenant_plan,
      u.username as user_username,
      u.email as user_email,
      a.username as assigned_username,
      a.email as assigned_email
    FROM support_tickets st
    LEFT JOIN tenants t ON st.tenant_id = t.id
    LEFT JOIN users u ON st.user_id = u.id
    LEFT JOIN users a ON st.assigned_to = a.id
    WHERE st.id = ?`, [ticketId], (err, ticket) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!ticket) {
        return res.status(404).json({ error: 'Ticket not found' });
      }
      res.json(ticket);
    });
  });

  // ==================== TENANT-FACING SUPPORT TICKET ENDPOINTS ====================

  // List tickets for the current tenant user
  router.get('/api/support/my-tickets', authenticateToken, (req, res) => {
    const userId = req.user.id;
    const tenantId = req.tenantId != null && req.tenantId !== undefined
      ? Number(req.tenantId)
      : (req.tenant && req.tenant.id != null ? Number(req.tenant.id) : null);

    let query = `SELECT st.*, u.username as user_username
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE st.user_id = ?`;
    const params = [userId];

    if (tenantId != null && !Number.isNaN(tenantId)) {
      query += ` AND st.tenant_id = ?`;
      params.push(tenantId);
    }
    query += ` ORDER BY st.created_at DESC`;

    db.all(query, params, (err, tickets) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(tickets || []);
    });
  });

  // Get a single ticket (tenant user can only see their own)
  router.get('/api/support/my-tickets/:id', authenticateToken, (req, res) => {
    const userId = req.user.id;
    db.get(`SELECT st.*, u.username as user_username
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE st.id = ? AND st.user_id = ?`, [req.params.id, userId], (err, ticket) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
      res.json(ticket);
    });
  });

  // Create ticket from tenant side
  router.post('/api/support/my-tickets', authenticateToken, (req, res) => {
    const { title, description, category, priority } = req.body;
    const userId = req.user.id;

    if (!title || !description) {
      return res.status(400).json({ error: 'Title and description are required' });
    }

    const fromContext = req.tenantId != null && req.tenantId !== undefined
      ? Number(req.tenantId)
      : (req.tenant && req.tenant.id != null ? Number(req.tenant.id) : null);

    const insertTicket = (tenantId) => {
      db.run(`INSERT INTO support_tickets
        (tenant_id, user_id, title, description, category, priority, status)
        VALUES (?, ?, ?, ?, ?, ?, 'open')`,
        [tenantId, userId, title, description, category || 'general', priority || 'medium'],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          ticketService.processNewTicket(this.lastID).catch(e => console.error('Ticket processing error:', e));
          res.status(201).json({ id: this.lastID, message: 'Ticket created successfully' });
        }
      );
    };

    if (fromContext != null && !Number.isNaN(fromContext)) {
      db.get(
        `SELECT id FROM tenant_users WHERE user_id = ? AND tenant_id = ?`,
        [userId, fromContext],
        (err, tu) => {
          if (err) return res.status(500).json({ error: err.message });
          if (!tu) return res.status(403).json({ error: 'You do not have access to this tenant' });
          insertTicket(fromContext);
        }
      );
      return;
    }

    db.all(
      `SELECT tenant_id FROM tenant_users WHERE user_id = ? ORDER BY is_owner DESC`,
      [userId],
      (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!rows || rows.length === 0) {
          return res.status(400).json({ error: 'Tenant context required. Join a tenant or set X-Tenant-ID.' });
        }
        if (rows.length > 1) {
          return res.status(400).json({
            error: 'Multiple tenants',
            message: 'Select a tenant (X-Tenant-ID header or login with tenant context) before creating a ticket.'
          });
        }
        insertTicket(rows[0].tenant_id);
      }
    );
  });

  // ==================== SUPER ADMIN / ADMIN SUPPORT TICKET ENDPOINTS ====================

  // Create ticket (called by super admin or tenant admin with membership)
  router.post('/api/saas/support/tickets', authenticateToken, (req, res) => {
    const { tenant_id, title, description, category, priority } = req.body;
    // Super admins are not in users table; tickets use NULL user_id for platform-created rows
    const userId = req.superAdmin ? null : req.user?.id;

    if (!title || !description) {
      return res.status(400).json({ error: 'Title and description are required' });
    }

    if (!req.superAdmin && !req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let finalTenantId = tenant_id;
    if (!tenant_id) {
      return res.status(400).json({ error: 'Tenant ID is required' });
    }

    // Verify user belongs to tenant (unless super admin)
    if (!req.superAdmin) {
      db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ?`,
        [userId, tenant_id], (err, tenantUser) => {
          if (err) return res.status(500).json({ error: err.message });
          if (!tenantUser) return res.status(403).json({ error: 'Access denied' });
          createTicket();
        });
    } else {
      createTicket();
    }

    function createTicket() {
      db.run(`INSERT INTO support_tickets 
        (tenant_id, user_id, title, description, category, priority, status)
        VALUES (?, ?, ?, ?, ?, ?, 'open')`,
        [finalTenantId, userId, title, description, category || 'technical', priority || 'medium'],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });

          ticketService.processNewTicket(this.lastID).catch(err => {
            console.error('Error processing new ticket:', err);
          });

          res.status(201).json({ id: this.lastID, message: 'Ticket created successfully' });
        }
      );
    }
  });

  // Update ticket
  router.put('/api/saas/support/tickets/:id', authenticateSuperAdmin, (req, res) => {
    const ticketId = req.params.id;
      const { status, priority, assigned_to, resolution_notes } = req.body;

    const updates = [];
    const params = [];

    if (status !== undefined) {
      updates.push('status = ?');
      params.push(status);
      if (status === 'resolved' || status === 'closed') {
        updates.push('resolved_at = CURRENT_TIMESTAMP');
      }
    }
    if (priority !== undefined) {
      updates.push('priority = ?');
      params.push(priority);
    }
    if (assigned_to !== undefined) {
      updates.push('assigned_to = ?');
      params.push(assigned_to);
    }
    if (resolution_notes !== undefined) {
      updates.push('resolution_notes = ?');
      params.push(resolution_notes);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(ticketId);

    db.run(`UPDATE support_tickets SET ${updates.join(', ')} WHERE id = ?`, params, function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Ticket not found' });
      }

      res.json({ message: 'Ticket updated successfully' });
    });
  });

  // Resolve ticket
  router.post('/api/saas/support/tickets/:id/resolve', authenticateSuperAdmin, (req, res) => {
    const ticketId = req.params.id;
      const { resolution_notes } = req.body;

    db.run(`UPDATE support_tickets 
      SET status = 'resolved', 
          resolution_notes = ?,
          resolved_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`,
      [resolution_notes || '', ticketId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Ticket not found' });
        }

        res.json({ message: 'Ticket resolved successfully' });
      }
    );
  });

  return router;
};
