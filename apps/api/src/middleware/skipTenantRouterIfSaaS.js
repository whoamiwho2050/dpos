/**
 * For routers mounted with app.use('/', router) that enforce tenant context.
 * Super admin / SaaS routes (/api/saas/*, /api/super-admin/*) must skip these
 * routers so later-registered handlers (announcements, support, …) can run.
 */
module.exports = function skipTenantRouterIfSaaS(req, res, next) {
  if (req.path.startsWith('/api/saas/') || req.path.startsWith('/api/super-admin/')) {
    return next('router');
  }
  next();
};
