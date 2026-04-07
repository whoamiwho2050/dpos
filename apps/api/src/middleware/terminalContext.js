/**
 * Terminal Context Middleware
 * Identifies and validates terminals from headers
 * Auto-registers terminals if device_id is provided
 * Sets req.terminal for all subsequent middleware
 */

const terminalContext = (db) => {
  return async (req, res, next) => {
    try {
      const terminalCode = req.headers['x-terminal-code'];
      const deviceId = req.headers['x-device-id'];
      const tenantId = req.tenant?.id;

      // If no tenant context, skip terminal identification
      if (!tenantId) {
        return next();
      }

      let terminal = null;

      // Try to find terminal by code first
      if (terminalCode) {
        terminal = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM terminals 
                  WHERE terminal_code = ? AND tenant_id = ? AND is_active = 1`, 
            [terminalCode, tenantId], 
            (err, row) => {
              if (err) reject(err);
              else resolve(row);
            }
          );
        });
      }

      // If not found by code, try device_id
      if (!terminal && deviceId) {
        terminal = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM terminals 
                  WHERE device_id = ? AND tenant_id = ? AND is_active = 1`, 
            [deviceId, tenantId], 
            (err, row) => {
              if (err) reject(err);
              else resolve(row);
            }
          );
        });
      }

      // Auto-register terminal if device_id provided but not found
      if (!terminal && deviceId && tenantId) {
        terminal = await autoRegisterTerminal(db, deviceId, tenantId, req);
      }

      if (terminal) {
        req.terminal = terminal;
        // Update last_seen_at
        db.run(`UPDATE terminals SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?`, [terminal.id]);
      }

      next();
    } catch (err) {
      console.error('Terminal context error:', err);
      // Don't block request if terminal identification fails
      next();
    }
  };
};

/**
 * Auto-register a new terminal
 */
function autoRegisterTerminal(db, deviceId, tenantId, req) {
  return new Promise((resolve, reject) => {
    // Generate unique terminal code
    const terminalCode = `TERM-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    const terminalName = `Terminal ${terminalCode.split('-')[2]}`;
    const deviceType = req.headers['user-agent']?.includes('Mobile') ? 'mobile' : 'browser';
    const ipAddress = req.ip || req.connection?.remoteAddress;
    const userAgent = req.headers['user-agent'];

    db.run(`INSERT INTO terminals 
            (tenant_id, terminal_code, terminal_name, device_id, device_type, location, is_active, last_seen_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [tenantId, terminalCode, terminalName, deviceId, deviceType, null, 1],
      function(err) {
        if (err) {
          // If unique constraint violation, try to find existing
          if (err.message.includes('UNIQUE constraint')) {
            db.get(`SELECT * FROM terminals WHERE device_id = ? AND tenant_id = ?`, 
              [deviceId, tenantId], 
              (err, row) => {
                if (err) reject(err);
                else resolve(row);
              }
            );
          } else {
            reject(err);
          }
        } else {
          // Return newly created terminal
          db.get(`SELECT * FROM terminals WHERE id = ?`, [this.lastID], (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        }
      }
    );
  });
}

module.exports = terminalContext;
