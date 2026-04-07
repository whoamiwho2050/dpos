/**
 * Order Lock Service
 * Manages optimistic locking for orders to prevent concurrent modifications
 */

class OrderLockService {
  constructor(db) {
    this.db = db;
  }

  /**
   * Acquire a lock on an order
   * @param {number} orderId - Order ID
   * @param {number} terminalId - Terminal ID acquiring the lock
   * @param {number} userId - User ID acquiring the lock
   * @param {number} ttl - Time to live in seconds (default 300 = 5 minutes)
   * @returns {Promise<void>}
   */
  acquireLock(orderId, terminalId, userId, ttl = 300) {
    return new Promise((resolve, reject) => {
      // Check if order is already locked
      this.getLock(orderId).then(existingLock => {
        if (existingLock) {
          // Check if lock is held by different terminal
          if (existingLock.terminal_id !== terminalId) {
            // Check if lock has expired
            const expiresAt = new Date(existingLock.expires_at);
            if (expiresAt > new Date()) {
              // Lock is still valid and held by another terminal
              return reject(new Error(`Order is locked by another terminal (Terminal ID: ${existingLock.terminal_id})`));
            } else {
              // Lock expired, remove it
              this.releaseLock(orderId).catch(() => {
                // Ignore errors when releasing expired lock
              });
            }
          } else {
            // Same terminal, extend the lock
            const expiresAt = new Date(Date.now() + ttl * 1000);
            this.db.run(`UPDATE order_locks 
                         SET expires_at = ?, locked_at = CURRENT_TIMESTAMP 
                         WHERE order_id = ? AND terminal_id = ?`,
              [expiresAt.toISOString(), orderId, terminalId],
              (err) => {
                if (err) reject(err);
                else resolve();
              }
            );
            return;
          }
        }

        // Acquire new lock
        const expiresAt = new Date(Date.now() + ttl * 1000);
        this.db.run(`INSERT INTO order_locks 
                     (order_id, terminal_id, user_id, expires_at)
                     VALUES (?, ?, ?, ?)`,
          [orderId, terminalId, userId, expiresAt.toISOString()],
          function(err) {
            if (err) {
              // If unique constraint violation, order was locked between check and insert
              if (err.message.includes('UNIQUE constraint')) {
                return reject(new Error('Order was just locked by another terminal'));
              }
              return reject(err);
            }
            resolve();
          }
        );
      }).catch(reject);
    });
  }

  /**
   * Release a lock on an order
   * @param {number} orderId - Order ID
   * @param {number} terminalId - Terminal ID releasing the lock (optional, for validation)
   * @returns {Promise<void>}
   */
  releaseLock(orderId, terminalId = null) {
    return new Promise((resolve, reject) => {
      let query = `DELETE FROM order_locks WHERE order_id = ?`;
      let params = [orderId];

      if (terminalId) {
        query += ` AND terminal_id = ?`;
        params.push(terminalId);
      }

      this.db.run(query, params, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  /**
   * Get current lock for an order
   * @param {number} orderId - Order ID
   * @returns {Promise<Object|null>} Lock object or null if not locked
   */
  getLock(orderId) {
    return new Promise((resolve, reject) => {
      this.db.get(`SELECT * FROM order_locks 
                    WHERE order_id = ? AND expires_at > CURRENT_TIMESTAMP`,
        [orderId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row || null);
        }
      );
    });
  }

  /**
   * Check if order is locked by a specific terminal
   * @param {number} orderId - Order ID
   * @param {number} terminalId - Terminal ID to check
   * @returns {Promise<boolean>}
   */
  isLockedByTerminal(orderId, terminalId) {
    return new Promise((resolve, reject) => {
      this.db.get(`SELECT * FROM order_locks 
                    WHERE order_id = ? AND terminal_id = ? AND expires_at > CURRENT_TIMESTAMP`,
        [orderId, terminalId],
        (err, row) => {
          if (err) reject(err);
          else resolve(!!row);
        }
      );
    });
  }

  /**
   * Clean up expired locks (should be called periodically)
   * @returns {Promise<number>} Number of locks cleaned up
   */
  cleanupExpiredLocks() {
    return new Promise((resolve, reject) => {
      this.db.run(`DELETE FROM order_locks WHERE expires_at <= CURRENT_TIMESTAMP`,
        function(err) {
          if (err) reject(err);
          else resolve(this.changes);
        }
      );
    });
  }

  /**
   * Get all active locks for a terminal
   * @param {number} terminalId - Terminal ID
   * @returns {Promise<Array>}
   */
  getTerminalLocks(terminalId) {
    return new Promise((resolve, reject) => {
      this.db.all(`SELECT * FROM order_locks 
                    WHERE terminal_id = ? AND expires_at > CURRENT_TIMESTAMP
                    ORDER BY locked_at DESC`,
        [terminalId],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
        }
      );
    });
  }
}

module.exports = OrderLockService;
