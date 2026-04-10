const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

module.exports = (db, { authenticateToken, authLimiter, getUserPermissions }) => {
  const axios = require('axios');
  const { services } = require('@tkawa/config');

  async function getMarketplaceToken(tenantId) {
    try {
      const syncKey = process.env.SYNC_API_KEY || 'dev-sync-key';
      const { data } = await axios.post(
        `${services.marketplaceApi.origin}/api/sync/vendor-token`,
        { tkawa_tenant_id: tenantId },
        { headers: { 'X-Sync-Api-Key': syncKey }, timeout: 3000 }
      );
      return data.token || null;
    } catch {
      return null;
    }
  }

  // Register new user
  router.post('/api/auth/register', authLimiter, async (req, res) => {
    const { username, email, password, role } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    // Check if user exists
    db.get(`SELECT id FROM users WHERE username = ? OR email = ?`, [username, email || ''], async (err, existing) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (existing) {
        return res.status(400).json({ error: 'Username or email already exists' });
      }

      // Hash password
      const passwordHash = await bcrypt.hash(password, 10);

      // Create user
      db.run(`INSERT INTO users (username, email, password_hash, role)
              VALUES (?, ?, ?, ?)`,
        [username, email || null, passwordHash, role || 'cashier'],
        function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          // Log activity
          db.run(`INSERT INTO user_activity (user_id, action, details)
                  VALUES (?, ?, ?)`,
            [this.lastID, 'register', 'User registered']);

          res.status(201).json({ message: 'User registered successfully', userId: this.lastID });
        }
      );
    });
  });

  // Login
  router.post('/api/auth/login', authLimiter, (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    db.get(`SELECT * FROM users WHERE username = ? AND is_active = 1`, [username], async (err, user) => {
      if (err) {
        console.error('Database error during login:', err);
        return res.status(500).json({ error: err.message });
      }
      if (!user) {
        console.log(`Login attempt failed: User '${username}' not found or inactive`);
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      if (!user.password_hash) {
        console.error(`Login attempt failed: User '${username}' has no password hash`);
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Verify password
      try {
        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
          console.log(`Login attempt failed: Invalid password for user '${username}'`);
          return res.status(401).json({ error: 'Invalid credentials' });
        }
      } catch (bcryptError) {
        console.error('Password comparison error:', bcryptError);
        return res.status(500).json({ error: 'Authentication error' });
      }

      // Update last login
      db.run(`UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?`, [user.id]);

      // Log activity (tenant_id is optional for login since it happens before tenant context)
      // Try with tenant_id first, fallback to without if column doesn't exist
      db.run(`INSERT INTO user_activity (user_id, action, details, ip_address, tenant_id)
              VALUES (?, ?, ?, ?, ?)`,
        [user.id, 'login', 'User logged in', req.ip || 'unknown', null], (err) => {
          // If error (e.g., tenant_id column doesn't exist), try without it
          if (err) {
            db.run(`INSERT INTO user_activity (user_id, action, details, ip_address)
                    VALUES (?, ?, ?, ?)`,
              [user.id, 'login', 'User logged in', req.ip || 'unknown'], (err2) => {
                // Ignore errors in activity logging - don't block login
                if (err2) {
                  console.error('Error logging user activity:', err2.message);
                }
              });
          }
        });

      const tenantSelectSql = `SELECT t.*, tu.role as tenant_role, tu.is_owner 
              FROM tenant_users tu 
              INNER JOIN tenants t ON tu.tenant_id = t.id 
              WHERE tu.user_id = ?`;

      const sendLoginSuccess = (userTenants) => {
        const list = userTenants || [];
        // Determine the user's primary tenant
        const primaryTenant = list.find(t => t.is_owner) || list[0] || null;

        // Block login if tenant is suspended or cancelled
        if (primaryTenant && (primaryTenant.subscription_status === 'suspended' || primaryTenant.subscription_status === 'cancelled')) {
          return res.status(403).json({
            error: 'Account suspended',
            message: `Your account is ${primaryTenant.subscription_status}. Please contact support to restore access.`,
            subscription_status: primaryTenant.subscription_status,
            tenant_id: primaryTenant.id,
            tenant_name: primaryTenant.name
          });
        }

        // Include tenant_id in JWT so subsequent requests can resolve tenant context (X-Tenant-ID from token in index.js)
        const token = jwt.sign(
          {
            id: user.id,
            username: user.username,
            role: user.role,
            tenant_id: primaryTenant ? primaryTenant.id : null
          },
          JWT_SECRET,
          { expiresIn: '24h' }
        );

        getUserPermissions(user.id, user.role, (permErr, permissions) => {
          const permKeys = (permissions || []).map(p => p.key);

          const tenants = list.map(t => {
            if (t.branding_json) {
              try { t.branding = JSON.parse(t.branding_json); } catch (e) { t.branding = {}; }
            }
            if (t.settings_json) {
              try { t.settings = JSON.parse(t.settings_json); } catch (e) { t.settings = {}; }
            }
            return t;
          });

          // Check if any PIN-enabled users exist for this tenant
          const pinCheckSql = primaryTenant
            ? `SELECT COUNT(*) as cnt FROM users u
               INNER JOIN tenant_users tu ON tu.user_id = u.id
               WHERE tu.tenant_id = ? AND u.pin_enabled = 1`
            : `SELECT COUNT(*) as cnt FROM users WHERE pin_enabled = 1`;
          const pinCheckParams = primaryTenant ? [primaryTenant.id] : [];

          db.get(pinCheckSql, pinCheckParams, async (pinErr, pinRow) => {
            const pin_required = !pinErr && pinRow && pinRow.cnt > 0;
            const marketplace_token = await getMarketplaceToken(primaryTenant ? primaryTenant.id : null);
            res.json({
              token,
              marketplace_token,
              user: {
                id: user.id,
                username: user.username,
                email: user.email,
                role: user.role,
                permissions: permKeys,
                tenants: tenants,
                tenant_id: primaryTenant ? primaryTenant.id : null,
                subscription_status: primaryTenant ? primaryTenant.subscription_status : null,
                pin_required: !!pin_required
              }
            });
          });
        });
      };

      // Get tenant information for this user
      db.all(tenantSelectSql, [user.id], (err, userTenants) => {
        if (err) {
          console.error('Error fetching user tenants:', err);
          userTenants = [];
        }

        // Legacy / default users often have no tenant_users row — link to first tenant so JWT gets tenant_id
        if (!userTenants || userTenants.length === 0) {
          return db.get(`SELECT id FROM tenants ORDER BY id ASC LIMIT 1`, [], (e2, firstTenant) => {
            if (e2 || !firstTenant) {
              console.warn('Login: user has no tenant membership and no tenants exist in DB.');
              return sendLoginSuccess([]);
            }
            db.run(
              `INSERT OR IGNORE INTO tenant_users (tenant_id, user_id, role, is_owner) VALUES (?, ?, ?, ?)`,
              [firstTenant.id, user.id, user.role || 'admin', 1],
              (e3) => {
                if (e3) {
                  console.error('Auto-link tenant_users failed:', e3.message);
                  return sendLoginSuccess([]);
                }
                db.all(tenantSelectSql, [user.id], (e4, rows) => {
                  if (e4) {
                    console.error('Error re-fetching tenants after auto-link:', e4);
                    return sendLoginSuccess([]);
                  }
                  sendLoginSuccess(rows || []);
                });
              }
            );
          });
        }

        sendLoginSuccess(userTenants);
      });
    });
  });

  // Get current user
  router.get('/api/auth/me', authenticateToken, (req, res) => {
    db.get(`SELECT id, username, email, role, role_id, created_at, last_login FROM users WHERE id = ?`, [req.user.id], (err, user) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Get tenant info for this user
      db.get(`SELECT t.id as tenant_id, t.name as tenant_name, t.subscription_status, t.plan, t.slug
              FROM tenant_users tu
              INNER JOIN tenants t ON tu.tenant_id = t.id
              WHERE tu.user_id = ?
              ORDER BY tu.is_owner DESC
              LIMIT 1`, [user.id], (err2, tenantInfo) => {
        if (err2) tenantInfo = null;

        getUserPermissions(user.id, user.role, (err, permissions) => {
          if (err) permissions = [];
          const tenantId = tenantInfo ? tenantInfo.tenant_id : null;
          const pinCheckSql = tenantId
            ? `SELECT COUNT(*) as cnt FROM users u INNER JOIN tenant_users tu ON tu.user_id = u.id WHERE tu.tenant_id = ? AND u.pin_enabled = 1`
            : `SELECT COUNT(*) as cnt FROM users WHERE pin_enabled = 1`;
          const pinCheckParams = tenantId ? [tenantId] : [];
          db.get(pinCheckSql, pinCheckParams, (pinErr, pinRow) => {
            res.json({
              ...user,
              permissions: permissions.map(p => p.key),
              tenant_id: tenantId,
              tenant_name: tenantInfo ? tenantInfo.tenant_name : null,
              subscription_status: tenantInfo ? tenantInfo.subscription_status : null,
              plan: tenantInfo ? tenantInfo.plan : null,
              pin_required: !pinErr && pinRow && pinRow.cnt > 0 ? true : false
            });
          });
        });
      });
    });
  });

  // Change password
  router.put('/api/auth/change-password', authenticateToken, async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new passwords are required' });
    }

    db.get(`SELECT password_hash FROM users WHERE id = ?`, [req.user.id], async (err, user) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const validPassword = await bcrypt.compare(currentPassword, user.password_hash);
      if (!validPassword) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }

      const newPasswordHash = await bcrypt.hash(newPassword, 10);
      db.run(`UPDATE users SET password_hash = ? WHERE id = ?`, [newPasswordHash, req.user.id], function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Log activity
        db.run(`INSERT INTO user_activity (user_id, action, details)
                VALUES (?, ?, ?)`,
          [req.user.id, 'change_password', 'Password changed']);

        res.json({ message: 'Password changed successfully' });
      });
    });
  });

  // ─── Terminal setup (first-time binding) ─────────────────────────────────
  // Called once when a new terminal is configured. Returns a long-lived terminal
  // token that the device stores locally and uses to authenticate PIN requests.
  router.post('/api/auth/terminal-setup', authLimiter, async (req, res) => {
    const { tenant_slug, admin_username, admin_password, terminal_name, device_id } = req.body;

    if (!tenant_slug || !admin_username || !admin_password)
      return res.status(400).json({ error: 'tenant_slug, admin_username and admin_password are required' });

    // Find tenant
    db.get(`SELECT * FROM tenants WHERE slug = ? AND deleted_at IS NULL`, [tenant_slug], async (err, tenant) => {
      if (err)    return res.status(500).json({ error: err.message });
      if (!tenant) return res.status(404).json({ error: 'Tenant not found. Check your tenant code.' });

      // Verify admin credentials against tenant's admin user
      db.get(
        `SELECT u.* FROM users u
         INNER JOIN tenant_users tu ON tu.user_id = u.id
         WHERE tu.tenant_id = ? AND u.username = ? AND u.role IN ('admin','manager') AND u.is_active = 1`,
        [tenant.id, admin_username],
        async (err2, adminUser) => {
          if (err2 || !adminUser)
            return res.status(401).json({ error: 'Invalid admin credentials' });

          const valid = await bcrypt.compare(admin_password, adminUser.password_hash).catch(() => false);
          if (!valid) return res.status(401).json({ error: 'Invalid admin credentials' });

          // Generate or reuse terminal
          const devId = device_id || `device_${Date.now()}_${Math.random().toString(36).substr(2,9)}`;
          const terminalToken = jwt.sign(
            { type: 'terminal', tenant_id: tenant.id },
            JWT_SECRET,
            { expiresIn: '10y' }
          );

          db.get(
            `SELECT * FROM terminals WHERE device_id = ? AND tenant_id = ?`,
            [devId, tenant.id],
            (err3, existing) => {
              if (err3) return res.status(500).json({ error: err3.message });

              const upsert = existing
                ? new Promise((res, rej) =>
                    db.run(
                      `UPDATE terminals SET terminal_token=?, terminal_name=COALESCE(?,terminal_name),
                       is_active=1, last_seen_at=CURRENT_TIMESTAMP WHERE id=?`,
                      [terminalToken, terminal_name || null, existing.id],
                      (e) => e ? rej(e) : res(existing.id)
                    ))
                : new Promise((res, rej) => {
                    const code   = `TERM-${Date.now()}-${Math.random().toString(36).substr(2,6).toUpperCase()}`;
                    const name   = terminal_name || `Terminal ${code.split('-')[2]}`;
                    const dtype  = 'browser';
                    db.get(`SELECT COUNT(*) as cnt FROM terminals WHERE tenant_id=?`, [tenant.id], (ce, row) => {
                      if (ce) return rej(ce);
                      const prefix = `T${(row?.cnt||0)+1}`;
                      db.run(
                        `INSERT INTO terminals
                          (tenant_id,terminal_code,terminal_name,device_id,device_type,is_active,order_prefix,terminal_token,last_seen_at)
                         VALUES(?,?,?,?,?,1,?,?,CURRENT_TIMESTAMP)`,
                        [tenant.id, code, name, devId, dtype, prefix, terminalToken],
                        function(ie) { ie ? rej(ie) : res(this.lastID); }
                      );
                    });
                  });

              upsert.then(terminalId => {
                res.json({
                  terminal_token: terminalToken,
                  terminal_id:    terminalId,
                  device_id:      devId,
                  tenant_name:    tenant.name,
                  tenant_id:      tenant.id,
                });
              }).catch(e => res.status(500).json({ error: e.message }));
            }
          );
        }
      );
    });
  });

  // ─── PIN: list users (accepts terminal_token OR global auth) ────────────
  router.get('/api/auth/pin-users', (req, res) => {
    const terminalToken = req.headers['x-terminal-token'] || req.query.terminal_token;

    const sendUsers = (tenantId) => {
      db.all(
        `SELECT id, username, role, position, employee_id
         FROM users
         WHERE tenant_id = ? AND is_active = 1 AND pin_enabled = 1
         ORDER BY username ASC`,
        [tenantId],
        (err, rows) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json(rows || []);
        }
      );
    };

    if (terminalToken) {
      db.get(`SELECT tenant_id FROM terminals WHERE terminal_token = ? AND is_active = 1`, [terminalToken], (err, t) => {
        if (err || !t) return res.status(401).json({ error: 'Invalid terminal token' });
        sendUsers(t.tenant_id);
      });
    } else {
      // Fallback: use global auth header
      const authHeader = req.headers['authorization'];
      if (!authHeader) return res.status(401).json({ error: 'terminal_token or Authorization header required' });
      try {
        const decoded = jwt.verify(authHeader.replace('Bearer ', ''), JWT_SECRET);
        sendUsers(decoded.tenant_id);
      } catch {
        return res.status(401).json({ error: 'Invalid token' });
      }
    }
  });

  // ─── PIN login — terminal-based, no global user session needed ──────────
  // Body: { pin, terminal_token }
  // The terminal_token is stored on the device after setup and identifies
  // the tenant. No username/password required for day-to-day use.
  router.post('/api/auth/pin-login', authLimiter, async (req, res) => {
    const { pin, terminal_token } = req.body;

    // Allow fallback: if no terminal_token, try global auth header
    if (!terminal_token) {
      const authHeader = req.headers['authorization'];
      if (!authHeader) return res.status(400).json({ error: 'terminal_token required. Set up this terminal first.' });
      try {
        const decoded = jwt.verify(authHeader.replace('Bearer ', ''), JWT_SECRET);
        // Synthetic terminal object for the global-auth path
        req._fallbackTenantId = decoded.tenant_id;
      } catch {
        return res.status(401).json({ error: 'Invalid token' });
      }
    }
    if (!pin || !/^\d{4}$/.test(String(pin)))
      return res.status(400).json({ error: 'PIN must be exactly 4 digits' });

    // Shared PIN verification logic — works for both terminal and fallback paths
    const runPinLogin = async (terminal) => {
      const tenantId   = terminal.tenant_id;
      const terminalId = terminal.id;
      const now        = new Date();

      // Check brute-force lockout
      if (terminal.locked_until && new Date(terminal.locked_until) > now) {
        const secs = Math.ceil((new Date(terminal.locked_until) - now) / 1000);
        return res.status(429).json({ error: `Too many attempts. Terminal locked for ${secs}s.`, locked_until: terminal.locked_until });
      }

      // Load all active PIN-enabled users for this tenant
      db.all(
        `SELECT * FROM users WHERE tenant_id = ? AND is_active = 1 AND pin_enabled = 1`,
        [tenantId],
        async (err2, users) => {
          if (err2) return res.status(500).json({ error: err2.message });

          let matched = null;
          for (const u of users) {
            if (!u.pin_hash) continue;
            try {
              const ok = await bcrypt.compare(String(pin), u.pin_hash);
              if (ok) { matched = u; break; }
            } catch (_) {}
          }

          if (!matched) {
            // Increment failed attempts; lock after 5 (only for real terminals)
            if (terminalId) {
              const attempts = (terminal.pin_attempts || 0) + 1;
              const lockSql = attempts >= 5
                ? `UPDATE terminals SET pin_attempts=?, locked_until=datetime('now','+30 seconds') WHERE id=?`
                : `UPDATE terminals SET pin_attempts=? WHERE id=?`;
              db.run(lockSql, [attempts, terminalId]);
              return res.status(401).json({
                error: 'Invalid PIN',
                attempts_remaining: Math.max(0, 5 - attempts),
              });
            }
            return res.status(401).json({ error: 'Invalid PIN' });
          }

          // Success — reset attempt counter (only for real terminals)
          if (terminalId) {
            db.run(`UPDATE terminals SET pin_attempts=0, locked_until=NULL, last_seen_at=CURRENT_TIMESTAMP WHERE id=?`, [terminalId]);
          }
          db.run(`UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?`, [matched.id]);
          db.run(
            `INSERT OR IGNORE INTO user_activity (user_id,action,details,ip_address,tenant_id)
             VALUES (?,?,?,?,?)`,
            [matched.id, 'pin_login', `PIN login on terminal ${terminal.terminal_code || 'global'}`, req.ip||'unknown', tenantId]
          );

          // Staff JWT (8 h)
          const staffToken = jwt.sign(
            { id: matched.id, username: matched.username, role: matched.role, tenant_id: tenantId, pin_session: true },
            JWT_SECRET,
            { expiresIn: '8h' }
          );

          getUserPermissions(matched.id, matched.role, async (_pe, permissions) => {
            const marketplace_token = await getMarketplaceToken(tenantId);
            res.json({
              token: staffToken,
              marketplace_token,
              user: {
                id:          matched.id,
                username:    matched.username,
                role:        matched.role,
                position:    matched.position,
                tenant_id:   tenantId,
                permissions: (permissions || []).map(p => p.key),
                pin_session: true,
              },
            });
          });
        }
      );
    };

    // Resolve terminal — or use virtual terminal for fallback global-auth path
    if (!terminal_token) {
      return runPinLogin({ id: 0, tenant_id: req._fallbackTenantId, pin_attempts: 0, locked_until: null, terminal_code: 'global' });
    }

    db.get(
      `SELECT * FROM terminals WHERE terminal_token = ? AND is_active = 1`,
      [terminal_token],
      (err, terminal) => {
        if (err)       return res.status(500).json({ error: err.message });
        if (!terminal) return res.status(401).json({ error: 'Terminal not recognised. Please set up this terminal again.' });
        runPinLogin(terminal);
      }
    );
  });

  // ─── PIN: admin/manager sets a user's PIN ─────────────────────────────────
  router.put('/api/auth/users/:id/pin', authenticateToken, async (req, res) => {
    const { pin } = req.body;
    const targetId = parseInt(req.params.id, 10);
    const actorRole = req.user?.role;
    const tenantId  = req.user?.tenant_id;

    if (!['admin', 'manager'].includes(actorRole))
      return res.status(403).json({ error: 'Only admin or manager can set PINs' });

    if (!pin || !/^\d{4}$/.test(String(pin)))
      return res.status(400).json({ error: 'PIN must be exactly 4 digits' });

    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    // Verify target user belongs to same tenant
    db.get(`SELECT * FROM users WHERE id = ? AND tenant_id = ?`, [targetId, tenantId], async (err, target) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!target) return res.status(404).json({ error: 'User not found' });

      // Check plan limit — count current PIN-enabled users
      db.get(
        `SELECT t.plan FROM tenants t WHERE t.id = ?`,
        [tenantId],
        async (planErr, tenant) => {
          if (planErr || !tenant) return res.status(500).json({ error: 'Could not verify plan' });

          const { getPlanLimits } = require('../middleware/featureGate');
          const limits = getPlanLimits(tenant.plan);

          if (limits.max_users !== -1) {
            db.get(
              `SELECT COUNT(*) as cnt FROM users WHERE tenant_id = ? AND pin_enabled = 1 AND id != ?`,
              [tenantId, targetId],
              async (cntErr, row) => {
                if (cntErr) return res.status(500).json({ error: cntErr.message });
                if ((row?.cnt || 0) >= limits.max_users) {
                  return res.status(403).json({
                    error: 'User limit reached',
                    message: `Your ${tenant.plan} plan allows ${limits.max_users} PIN users. Upgrade to add more.`,
                    upgrade_required: true,
                    current_count: row.cnt,
                    max_users: limits.max_users,
                  });
                }
                await doSetPin();
              }
            );
          } else {
            await doSetPin();
          }

          async function doSetPin() {
            // Check PIN uniqueness within tenant (PINs must be unique per tenant)
            db.all(
              `SELECT id, pin_hash FROM users WHERE tenant_id = ? AND pin_enabled = 1 AND id != ?`,
              [tenantId, targetId],
              async (dupErr, others) => {
                if (dupErr) return res.status(500).json({ error: dupErr.message });

                for (const other of others) {
                  if (!other.pin_hash) continue;
                  try {
                    const clash = await bcrypt.compare(String(pin), other.pin_hash);
                    if (clash) return res.status(409).json({ error: 'This PIN is already used by another user. Choose a different PIN.' });
                  } catch (_) {}
                }

                const pinHash = await bcrypt.hash(String(pin), 10);
                db.run(
                  `UPDATE users
                   SET pin_hash = ?, pin_enabled = 1, pin_set_by = ?, pin_set_at = CURRENT_TIMESTAMP
                   WHERE id = ?`,
                  [pinHash, req.user.id, targetId],
                  function (updErr) {
                    if (updErr) return res.status(500).json({ error: updErr.message });
                    db.run(
                      `INSERT OR IGNORE INTO user_activity (user_id, action, details, tenant_id)
                       VALUES (?, 'pin_set', ?, ?)`,
                      [targetId, `PIN set by ${req.user.username}`, tenantId]
                    );
                    res.json({ message: 'PIN set successfully' });
                  }
                );
              }
            );
          }
        }
      );
    });
  });

  // ─── PIN: admin/manager resets (clears) a user's PIN ─────────────────────
  router.delete('/api/auth/users/:id/pin', authenticateToken, (req, res) => {
    const targetId = parseInt(req.params.id, 10);
    const actorRole = req.user?.role;
    const tenantId  = req.user?.tenant_id;

    if (!['admin', 'manager'].includes(actorRole))
      return res.status(403).json({ error: 'Only admin or manager can reset PINs' });

    db.get(`SELECT id FROM users WHERE id = ? AND tenant_id = ?`, [targetId, tenantId], (err, target) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!target) return res.status(404).json({ error: 'User not found' });

      db.run(
        `UPDATE users SET pin_hash = NULL, pin_enabled = 0, pin_set_by = NULL, pin_set_at = NULL WHERE id = ?`,
        [targetId],
        function (updErr) {
          if (updErr) return res.status(500).json({ error: updErr.message });
          db.run(
            `INSERT OR IGNORE INTO user_activity (user_id, action, details, tenant_id)
             VALUES (?, 'pin_reset', ?, ?)`,
            [targetId, `PIN reset by ${req.user.username}`, tenantId]
          );
          res.json({ message: 'PIN reset successfully' });
        }
      );
    });
  });

  // Get current user's effective permissions
  router.get('/api/auth/permissions', authenticateToken, (req, res) => {
    getUserPermissions(req.user.id, req.user.role, (err, permissions) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(permissions);
    });
  });

  return router;
};
