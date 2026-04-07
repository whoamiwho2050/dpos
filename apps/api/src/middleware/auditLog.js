/**
 * Audit Logging Middleware
 * Logs super admin mutating actions on /api/saas/* after the response completes
 * (so req.superAdmin is set by route-level authenticateSuperAdmin).
 */

function getActionFromPath(path, method) {
  const pathParts = path.split('/').filter((p) => p);
  const relevantParts = pathParts.slice(2);

  if (relevantParts.length === 0) {
    return `${method.toLowerCase()}_unknown`;
  }

  const resource = relevantParts[0];
  const action = relevantParts[relevantParts.length - 1];

  const actionMap = {
    suspend: 'tenant_suspended',
    resolve: 'ticket_resolved',
    override: 'feature_override_added',
    update: `${resource}_updated`,
    create: `${resource}_created`,
    delete: `${resource}_deleted`,
    get: `${resource}_viewed`,
  };

  if (actionMap[action]) {
    return actionMap[action];
  }

  const methodActions = {
    GET: `${resource}_viewed`,
    POST: `${resource}_created`,
    PUT: `${resource}_updated`,
    DELETE: `${resource}_deleted`,
  };

  return methodActions[method] || `${method.toLowerCase()}_${resource}`;
}

function getResourceTypeFromPath(path) {
  const pathParts = path.split('/').filter((p) => p);
  const relevantParts = pathParts.slice(2);

  if (relevantParts.length === 0) {
    return 'unknown';
  }

  const resourceMap = {
    tenants: 'tenant',
    tickets: 'ticket',
    features: 'feature',
    health: 'health',
    analytics: 'analytics',
    bulk: 'bulk_operation',
    support: 'ticket',
  };

  return resourceMap[relevantParts[0]] || relevantParts[0];
}

const auditLog = (db) => {
  return (req, res, next) => {
    const fullPath = (req.originalUrl || req.url || '').split('?')[0];
    if (!fullPath.startsWith('/api/saas/')) {
      return next();
    }

    res.on('finish', () => {
      if (!req.superAdmin) return;
      if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;

      const action = getActionFromPath(fullPath, req.method);
      const resourceType = getResourceTypeFromPath(fullPath);
      const resourceId = req.params?.id || req.body?.id || null;

      const details = {
        method: req.method,
        path: fullPath,
        params: req.params,
        query: req.query,
        body_keys: Object.keys(req.body || {}),
        status_code: res.statusCode,
        response_success: res.statusCode < 400,
      };

      db.run(
        `INSERT INTO super_admin_audit_logs 
        (admin_user_id, action, resource_type, resource_id, details_json, ip_address, user_agent)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          req.superAdmin.id,
          action,
          resourceType,
          resourceId,
          JSON.stringify(details),
          req.ip || req.connection.remoteAddress,
          req.get('user-agent') || 'Unknown',
        ],
        (err) => {
          if (err) {
            console.error('Error logging audit:', err);
          }
        }
      );
    });

    next();
  };
};

module.exports = auditLog;
