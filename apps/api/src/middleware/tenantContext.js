/**
 * Tenant Context Middleware
 * Extracts tenant from subdomain, custom domain, or header
 * Sets req.tenant for all subsequent middleware
 * Validates tenant subscription status
 */

const tenantContext = (db) => {
  return async (req, res, next) => {
    try {
      let tenant = null;
      let tenantId = null;

      // Method 1: Extract from subdomain (e.g., restaurant1.yourdomain.com)
      const host = req.headers.host || '';
      const subdomain = host.split('.')[0];
      
      // Method 2: Extract from custom domain header (if using reverse proxy)
      const customDomain = req.headers['x-tenant-domain'];
      
      // Method 3: Extract from X-Tenant-ID header (for API calls)
      const tenantIdHeader = req.headers['x-tenant-id'];
      
      // Method 4: Extract from X-Tenant-Slug header
      const tenantSlugHeader = req.headers['x-tenant-slug'];

      // Priority: Header > Custom Domain > Subdomain
      if (tenantIdHeader) {
        tenantId = parseInt(tenantIdHeader);
      } else if (tenantSlugHeader) {
        // Look up tenant by slug
        tenant = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM tenants WHERE slug = ?`, [tenantSlugHeader], (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        });
        if (tenant) tenantId = tenant.id;
      } else if (customDomain) {
        // Look up tenant by custom domain
        tenant = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM tenants WHERE custom_domain = ?`, [customDomain], (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        });
        if (tenant) tenantId = tenant.id;
      } else if (subdomain && subdomain !== 'www' && subdomain !== 'api' && subdomain !== 'localhost') {
        // Look up tenant by slug (subdomain)
        tenant = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM tenants WHERE slug = ?`, [subdomain], (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        });
        if (tenant) tenantId = tenant.id;
      }

      // If we have tenantId but not full tenant object, fetch it
      if (tenantId && !tenant) {
        tenant = await new Promise((resolve, reject) => {
          db.get(`SELECT * FROM tenants WHERE id = ?`, [tenantId], (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        });
      }

      // For SaaS admin routes and super admin routes, allow no tenant
      const isSaaSAdminRoute = req.path.startsWith('/api/saas/');
      const isSuperAdminRoute = req.path.startsWith('/api/super-admin/');
      if (isSaaSAdminRoute || isSuperAdminRoute) {
        // Super admin routes don't require tenant context
        req.tenant = null;
        return next();
      }

      // For public routes that don't require tenant (like signup), allow no tenant
      const isPublicSignupRoute = req.path.startsWith('/api/public/tenants/signup') || 
                                  req.path.startsWith('/api/public/tenants/');
      if (isPublicSignupRoute && req.method === 'POST') {
        req.tenant = null;
        return next();
      }

      // If no tenant found and route requires tenant, return error
      if (!tenant) {
        return res.status(404).json({ 
          error: 'Tenant not found',
          message: 'Unable to identify restaurant. Please check your subdomain or contact support.'
        });
      }

      // Check subscription status
      const status = tenant.subscription_status;
      if (status === 'suspended' || status === 'cancelled') {
        // Allow access to billing/settings pages even if suspended
        const allowedRoutes = ['/api/saas/tenants/', '/api/saas/subscriptions/', '/api/public/tenant/'];
        const isAllowedRoute = allowedRoutes.some(route => req.path.startsWith(route));
        
        if (!isAllowedRoute) {
          return res.status(403).json({ 
            error: 'Subscription inactive',
            message: `Your subscription is ${status}. Please update your payment method or contact support.`,
            subscription_status: status
          });
        }
      }

      // Check if subscription has expired
      if (tenant.subscription_ends_at) {
        const subscriptionEnds = new Date(tenant.subscription_ends_at);
        const now = new Date();
        if (subscriptionEnds < now && status !== 'cancelled') {
          // Auto-update status to expired
          db.run(`UPDATE tenants SET subscription_status = 'expired' WHERE id = ?`, [tenant.id], (err) => {
            if (!err) tenant.subscription_status = 'expired';
          });
        }
      }

      // Parse JSON fields
      if (tenant.branding_json) {
        try {
          tenant.branding = JSON.parse(tenant.branding_json);
        } catch (e) {
          tenant.branding = {};
        }
      } else {
        tenant.branding = {};
      }

      if (tenant.settings_json) {
        try {
          tenant.settings = JSON.parse(tenant.settings_json);
        } catch (e) {
          tenant.settings = {};
        }
      } else {
        tenant.settings = {};
      }

      // Attach tenant to request
      req.tenant = tenant;
      req.tenantId = tenant.id;

      next();
    } catch (error) {
      console.error('Tenant context error:', error);
      return res.status(500).json({ 
        error: 'Tenant resolution failed',
        message: 'An error occurred while identifying your restaurant. Please try again.'
      });
    }
  };
};

module.exports = tenantContext;
