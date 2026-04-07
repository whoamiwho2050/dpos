/**
 * Tenant Membership Middleware
 * Validates that the authenticated user belongs to the requested tenant.
 * Must be used AFTER authenticateToken and tenantContext middleware.
 */

const tenantMembership = (db) => {
  return (req, res, next) => {
    // Skip if no tenant context (public routes, super admin, etc.)
    if (!req.tenant) return next();

    // Skip if no authenticated user (will be caught by authenticateToken)
    if (!req.user) return next();

    const userId = req.user.id;
    const tenantId = req.tenant.id;

    db.get(
      `SELECT id FROM tenant_users WHERE user_id = ? AND tenant_id = ?`,
      [userId, tenantId],
      (err, row) => {
        if (err) {
          console.error('Tenant membership check error:', err);
          return res.status(500).json({ error: 'Tenant membership verification failed' });
        }

        if (!row) {
          return res.status(403).json({
            error: 'Access denied',
            message: 'You do not have access to this tenant.',
          });
        }

        next();
      }
    );
  };
};

module.exports = tenantMembership;
