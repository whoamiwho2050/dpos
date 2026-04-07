/**
 * Feature Management API Routes
 * Manage tenant features and plan overrides
 */

const express = require('express');
const router = express.Router();
const { PLAN_FEATURES, getPlanLimits } = require('../middleware/featureGate');

module.exports = (db, authenticateToken, requireRole, authenticateSuperAdmin) => {
  // Get all available features
  router.get('/api/saas/features/available', authenticateSuperAdmin, (req, res) => {
    const allFeatures = new Set();
    Object.values(PLAN_FEATURES).forEach(features => {
      features.forEach(f => allFeatures.add(f));
    });

    const featuresList = Array.from(allFeatures).map(key => ({
      key,
      name: key.replace(/_/g, ' ').replace(/\./g, ' - '),
      available_in: Object.entries(PLAN_FEATURES)
        .filter(([plan, features]) => features.includes(key))
        .map(([plan]) => plan)
    }));

    res.json(featuresList);
  });

  // Get tenant features (plan features + overrides)
  router.get('/api/saas/features/tenants/:id', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;

    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!tenant) {
        return res.status(404).json({ error: 'Tenant not found' });
      }

      // Get plan features
      const plan = tenant.plan || 'basic';
      const planFeatures = PLAN_FEATURES[plan] || PLAN_FEATURES.basic;
      const planLimits = getPlanLimits(plan);

      // Get overrides
      db.all(`SELECT 
        tfo.*,
        u.username as created_by_username
      FROM tenant_feature_overrides tfo
      LEFT JOIN users u ON tfo.created_by = u.id
      WHERE tfo.tenant_id = ?`, [tenantId], (err, overrides) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Build feature list with override status
        const features = planFeatures.map(featureKey => {
          const override = overrides.find(o => o.feature_key === featureKey);
          return {
            key: featureKey,
            enabled: override ? override.enabled : true,
            source: override ? 'override' : 'plan',
            override: override ? {
              reason: override.reason,
              expires_at: override.expires_at,
              created_by: override.created_by_username,
              created_at: override.created_at
            } : null
          };
        });

        // Add overrides that aren't in plan
        overrides.forEach(override => {
          if (!planFeatures.includes(override.feature_key)) {
            features.push({
              key: override.feature_key,
              enabled: override.enabled,
              source: 'override',
              override: {
                reason: override.reason,
                expires_at: override.expires_at,
                created_by: override.created_by_username,
                created_at: override.created_at
              }
            });
          }
        });

        res.json({
          tenant: {
            id: tenant.id,
            name: tenant.name,
            plan: plan
          },
          plan_features: planFeatures,
          plan_limits: planLimits,
          features: features,
          overrides: overrides
        });
      });
    });
  });

  // Add feature override
  router.post('/api/saas/features/tenants/:id/override', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const { feature_key, enabled = true, reason, expires_at } = req.body;

    if (!feature_key) {
      return res.status(400).json({ error: 'feature_key is required' });
    }

    // Verify tenant exists
    db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, tenant) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (!tenant) {
        return res.status(404).json({ error: 'Tenant not found' });
      }

      // Insert or update override
      db.run(`INSERT INTO tenant_feature_overrides 
        (tenant_id, feature_key, enabled, reason, expires_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, feature_key) DO UPDATE SET
          enabled = excluded.enabled,
          reason = excluded.reason,
          expires_at = excluded.expires_at`,
        [tenantId, feature_key, enabled ? 1 : 0, reason, expires_at, req.superAdmin?.id],
        function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }

          res.status(201).json({ 
            message: 'Feature override added successfully',
            id: this.lastID 
          });
        }
      );
    });
  });

  // Remove feature override
  router.delete('/api/saas/features/tenants/:id/override/:featureKey', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const featureKey = req.params.featureKey;

    db.run(`DELETE FROM tenant_feature_overrides 
      WHERE tenant_id = ? AND feature_key = ?`,
      [tenantId, featureKey],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Override not found' });
        }

        res.json({ message: 'Feature override removed successfully' });
      }
    );
  });

  // Change tenant plan
  router.put('/api/saas/features/tenants/:id/plan', authenticateSuperAdmin, (req, res) => {
    const tenantId = req.params.id;
    const { plan, reason } = req.body;

    if (!plan || !['basic', 'pro', 'enterprise'].includes(plan)) {
      return res.status(400).json({ error: 'Valid plan (basic, pro, or enterprise) is required' });
    }

    db.run(`UPDATE tenants SET plan = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [plan, tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Tenant not found' });
        }

        res.json({
          message: 'Tenant plan updated successfully',
          plan,
          reason: reason || null,
        });
      }
    );
  });

  return router;
};
