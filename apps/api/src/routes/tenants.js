/**
 * Tenant Management API Routes
 * CRUD operations for tenants, suspend, usage metrics
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const router = express.Router();
const bcrypt = require('bcryptjs');
const menuImportOcr = require('../services/menuImportOcr');

const menuImportStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const safe = (file.originalname || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `menu-import-saas-${Date.now()}-${safe}`);
  },
});
const menuImportUpload = multer({
  storage: menuImportStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const okExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(ext);
    const okMime =
      file.mimetype === 'application/pdf' ||
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    if (okExt && okMime) return cb(null, true);
    cb(new Error('Only JPEG, PNG, WebP, and PDF files are allowed'));
  },
});

function enrichTenantHealth(db, tenant, callback) {
  const { getPlanLimits } = require('../middleware/featureGate');
  const plan = tenant.plan || 'basic';
  const limits = getPlanLimits(plan);
  let score = 100;
  const reasons = [];
  const st = tenant.subscription_status;
  if (st === 'suspended' || st === 'cancelled') {
    score -= 35;
    reasons.push('subscription_inactive');
  }
  if (tenant.onboarding_status === 'pending_setup') {
    score -= 12;
    reasons.push('onboarding_pending');
  }
  db.get(
    `SELECT COUNT(*) as c FROM support_tickets WHERE tenant_id = ? AND status IN ('open','in_progress')`,
    [tenant.id],
    (err, trow) => {
      const tc = !err && trow ? trow.c : 0;
      if (tc > 2) {
        score -= Math.min(25, 5 + (tc - 2) * 4);
        reasons.push('open_support_tickets');
      }
      db.get(
        `SELECT COUNT(*) as c FROM orders WHERE tenant_id = ? AND created_at >= date('now','start of month')`,
        [tenant.id],
        (e2, orow) => {
          const oc = !e2 && orow ? orow.c : 0;
          if (oc === 0 && (st === 'active' || st === 'trial')) {
            score -= 10;
            reasons.push('no_orders_this_month');
          }
          db.get(`SELECT COUNT(*) as c FROM users WHERE tenant_id = ?`, [tenant.id], (e3, urow) => {
            const uc = !e3 && urow ? urow.c : 0;
            const maxU = limits.max_users;
            if (maxU > 0 && uc > maxU) {
              score -= 15;
              reasons.push('over_user_limit');
            }
            let tier = 'healthy';
            if (score < 45) tier = 'at_risk';
            else if (score < 72) tier = 'watch';
            callback(null, {
              ...tenant,
              health_score: Math.max(0, Math.round(score)),
              health_tier: tier,
              health_reasons: reasons,
              usage_hint: { users: uc, orders_this_month: oc, open_tickets: tc },
            });
          });
        }
      );
    }
  );
}

module.exports = (db, authenticateToken, requireRole, { emitUpdate } = {}) => {
  const authenticateSuperAdmin = require('../middleware/superAdminAuth');
  
  // Get all tenants (Super admin only)
  router.get('/api/saas/tenants', authenticateSuperAdmin, (req, res) => {
    const { status, plan, search } = req.query;
    let query = `SELECT * FROM tenants WHERE 1=1`;
    const params = [];

    if (status) {
      query += ` AND subscription_status = ?`;
      params.push(status);
    }
    if (plan) {
      query += ` AND plan = ?`;
      params.push(plan);
    }
    if (search) {
      query += ` AND (name LIKE ? OR slug LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }

    query += ` ORDER BY created_at DESC`;

    db.all(query, params, (err, tenants) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      const list = tenants || [];
      if (req.query.include_health !== '1') {
        return res.json(list);
      }
      if (list.length === 0) return res.json([]);
      let pending = list.length;
      const out = [];
      list.forEach((t) => {
        enrichTenantHealth(db, t, (e, row) => {
          out.push(e ? { ...t, health_score: null, health_tier: 'unknown', health_reasons: [] } : row);
          pending -= 1;
          if (pending === 0) {
            out.sort((a, b) => (a.health_score ?? 999) - (b.health_score ?? 999));
            let final = out;
            const ht = req.query.health_tier;
            if (ht && ['healthy', 'watch', 'at_risk'].includes(ht)) {
              final = out.filter((t) => t.health_tier === ht);
            }
            res.json(final);
          }
        });
      });
    });
  });

  // Get single tenant (super admin JWT or tenant member JWT — see authenticateToken in index.js)
  router.get('/api/saas/tenants/:id', authenticateToken, (req, res) => {
    const tenantId = req.params.id;
    const userId = req.user?.id;
    const isSuperAdmin = !!req.superAdmin;

    // Function to fetch tenant
    const fetchTenant = () => {
      db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (!tenant) {
          return res.status(404).json({ error: 'Tenant not found' });
        }

        // Parse JSON fields
        if (tenant.branding_json) {
          try {
            tenant.branding = JSON.parse(tenant.branding_json);
          } catch (e) {
            tenant.branding = {};
          }
        }
        if (tenant.settings_json) {
          try {
            tenant.settings = JSON.parse(tenant.settings_json);
          } catch (e) {
            tenant.settings = {};
          }
        }

        res.json(tenant);
      });
    };

    // If super admin, fetch directly
    if (isSuperAdmin) {
      fetchTenant();
    } else {
      // Verify user is tenant owner first
      db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ?`, [userId, tenantId], (err, tenantUser) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        if (!tenantUser) {
          return res.status(403).json({ error: 'Access denied' });
        }

        fetchTenant();
      });
    }
  });

  // Create new tenant (public signup)
  router.post('/api/public/tenants/signup', (req, res) => {
    console.log('Signup request received:', { body: req.body, path: req.path });
    const { name, slug, email, password, plan = 'basic' } = req.body;

    if (!name || !slug || !email || !password) {
      console.log('Missing required fields:', { name: !!name, slug: !!slug, email: !!email, password: !!password });
      return res.status(400).json({ error: 'Name, slug, email, and password are required' });
    }

    // Validate slug format
    if (!/^[a-z0-9-]+$/.test(slug)) {
      console.log('Invalid slug format:', slug);
      return res.status(400).json({ error: 'Slug must contain only lowercase letters, numbers, and hyphens' });
    }

    // Check if slug already exists
    db.get(`SELECT id FROM tenants WHERE slug = ?`, [slug], (err, existing) => {
      if (err) {
        console.error('Database error checking slug:', err);
        return res.status(500).json({ error: err.message });
      }
      if (existing) {
        console.log('Slug already exists:', slug);
        return res.status(400).json({ error: 'This restaurant name is already taken. Please choose another.' });
      }

      // Create tenant
      const trialEndsAt = new Date();
      trialEndsAt.setDate(trialEndsAt.getDate() + 14); // 14-day trial

      db.run(`INSERT INTO tenants (name, slug, plan, subscription_status, trial_ends_at) VALUES (?, ?, ?, 'trial', ?)`,
        [name, slug, plan, trialEndsAt.toISOString()],
        function(err) {
          if (err) {
            console.error('Error creating tenant:', err);
            return res.status(500).json({ error: err.message });
          }

          const tenantId = this.lastID;
          console.log('Tenant created with ID:', tenantId);

          // Check if email already exists
          db.get(`SELECT id FROM users WHERE email = ? OR username = ?`, [email, email], (err, existingUser) => {
            if (err) {
              console.error('Error checking existing user:', err);
              db.run(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
              return res.status(500).json({ error: 'Database error: ' + err.message });
            }
            if (existingUser) {
              console.log('User already exists:', email);
              db.run(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
              return res.status(400).json({ error: 'An account with this email already exists. Please use a different email or try logging in.' });
            }

            // Create owner user
            const passwordHash = bcrypt.hashSync(password, 10);
            db.run(`INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'admin')`,
              [email, email, passwordHash],
              function(err) {
                if (err) {
                  console.error('Error creating user:', err);
                  // Rollback tenant creation
                  db.run(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
                  return res.status(500).json({ error: 'Failed to create user account: ' + err.message });
                }

                const userId = this.lastID;
                console.log('User created with ID:', userId);

                // Link user to tenant as owner
                db.run(`INSERT INTO tenant_users (tenant_id, user_id, role, is_owner) VALUES (?, ?, 'admin', 1)`,
                  [tenantId, userId],
                  (err) => {
                    if (err) {
                      console.error('Error linking user to tenant:', err);
                      // Still return success since tenant and user are created
                    } else {
                      console.log('User linked to tenant successfully');
                    }

                    res.status(201).json({
                      message: 'Tenant created successfully',
                      tenant_id: tenantId,
                      user_id: userId,
                      trial_ends_at: trialEndsAt.toISOString()
                    });
                  }
                );
              }
            );
          });
        }
      );
    });
  });

  // Public endpoint for selecting plan during onboarding (no auth required)
  router.post('/api/public/tenants/:id/select-plan', (req, res) => {
    console.log('Plan selection request received:', { tenantId: req.params.id, plan: req.body.plan, path: req.path });
    const tenantId = req.params.id;
    const { plan } = req.body;

    if (!plan || !['basic', 'pro', 'enterprise'].includes(plan)) {
      console.log('Invalid plan:', plan);
      return res.status(400).json({ error: 'Valid plan (basic, pro, or enterprise) is required' });
    }

    if (!tenantId || isNaN(tenantId)) {
      console.log('Invalid tenant ID:', tenantId);
      return res.status(400).json({ error: 'Valid tenant ID is required' });
    }

    // Update tenant plan
    db.run(`UPDATE tenants SET plan = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [plan, tenantId],
      function(err) {
        if (err) {
          console.error('Error updating tenant plan:', err);
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          console.log('Tenant not found:', tenantId);
          return res.status(404).json({ error: 'Tenant not found' });
        }

        console.log('Plan updated successfully:', { tenantId, plan });
        res.json({ message: 'Plan selected successfully', plan });
      }
    );
  });

  // Update tenant
  router.put('/api/saas/tenants/:id', authenticateToken, (req, res) => {
    const tenantId = req.params.id;
    const isSuperAdmin = !!req.superAdmin;
    const userId = req.user?.id;
    const { name, plan, custom_domain, branding, settings } = req.body;

    const applyUpdate = (tenantUser) => {
      if (!isSuperAdmin) {
        if (req.user.role !== 'admin' && !tenantUser) {
          return res.status(403).json({ error: 'Access denied. Only tenant owners can update tenant settings.' });
        }
      }

      const updates = [];
      const params = [];

      if (name !== undefined) {
        updates.push('name = ?');
        params.push(name);
      }
      if (plan !== undefined && (isSuperAdmin || req.user.role === 'admin')) {
        updates.push('plan = ?');
        params.push(plan);
      }
      if (custom_domain !== undefined) {
        updates.push('custom_domain = ?');
        params.push(custom_domain);
      }
      if (branding !== undefined) {
        updates.push('branding_json = ?');
        params.push(JSON.stringify(branding));
      }
      if (settings !== undefined) {
        updates.push('settings_json = ?');
        params.push(JSON.stringify(settings));
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No valid fields to update' });
      }

      updates.push('updated_at = CURRENT_TIMESTAMP');
      params.push(tenantId);

      db.run(`UPDATE tenants SET ${updates.join(', ')} WHERE id = ?`, params, function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Tenant not found' });
        }

        res.json({ message: 'Tenant updated successfully' });
      });
    };

    if (isSuperAdmin) {
      return applyUpdate(null);
    }

    db.get(
      `SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ? AND is_owner = 1`,
      [userId, tenantId],
      (err, tenantUser) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        applyUpdate(tenantUser);
      }
    );
  });

  // Admin-initiated tenant creation (Super Admin only)
  router.post('/api/saas/tenants', authenticateSuperAdmin, (req, res) => {
    const {
      name, slug, email, password, plan = 'basic',
      trial_days = 14, business_type = 'restaurant',
      phone, address, contact_email,
      currency, timezone, tax_rate, send_welcome_email
    } = req.body;

    if (!name || !slug || !email || !password) {
      return res.status(400).json({ error: 'Name, slug, email, and password are required' });
    }

    if (!/^[a-z0-9-]+$/.test(slug)) {
      return res.status(400).json({ error: 'Slug must contain only lowercase letters, numbers, and hyphens' });
    }

    db.get(`SELECT id FROM tenants WHERE slug = ?`, [slug], (err, existing) => {
      if (err) return res.status(500).json({ error: err.message });
      if (existing) return res.status(400).json({ error: 'Slug already taken' });

      const trialEndsAt = trial_days > 0
        ? new Date(Date.now() + trial_days * 86400000).toISOString()
        : null;
      const subStatus = trial_days > 0 ? 'trial' : 'active';

      const settings = {};
      if (currency) settings.currency = currency;
      if (timezone) settings.timezone = timezone;
      if (tax_rate !== undefined) settings.tax_rate = tax_rate;

      db.run(
        `INSERT INTO tenants (name, slug, plan, subscription_status, trial_ends_at, business_type, phone, address, contact_email, settings_json, onboarding_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_setup')`,
        [name, slug, plan, subStatus, trialEndsAt, business_type || 'restaurant', phone || null, address || null, contact_email || email, JSON.stringify(settings)],
        function (err) {
          if (err) return res.status(500).json({ error: err.message });
          const tenantId = this.lastID;

          db.get(`SELECT id FROM users WHERE email = ?`, [email], (err, existingUser) => {
            if (err) {
              db.run(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
              return res.status(500).json({ error: err.message });
            }
            if (existingUser) {
              db.run(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
              return res.status(400).json({ error: 'User with this email already exists' });
            }

            const passwordHash = bcrypt.hashSync(password, 10);
            db.run(
              `INSERT INTO users (username, email, password_hash, role, tenant_id) VALUES (?, ?, ?, 'admin', ?)`,
              [email, email, passwordHash, tenantId],
              function (err) {
                if (err) {
                  db.run(`DELETE FROM tenants WHERE id = ?`, [tenantId]);
                  return res.status(500).json({ error: err.message });
                }
                const userId = this.lastID;

                db.run(
                  `INSERT INTO tenant_users (tenant_id, user_id, role, is_owner) VALUES (?, ?, 'admin', 1)`,
                  [tenantId, userId],
                  (err) => {
                    res.status(201).json({
                      message: 'Tenant created successfully',
                      tenant_id: tenantId,
                      user_id: userId,
                      trial_ends_at: trialEndsAt
                    });
                  }
                );
              }
            );
          });
        }
      );
    });
  });

  // Reactivate a suspended/cancelled tenant
  router.post('/api/saas/tenants/:id/reactivate', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const { plan, extend_trial_days } = req.body;

    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const updates = [`subscription_status = 'active'`, `updated_at = CURRENT_TIMESTAMP`];
      const params = [];

      if (plan) {
        updates.push(`plan = ?`);
        params.push(plan);
      }
      if (extend_trial_days) {
        const newTrialEnd = new Date(Date.now() + extend_trial_days * 86400000).toISOString();
        updates.push(`trial_ends_at = ?`);
        updates[0] = `subscription_status = 'trial'`;
        params.push(newTrialEnd);
      }

      params.push(tenantId);

      db.run(`UPDATE tenants SET ${updates.join(', ')} WHERE id = ?`, params, function (err) {
        if (err) return res.status(500).json({ error: err.message });

        res.json({ message: 'Tenant reactivated successfully' });
      });
    });
  });

  // Cancel a tenant
  router.post('/api/saas/tenants/:id/cancel', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const { reason, immediate } = req.body;

    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const cancelledAt = new Date().toISOString();
      const subEndDate = immediate
        ? cancelledAt
        : (tenant.subscription_ends_at || new Date(Date.now() + 30 * 86400000).toISOString());

      db.run(
        `UPDATE tenants SET subscription_status = 'cancelled', cancelled_at = ?, cancel_reason = ?, subscription_ends_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [cancelledAt, reason || null, subEndDate, tenantId],
        function (err) {
          if (err) return res.status(500).json({ error: err.message });

          res.json({ message: 'Tenant cancelled', subscription_ends_at: subEndDate });
        }
      );
    });
  });

  // Soft-delete a tenant
  router.delete('/api/saas/tenants/:id', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;

    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      db.run(
        `UPDATE tenants SET deleted_at = CURRENT_TIMESTAMP, subscription_status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [tenantId],
        function (err) {
          if (err) return res.status(500).json({ error: err.message });

          res.json({ message: 'Tenant marked for deletion' });
        }
      );
    });
  });

  // Export tenant data
  router.post('/api/saas/tenants/:id/export', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;

    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const exportData = { tenant };

      const queries = [
        { key: 'users', sql: `SELECT id, username, email, role, created_at FROM users WHERE tenant_id = ?` },
        { key: 'menu_items', sql: `SELECT * FROM menu_items WHERE tenant_id = ?` },
        { key: 'orders', sql: `SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1000` },
        { key: 'tables', sql: `SELECT * FROM tables WHERE tenant_id = ?` },
      ];

      let completed = 0;
      queries.forEach(({ key, sql }) => {
        db.all(sql, [tenantId], (err, rows) => {
          exportData[key] = err ? [] : (rows || []);
          completed++;
          if (completed === queries.length) {
            res.json(exportData);
          }
        });
      });
    });
  });

  // Impersonate a tenant (generate a temp JWT for the tenant's owner)
  router.post('/api/saas/tenants/:id/impersonate', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const jwt = require('jsonwebtoken');
    const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

    db.get(
      `SELECT u.id, u.username, u.email, u.role, tu.tenant_id
       FROM tenant_users tu JOIN users u ON u.id = tu.user_id
       WHERE tu.tenant_id = ? AND tu.is_owner = 1 LIMIT 1`,
      [tenantId],
      (err, owner) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!owner) return res.status(404).json({ error: 'No owner found for tenant' });

        const token = jwt.sign(
          {
            id: owner.id,
            username: owner.username,
            email: owner.email,
            role: owner.role,
            tenant_id: tenantId,
            impersonated_by: req.superAdmin?.id
          },
          JWT_SECRET,
          { expiresIn: '1h' }
        );

        res.json({ token, user: owner, tenant_id: tenantId });
      }
    );
  });

  // Tenant notes CRUD
  router.get('/api/saas/tenants/:id/notes', authenticateSuperAdmin, (req, res) => {
    db.all(
      `SELECT n.*, sa.username as admin_username FROM tenant_notes n LEFT JOIN super_admins sa ON sa.id = n.admin_id WHERE n.tenant_id = ? ORDER BY n.is_pinned DESC, n.created_at DESC`,
      [req.params.id],
      (err, notes) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(notes || []);
      }
    );
  });

  router.post('/api/saas/tenants/:id/notes', authenticateSuperAdmin, (req, res) => {
    const { content, is_pinned } = req.body;
    if (!content) return res.status(400).json({ error: 'Content is required' });

    db.run(
      `INSERT INTO tenant_notes (tenant_id, admin_id, content, is_pinned) VALUES (?, ?, ?, ?)`,
      [req.params.id, req.superAdmin?.id || 0, content, is_pinned ? 1 : 0],
      function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID, message: 'Note added' });
      }
    );
  });

  router.put('/api/saas/tenants/:id/notes/:noteId', authenticateSuperAdmin, (req, res) => {
    const { content, is_pinned } = req.body;
    const updates = [];
    const params = [];
    if (content !== undefined) { updates.push('content = ?'); params.push(content); }
    if (is_pinned !== undefined) { updates.push('is_pinned = ?'); params.push(is_pinned ? 1 : 0); }
    if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(req.params.noteId, req.params.id);

    db.run(`UPDATE tenant_notes SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`, params, function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Note updated' });
    });
  });

  router.delete('/api/saas/tenants/:id/notes/:noteId', authenticateSuperAdmin, (req, res) => {
    db.run(`DELETE FROM tenant_notes WHERE id = ? AND tenant_id = ?`, [req.params.noteId, req.params.id], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Note deleted' });
    });
  });

  // Tenant users list
  router.get('/api/saas/tenants/:id/users', authenticateSuperAdmin, (req, res) => {
    db.all(
      `SELECT u.id, u.username, u.email, u.role, u.created_at, tu.is_owner
       FROM tenant_users tu JOIN users u ON u.id = tu.user_id
       WHERE tu.tenant_id = ?
       ORDER BY tu.is_owner DESC, u.created_at ASC`,
      [req.params.id],
      (err, users) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(users || []);
      }
    );
  });

  // Tenant activity timeline
  router.get('/api/saas/tenants/:id/activity', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const limit = parseInt(req.query.limit) || 50;

    const activities = [];
    let pending = 3;
    const done = () => {
      pending--;
      if (pending === 0) {
        activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.json(activities.slice(0, limit));
      }
    };

    db.all(
      `SELECT id, order_number, status, total, created_at as timestamp FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?`,
      [tenantId, limit],
      (err, rows) => {
        (rows || []).forEach(r => activities.push({ type: 'order', ...r, description: `Order #${r.order_number} - ${r.status} ($${r.total})` }));
        done();
      }
    );

    db.all(
      `SELECT st.*, u.username FROM support_tickets st LEFT JOIN users u ON u.id = st.user_id WHERE st.tenant_id = ? ORDER BY st.created_at DESC LIMIT ?`,
      [tenantId, limit],
      (err, rows) => {
        (rows || []).forEach(r => activities.push({ type: 'ticket', id: r.id, description: `Ticket: ${r.title} (${r.status})`, timestamp: r.created_at }));
        done();
      }
    );

    db.all(
      `SELECT sal.* FROM super_admin_audit_logs sal WHERE sal.resource_type = 'tenant' AND sal.resource_id = ? ORDER BY sal.created_at DESC LIMIT ?`,
      [tenantId, limit],
      (err, rows) => {
        (rows || []).forEach(r => activities.push({ type: 'admin_action', id: r.id, description: `Admin: ${r.action}`, timestamp: r.created_at }));
        done();
      }
    );
  });

  // Suspend tenant
  router.post('/api/saas/tenants/:id/suspend', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const { reason } = req.body;

    db.run(`UPDATE tenants SET subscription_status = 'suspended', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Tenant not found' });
        }

        res.json({ message: 'Tenant suspended successfully', reason });
      }
    );
  });

  // Get tenant usage metrics
  router.get('/api/saas/tenants/:id/usage', authenticateToken, (req, res) => {
    const tenantId = req.params.id;
    const { period = 'month' } = req.query;

    const sendUsagePayload = () => {
      const currentPeriod = period === 'year' 
        ? new Date().getFullYear().toString()
        : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

      db.all(`SELECT * FROM tenant_usage WHERE tenant_id = ? AND period = ?`, [tenantId, currentPeriod], (err, usageRows) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        Promise.all([
          new Promise((resolve) => {
            db.get(`SELECT COUNT(*) as count FROM orders WHERE tenant_id = ? AND created_at >= date('now', 'start of month')`, [tenantId], (err2, row) => {
              resolve(err2 ? 0 : (row?.count || 0));
            });
          }),
          new Promise((resolve) => {
            db.get(`SELECT COUNT(*) as count FROM users WHERE tenant_id = ?`, [tenantId], (err2, row) => {
              resolve(err2 ? 0 : (row?.count || 0));
            });
          }),
          new Promise((resolve) => {
            db.get(`SELECT COUNT(*) as count FROM menu_items WHERE tenant_id = ?`, [tenantId], (err2, row) => {
              resolve(err2 ? 0 : (row?.count || 0));
            });
          })
        ]).then(([ordersCount, usersCount, menuItemsCount]) => {
          db.get(`SELECT plan FROM tenants WHERE id = ?`, [tenantId], (eP, trow) => {
            const { getPlanLimits } = require('../middleware/featureGate');
            const plan = trow?.plan || 'basic';
            const limits = getPlanLimits(plan);
            const warnings = [];
            if (limits.max_users > 0 && usersCount > limits.max_users) {
              warnings.push({ code: 'users', message: `Users (${usersCount}) exceed plan limit (${limits.max_users})`, current: usersCount, limit: limits.max_users });
            }
            if (limits.max_orders_per_month > 0 && ordersCount > limits.max_orders_per_month) {
              warnings.push({ code: 'orders', message: `Monthly orders exceed plan limit`, current: ordersCount, limit: limits.max_orders_per_month });
            }
            if (limits.max_menu_items > 0 && menuItemsCount > limits.max_menu_items) {
              warnings.push({ code: 'menu_items', message: `Menu items exceed plan limit`, current: menuItemsCount, limit: limits.max_menu_items });
            }

            const usage = {
              period: currentPeriod,
              orders_count: ordersCount,
              users_count: usersCount,
              menu_items_count: menuItemsCount,
              metrics: {},
              plan,
              plan_limits: limits,
              limit_warnings: warnings,
            };

            (usageRows || []).forEach((row) => {
              usage.metrics[row.metric] = row.value;
            });

            res.json(usage);
          });
        });
      });
    };

    if (req.superAdmin) {
      return sendUsagePayload();
    }

    const userId = req.user.id;
    db.get(`SELECT * FROM tenant_users WHERE user_id = ? AND tenant_id = ?`, [userId, tenantId], (err, tenantUser) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      if (req.user.role !== 'admin' && !tenantUser) {
        return res.status(403).json({ error: 'Access denied' });
      }

      sendUsagePayload();
    });
  });

  // Menu import (PDF / image OCR) for a tenant — super admin only
  router.post(
    '/api/saas/tenants/:tenantId/menu-import-preview',
    authenticateSuperAdmin,
    (req, res, next) => {
      menuImportUpload.single('menu')(req, res, (err) => {
        if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
        next();
      });
    },
    (req, res) => {
      const tenantId = parseInt(req.params.tenantId, 10);
      if (Number.isNaN(tenantId)) {
        return res.status(400).json({ error: 'Invalid tenant id' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }
      const filePath = req.file.path;
      const cleanup = () => {
        try {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch (_) {
          /* ignore */
        }
      };

      db.all(
        `SELECT id, name FROM menu_categories WHERE tenant_id = ? ORDER BY display_order, name`,
        [tenantId],
        (err, categories) => {
          if (err) {
            cleanup();
            return res.status(500).json({ error: err.message });
          }
          db.all(`SELECT id, name FROM menu_items WHERE tenant_id = ?`, [tenantId], (err2, existing) => {
            if (err2) {
              cleanup();
              return res.status(500).json({ error: err2.message });
            }
            menuImportOcr
              .buildImportPreview(filePath, req.file.originalname, existing || [], categories || [])
              .then((preview) => {
                cleanup();
                res.json(preview);
              })
              .catch((e) => {
                cleanup();
                if (e.code === 'SCANNED_OR_EMPTY_PDF') {
                  return res.status(400).json({ error: e.message, code: e.code });
                }
                return res.status(500).json({ error: e.message || 'Failed to process file' });
              });
          });
        }
      );
    }
  );

  router.post('/api/saas/tenants/:tenantId/menu-import-commit', authenticateSuperAdmin, (req, res) => {
    const tenantId = parseInt(req.params.tenantId, 10);
    if (Number.isNaN(tenantId)) {
      return res.status(400).json({ error: 'Invalid tenant id' });
    }
    const { items } = req.body || {};
    if (!emitUpdate) {
      return res.status(500).json({ error: 'Menu import is not available (server misconfiguration)' });
    }
    menuImportOcr.commitMenuImportItems(db, tenantId, items, emitUpdate, res);
  });

  // ━━━━━━━━━━━━━━━━━━━ SEED DATA IMPORT ━━━━━━━━━━━━━━━━━━━

  // Super admin: import seed data for any tenant
  router.post('/api/saas/tenants/:id/import-seed-data', authenticateSuperAdmin, async (req, res) => {
    const tenantId = parseInt(req.params.id);
    const { includeOrders, includeCustomers, includeMarketplace } = req.body || {};

    try {
      // Verify tenant exists
      const tenant = await new Promise((resolve, reject) => {
        db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, row) => err ? reject(err) : resolve(row));
      });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const { importSeedData } = require('../services/seedDataService');
      const summary = await importSeedData(db, tenantId, {
        includeOrders: includeOrders !== false,
        includeCustomers: includeCustomers !== false,
        includeMarketplace: !!includeMarketplace,
      });

      // Log admin action
      if (req.superAdmin) {
        db.run(`INSERT INTO super_admin_audit_logs (admin_user_id, action, resource_type, resource_id, details_json) VALUES (?,?,?,?,?)`,
          [req.superAdmin.id, 'import_seed_data', 'tenant', tenantId, JSON.stringify(summary)]);
      }

      res.json({ success: true, tenant_id: tenantId, tenant_name: tenant.name, summary });
    } catch (err) {
      console.error('[Seed Data] Import failed:', err);
      res.status(500).json({ error: 'Seed data import failed: ' + err.message });
    }
  });

  // Tenant self-service: import seed data for own tenant (during or after onboarding)
  router.post('/api/tenant/import-seed-data', authenticateToken, async (req, res) => {
    const tenantId = req.tenantId ?? req.tenant?.id;
    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    const { includeOrders, includeCustomers } = req.body || {};

    try {
      // Check if already imported
      const tenant = await new Promise((resolve, reject) => {
        db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, row) => err ? reject(err) : resolve(row));
      });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const checklist = tenant.onboarding_checklist ? JSON.parse(tenant.onboarding_checklist) : {};
      if (checklist.seed_data_imported) {
        return res.status(400).json({ error: 'Seed data has already been imported for this venue. Contact support to reset.' });
      }

      const { importSeedData } = require('../services/seedDataService');
      const summary = await importSeedData(db, tenantId, {
        includeOrders: includeOrders !== false,
        includeCustomers: includeCustomers !== false,
        includeMarketplace: false,
      });

      res.json({ success: true, summary });
    } catch (err) {
      console.error('[Seed Data] Self-service import failed:', err);
      res.status(500).json({ error: 'Seed data import failed: ' + err.message });
    }
  });

  return router;
};
