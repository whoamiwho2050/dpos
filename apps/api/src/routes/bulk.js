/**
 * Bulk Operations API Routes
 * Perform bulk operations on tenants
 */

const express = require('express');
const router = express.Router();
const authenticateSuperAdmin = require('../middleware/superAdminAuth');

module.exports = (db, authenticateToken, requireRole, authenticateSuperAdmin) => {
  // Bulk update tenants
  router.post('/api/saas/bulk/tenants/update', authenticateSuperAdmin, (req, res) => {
    const { tenant_ids, updates } = req.body;

    if (!tenant_ids || !Array.isArray(tenant_ids) || tenant_ids.length === 0) {
      return res.status(400).json({ error: 'tenant_ids array is required' });
    }

    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'updates object is required' });
    }

    const allowedUpdates = ['plan', 'subscription_status', 'custom_domain'];
    const updateFields = Object.keys(updates).filter(key => allowedUpdates.includes(key));

    if (updateFields.length === 0) {
      return res.status(400).json({ error: 'No valid update fields provided' });
    }

    const updateClauses = updateFields.map(field => `${field} = ?`);
    const updateValues = updateFields.map(field => updates[field]);
    updateValues.push(...tenant_ids);

    const placeholders = tenant_ids.map(() => '?').join(',');

    db.run(`UPDATE tenants 
      SET ${updateClauses.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id IN (${placeholders})`,
      [...updateValues],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        res.json({ 
          message: `Updated ${this.changes} tenant(s) successfully`,
          updated_count: this.changes
        });
      }
    );
  });

  // Bulk suspend tenants
  router.post('/api/saas/bulk/tenants/suspend', authenticateSuperAdmin, (req, res) => {
    const { tenant_ids, reason } = req.body;

    if (!tenant_ids || !Array.isArray(tenant_ids) || tenant_ids.length === 0) {
      return res.status(400).json({ error: 'tenant_ids array is required' });
    }

    const placeholders = tenant_ids.map(() => '?').join(',');

    db.run(`UPDATE tenants 
      SET subscription_status = 'suspended', updated_at = CURRENT_TIMESTAMP
      WHERE id IN (${placeholders})`,
      tenant_ids,
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Create alerts for suspended tenants
        tenant_ids.forEach(tenantId => {
          db.run(`INSERT INTO system_alerts 
            (tenant_id, alert_type, severity, title, message)
            VALUES (?, ?, 'warning', ?, ?)`,
            [tenantId, 'tenant_suspended', 'Tenant Suspended', 
             reason || 'Tenant has been suspended by admin']);
        });

        res.json({ 
          message: `Suspended ${this.changes} tenant(s) successfully`,
          suspended_count: this.changes
        });
      }
    );
  });

  // Bulk enable features
  router.post('/api/saas/bulk/features/enable', authenticateSuperAdmin, (req, res) => {
    const { tenant_ids, feature_key, enabled = true, reason, expires_at } = req.body;
    const adminId = req.superAdmin?.id;

    if (!tenant_ids || !Array.isArray(tenant_ids) || tenant_ids.length === 0) {
      return res.status(400).json({ error: 'tenant_ids array is required' });
    }

    if (!feature_key) {
      return res.status(400).json({ error: 'feature_key is required' });
    }

    let successCount = 0;
    let errorCount = 0;
    const errors = [];

    const processNext = (index) => {
      if (index >= tenant_ids.length) {
        return res.json({
          message: `Processed ${tenant_ids.length} tenant(s)`,
          success_count: successCount,
          error_count: errorCount,
          errors: errors
        });
      }

      const tenantId = tenant_ids[index];

      db.run(`INSERT INTO tenant_feature_overrides 
        (tenant_id, feature_key, enabled, reason, expires_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, feature_key) DO UPDATE SET
          enabled = excluded.enabled,
          reason = excluded.reason,
          expires_at = excluded.expires_at`,
        [tenantId, feature_key, enabled ? 1 : 0, reason, expires_at, adminId],
        function(err) {
          if (err) {
            errorCount++;
            errors.push({ tenant_id: tenantId, error: err.message });
          } else {
            successCount++;
          }
          processNext(index + 1);
        }
      );
    };

    processNext(0);
  });

  // Send bulk notifications
  router.post('/api/saas/bulk/notifications', authenticateSuperAdmin, (req, res) => {
    const { tenant_ids, subject, message, notification_type = 'info' } = req.body;

    if (!tenant_ids || !Array.isArray(tenant_ids) || tenant_ids.length === 0) {
      return res.status(400).json({ error: 'tenant_ids array is required' });
    }

    if (!subject || !message) {
      return res.status(400).json({ error: 'subject and message are required' });
    }

    // Create alerts for each tenant
    let successCount = 0;
    let errorCount = 0;

    const processNext = (index) => {
      if (index >= tenant_ids.length) {
        return res.json({
          message: `Sent ${successCount} notification(s)`,
          success_count: successCount,
          error_count: errorCount
        });
      }

      const tenantId = tenant_ids[index];

      db.run(`INSERT INTO system_alerts 
        (tenant_id, alert_type, severity, title, message)
        VALUES (?, ?, ?, ?, ?)`,
        [tenantId, 'admin_notification', notification_type, subject, message],
        function(err) {
          if (err) {
            errorCount++;
          } else {
            successCount++;
          }
          processNext(index + 1);
        }
      );
    };

    processNext(0);
  });

  return router;
};
