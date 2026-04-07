/**
 * Super Admin Authentication Middleware
 * Validates JWT tokens specifically for super admin access
 * Completely separate from regular admin authentication
 */

const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

const authenticateSuperAdmin = (req, res, next) => {
  // Get token from header
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Verify token
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }

    // Verify this is a super admin token
    if (!decoded.super_admin) {
      return res.status(403).json({ error: 'Super admin access required' });
    }

    // Attach super admin info to request
    req.superAdmin = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
      role: decoded.role || 'super_admin',
    };

    if (
      req.superAdmin.role === 'readonly_admin' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    ) {
      return res.status(403).json({ error: 'Read-only administrators cannot perform this action' });
    }

    next();
  });
};

module.exports = authenticateSuperAdmin;
