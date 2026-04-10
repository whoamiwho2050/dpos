require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const Tesseract = require('tesseract.js');
const { extractPdfText } = require('./utils/pdfExtractText');
const PDFDocument = require('pdfkit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const NotificationService = require('./services/notificationService');
const UsageTracker = require('./services/usageTracker');
const tenantContext = require('./middleware/tenantContext');
const terminalContext = require('./middleware/terminalContext');
const { requireFeature, hasFeature, getPlanLimits } = require('./middleware/featureGate');
const TenantAwareDB = require('./utils/dbQuery');
const { applySqliteLoadPragmas } = require('./utils/sqliteLoadPragmas');
const { setupRedisScaling } = require('./utils/setupRedisScaling');
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

const app = express();

const trustProxyEnv = process.env.TRUST_PROXY;
if (trustProxyEnv !== undefined && trustProxyEnv !== '') {
  const lower = String(trustProxyEnv).toLowerCase();
  if (lower !== '0' && lower !== 'false' && lower !== 'no') {
    const n = parseInt(trustProxyEnv, 10);
    if (!Number.isNaN(n) && n >= 1) {
      app.set('trust proxy', n);
    } else {
      app.set('trust proxy', 1);
    }
  }
}

const server = http.createServer(app);

// Comma-separated; include marketplace Vite (5173) by default for local dev
const DEFAULT_FRONTEND_ORIGINS =
  'http://localhost:3000,http://localhost:4000,http://localhost:5173,https://tkawa.vercel.app';
const FRONTEND_URL = process.env.FRONTEND_URL || DEFAULT_FRONTEND_ORIGINS;
const allowedFrontendOrigins = FRONTEND_URL.split(',').map((s) => s.trim());

const io = new Server(server, {
  cors: {
    origin: allowedFrontendOrigins,
    methods: ['GET', 'POST'],
  },
});

const { ports } = require('@tkawa/config');
const PORT = process.env.PORT || ports.API;

// Middleware
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedFrontendOrigins.includes(origin)) return callback(null, true);
      if (
        process.env.NODE_ENV !== 'production' &&
        /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(?::\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

const authWindowMs = Math.max(
  60_000,
  parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10) || 15 * 60 * 1000
);
const authMax = Math.max(1, parseInt(process.env.AUTH_RATE_LIMIT_MAX || '20', 10) || 20);

const superAdminAuthWindowMs = Math.max(
  60_000,
  parseInt(
    process.env.SUPER_ADMIN_AUTH_RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000),
    10
  ) || 15 * 60 * 1000
);
const superAdminAuthMax = Math.max(
  1,
  parseInt(process.env.SUPER_ADMIN_AUTH_RATE_LIMIT_MAX || '10', 10) || 10
);

const apiWindowMs = Math.max(1000, parseInt(process.env.API_RATE_LIMIT_WINDOW_MS || '60000', 10) || 60_000);
const apiMax = Math.max(1, parseInt(process.env.API_RATE_LIMIT_MAX || '1000', 10) || 1000);

const authLimitConfig = {
  windowMs: authWindowMs,
  max: authMax,
  message: { error: 'Too many login attempts, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false,
};
const superAdminAuthLimitConfig = {
  windowMs: superAdminAuthWindowMs,
  max: superAdminAuthMax,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
};
const apiLimitConfig = {
  windowMs: apiWindowMs,
  max: apiMax,
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
};

let _authLimiter = rateLimit(authLimitConfig);
let _superAdminAuthLimiter = rateLimit(superAdminAuthLimitConfig);
let _apiLimiter = rateLimit(apiLimitConfig);

const authLimiter = (req, res, next) => _authLimiter(req, res, next);
const superAdminAuthLimiter = (req, res, next) => _superAdminAuthLimiter(req, res, next);
const apiLimiter = (req, res, next) => _apiLimiter(req, res, next);

app.use('/api/', apiLimiter);

/** Block read-only super admins from mutating requests (shared by token paths). */
const blockReadonlySuperAdmin = (req, res) => {
  if (
    req.superAdmin &&
    req.superAdmin.role === 'readonly_admin' &&
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  ) {
    res.status(403).json({ error: 'Read-only administrators cannot perform this action' });
    return true;
  }
  return false;
};

// Authentication middleware (tenant users: req.user; super admin tokens: req.superAdmin only)
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    if (decoded.super_admin) {
      req.superAdmin = {
        id: decoded.id,
        username: decoded.username,
        email: decoded.email,
        role: decoded.role || 'super_admin',
      };
      if (blockReadonlySuperAdmin(req, res)) return;
      return next();
    }
    if (decoded.consumer) {
      req.consumer = { id: decoded.id, email: decoded.email };
      return next();
    }
    req.user = decoded;
    next();
  });
};

// Role-based access control middleware (legacy, kept for compatibility)
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

// Permission-based access control middleware
// Resolution: user-level override (grant/deny) > role-level permissions > deny
const requirePermission = (...permissionKeys) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userId = req.user.id;
    const userRole = req.user.role;

    // Admin role always has full access (mirrors client-side hasPermission behaviour)
    if (userRole === 'admin') {
      return next();
    }

    // Check user-level overrides first, then role-level permissions
    db.all(`
      SELECT p.key, up.grant_type
      FROM user_permissions up
      INNER JOIN permissions p ON up.permission_id = p.id
      WHERE up.user_id = ? AND p.key IN (${permissionKeys.map(() => '?').join(',')})
    `, [userId, ...permissionKeys], (err, userOverrides) => {
      if (err) {
        console.error('Permission check error:', err);
        return res.status(500).json({ error: 'Permission check failed' });
      }

      // Build map of user overrides
      const overrideMap = {};
      (userOverrides || []).forEach(o => { overrideMap[o.key] = o.grant_type; });

      // Check if any requested permission is explicitly denied
      const hasDeny = permissionKeys.some(k => overrideMap[k] === 'deny');
      if (hasDeny) {
        return res.status(403).json({ error: 'Permission denied' });
      }

      // Check if all requested permissions are explicitly granted at user level
      const allGrantedByUser = permissionKeys.every(k => overrideMap[k] === 'grant');
      if (allGrantedByUser) {
        return next();
      }

      // For remaining keys, check role-level permissions
      const remainingKeys = permissionKeys.filter(k => !overrideMap[k]);
      if (remainingKeys.length === 0) {
        return next();
      }

      db.all(`
        SELECT p.key
        FROM role_permissions rp
        INNER JOIN permissions p ON rp.permission_id = p.id
        INNER JOIN roles r ON rp.role_id = r.id
        WHERE r.name = ? AND p.key IN (${remainingKeys.map(() => '?').join(',')})
      `, [userRole, ...remainingKeys], (err, rolePerms) => {
        if (err) {
          console.error('Role permission check error:', err);
          return res.status(500).json({ error: 'Permission check failed' });
        }

        const rolePermKeys = new Set((rolePerms || []).map(rp => rp.key));
        const allGranted = remainingKeys.every(k => rolePermKeys.has(k));

        if (allGranted) {
          return next();
        }

        return res.status(403).json({ error: 'Insufficient permissions' });
      });
    });
  };
};

// Helper: Get all effective permissions for a user
function getUserPermissions(userId, userRole, callback) {
  // Get role permissions
  db.all(`
    SELECT p.key, p.name, p.module, p.description
    FROM role_permissions rp
    INNER JOIN permissions p ON rp.permission_id = p.id
    INNER JOIN roles r ON rp.role_id = r.id
    WHERE r.name = ?
  `, [userRole], (err, rolePerms) => {
    if (err) return callback(err, []);

    // Get user overrides
    db.all(`
      SELECT p.key, p.name, p.module, p.description, up.grant_type
      FROM user_permissions up
      INNER JOIN permissions p ON up.permission_id = p.id
      WHERE up.user_id = ?
    `, [userId], (err, userOverrides) => {
      if (err) return callback(err, []);

      // Build effective permissions
      const overrideMap = {};
      (userOverrides || []).forEach(o => { overrideMap[o.key] = o; });

      const effective = new Map();

      // Start with role permissions
      (rolePerms || []).forEach(p => {
        if (overrideMap[p.key]?.grant_type !== 'deny') {
          effective.set(p.key, { key: p.key, name: p.name, module: p.module, description: p.description, source: 'role' });
        }
      });

      // Add user-level grants
      (userOverrides || []).filter(o => o.grant_type === 'grant').forEach(o => {
        effective.set(o.key, { key: o.key, name: o.name, module: o.module, description: o.description, source: 'user' });
      });

      callback(null, Array.from(effective.values()));
    });
  });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `invoice-${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|pdf/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype) || file.mimetype === 'application/pdf';
    
    if (extname && mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('Only image files (JPEG, PNG) and PDF files are allowed!'));
    }
  }
});

// Database initialization (SQLite default; PostgreSQL when USE_POSTGRES=true and DATABASE_URL is set)
const usePostgres =
  String(process.env.USE_POSTGRES || '').toLowerCase() === 'true' &&
  process.env.DATABASE_URL &&
  String(process.env.DATABASE_URL).trim();

let db;
if (usePostgres) {
  try {
    const { createPgPool } = require('./db/pgPool');
    const PgCompatDatabase = require('./db/pgCompatDatabase');
    db = new PgCompatDatabase(createPgPool());
    if (process.env.NODE_ENV !== 'test') {
      console.log('Database: PostgreSQL (DATABASE_URL)');
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
} else {
  const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'database.sqlite');
  db = new sqlite3.Database(dbPath);
  applySqliteLoadPragmas(db);
}

const stripeLib = process.env.STRIPE_SECRET_KEY ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null;
// Marketplace webhook is registered after marketplaceRoutes (see below) so the router ref is available
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Initialize tenant-aware database wrapper
const tenantDbPath = process.env.TENANT_DB_PATH || path.join(__dirname, 'tenant_databases');
const tenantDb = new TenantAwareDB(db, tenantDbPath);

// Initialize notification service (after db is ready)
let notificationService;
let usageTracker;
let orderLockService;
setTimeout(() => { 
  notificationService = new NotificationService(db);
  usageTracker = new UsageTracker(db);
  const OrderLockService = require('./services/orderLockService');
  orderLockService = new OrderLockService(db);
  
  // Clean up expired locks every 5 minutes
  setInterval(() => {
    orderLockService.cleanupExpiredLocks().catch(err => {
      console.error('Error cleaning up expired locks:', err);
    });
  }, 5 * 60 * 1000);
}, 1000);

// Public health check endpoint (no auth required, for Docker/K8s/load balancers)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

// Tenant membership middleware (validates user belongs to tenant)
const tenantMembership = require('./middleware/tenantMembership');

// Apply tenant context middleware first so /api/terminals and other routes get req.tenant (e.g. from JWT)
app.use((req, res, next) => {
  // Skip tenant context for public routes that don't require tenant
  const publicNoTenantRoutes = [
    '/api/public/tenants/signup',
    '/api/public/tenants/register',
    '/api/public/tenants/',
    '/api/auth/login',  // Login doesn't need tenant context - user authenticates first
    '/api/public/customers/login',  // Customer login also doesn't need tenant context
    '/api/marketplace/auth/',
    '/api/marketplace/public/',
  ];
  
  if (publicNoTenantRoutes.some(route => req.path.startsWith(route))) {
    if (req.headers['x-tenant-id'] || req.headers['x-tenant-slug']) {
      return tenantContext(db)(req, res, next);
    }
    return next();
  }

  // Check for explicit tenant info from headers or subdomain
  const hasTenantInfo = req.headers['x-tenant-id'] || req.headers['x-tenant-slug'] || req.headers['x-tenant-domain'];
  const host = (req.headers.host || '').split(':')[0]; // strip port
  const subdomain = host.split('.')[0];
  const hasSubdomain = subdomain && subdomain !== 'www' && subdomain !== 'api' && subdomain !== 'localhost' && !subdomain.match(/^\d/);
  
  if (!hasTenantInfo && !hasSubdomain) {
    // No explicit tenant info: try to resolve from the user's JWT token
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
        if (decoded.tenant_id) {
          req.headers['x-tenant-id'] = String(decoded.tenant_id);
          return tenantContext(db)(req, res, next);
        }
      } catch (e) {
        // Token invalid or expired; fall through to no-tenant mode
      }
    }
    req.tenant = null;
    return next();
  }

  // Apply tenant context middleware
  tenantContext(db)(req, res, next);
});

// Global authentication guard for all /api/ routes except public/auth endpoints (before membership so req.user is set)
app.use((req, res, next) => {
  const publicPaths = [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/terminal-setup',
    '/api/auth/pin-users',
    '/api/auth/pin-login',
    '/api/super-admin/',
    '/api/saas/',
    '/api/public/',
    '/api/sync/check',
    '/api/marketplace/auth/',
    '/api/marketplace/public/',
    '/api/marketplace/webhooks/stripe',
    '/api/pos/marketplace/',
  ];
  if (!req.path.startsWith('/api/') || publicPaths.some(p => req.path.startsWith(p))) {
    return next();
  }
  authenticateToken(req, res, next);
});

// Apply tenant membership check (user must belong to the tenant; requires req.user and req.tenant)
app.use(tenantMembership(db));

// Auth routes MUST be registered before tenant-scoped routers (stock, menu, payments, etc.).
// Those routers use router-level requireTenant middleware; if mounted first, they intercept /api/auth/login.
const authRoutes = require('./routes/auth')(db, { authenticateToken, authLimiter, getUserPermissions });
app.use('/', authRoutes);

const marketplaceRoutes = require('./routes/marketplace')(db, { authLimiter, stripe: stripeLib });
app.use('/', marketplaceRoutes);

const marketplaceVendorRoutes = require('./routes/marketplaceVendor')(db, { authLimiter, authenticateToken });
app.use('/', marketplaceVendorRoutes);

const posMarketplaceRoutes = require('./routes/posMarketplace')(db, { authenticateToken });
app.use('/', posMarketplaceRoutes);

app.post(
  '/api/marketplace/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  require('./routes/marketplaceWebhook')(db, stripeLib, marketplaceRoutes)
);

// Super admin login — must be registered before tenant-scoped routers (same issue as /api/auth/login)
app.post('/api/super-admin/login', superAdminAuthLimiter, (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  db.get(`SELECT * FROM super_admins WHERE username = ? AND is_active = 1`, [username], async (err, superAdmin) => {
    if (err) {
      console.error('Database error during super admin login:', err);
      return res.status(500).json({ error: err.message });
    }
    if (!superAdmin) {
      console.log(`Super admin login attempt failed: User '${username}' not found or inactive`);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!superAdmin.password_hash) {
      console.error(`Super admin login attempt failed: User '${username}' has no password hash`);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    try {
      const validPassword = await bcrypt.compare(password, superAdmin.password_hash);
      if (!validPassword) {
        console.log(`Super admin login attempt failed: Invalid password for user '${username}'`);
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    } catch (bcryptError) {
      console.error('Password comparison error:', bcryptError);
      return res.status(500).json({ error: 'Authentication error' });
    }

    if (superAdmin.totp_enabled) {
      const totp = req.body.totp;
      if (!totp) {
        return res.status(401).json({ error: 'Two-factor authentication required', requires_totp: true });
      }
      try {
        const { verifySync } = await import('otplib');
        const vr = verifySync({
          secret: superAdmin.totp_secret,
          token: String(totp).trim().replace(/\s/g, ''),
        });
        if (!superAdmin.totp_secret || !vr.valid) {
          return res.status(401).json({ error: 'Invalid authenticator code' });
        }
      } catch (totpErr) {
        console.error('TOTP verify error:', totpErr);
        return res.status(500).json({ error: 'Two-factor verification failed' });
      }
    }

    db.run(`UPDATE super_admins SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?`, [superAdmin.id]);

    const token = jwt.sign(
      {
        id: superAdmin.id,
        username: superAdmin.username,
        email: superAdmin.email,
        super_admin: true,
        role: superAdmin.role || 'super_admin',
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      token,
      superAdmin: {
        id: superAdmin.id,
        username: superAdmin.username,
        email: superAdmin.email,
        full_name: superAdmin.full_name,
        role: superAdmin.role || 'super_admin',
      }
    });
  });
});

// SaaS audit: must run before any /api/saas route handlers so res.on('finish') wraps responses
const auditLogMiddleware = require('./middleware/auditLog');
app.use('/api/saas', auditLogMiddleware(db));

// Mount tenant routes (after tenant context + auth so tenant routes have req.tenant where needed)
const tenantRoutes = require('./routes/tenants')(db, authenticateToken, requireRole, { emitUpdate });
app.use('/', tenantRoutes);

// Mount terminal routes (after tenant context so GET /api/terminals has req.tenant)
const terminalRoutes = require('./routes/terminals')(db, authenticateToken, requireRole, terminalContext);
app.use('/', terminalRoutes);

// Mount extracted route modules (after global auth guard)
const stockRoutes = require('./routes/stock')(db, { authenticateToken, emitUpdate });
app.use('/', stockRoutes);

const kitchenItemRoutes = require('./routes/kitchenItems')(db, { authenticateToken, requirePermission, emitUpdate });
app.use('/', kitchenItemRoutes);

const inventoryCountRoutes = require('./routes/inventoryCounts')(db, { authenticateToken, requirePermission, emitUpdate });
app.use('/', inventoryCountRoutes);

const purchasingRoutes = require('./routes/purchasing')(db, { authenticateToken, requirePermission, emitUpdate });
app.use('/', purchasingRoutes);

const paymentRoutes = require('./routes/payments')(db, { authenticateToken, requirePermission, emitUpdate });
app.use('/', paymentRoutes);

const customerRoutes = require('./routes/customers')(db, { authenticateToken, requirePermission, emitUpdate });
app.use('/', customerRoutes);

const invoiceRoutes = require('./routes/invoices')(db, { authenticateToken, requirePermission, emitUpdate, upload, getNotificationService: () => notificationService });
app.use('/', invoiceRoutes);

// Scheduled order processing
const processScheduledOrders = () => {
  const now = new Date().toISOString();
  db.all(`SELECT * FROM orders WHERE status = 'scheduled' AND scheduled_time <= ? AND scheduled_time IS NOT NULL`, [now], (err, orders) => {
    if (err) {
      console.error('Error processing scheduled orders:', err);
      return;
    }

    orders.forEach(order => {
      // Update order status to pending
      db.run(`UPDATE orders SET status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [order.id], (err) => {
        if (err) {
          console.error(`Error updating scheduled order ${order.id}:`, err);
          return;
        }

        // Send notification that order is now being processed
        if (notificationService && (order.customer_name || order.customer_phone)) {
          notificationService.notifyOrderStatusChange(
            { ...order, status: 'pending' },
            'scheduled',
            'pending',
            []
          );
        }

        emitUpdate('orders:updated', null);
        emitUpdate('order:status-updated', { ...order, status: 'pending' });
      });
    });
  });
};

// Process scheduled orders every minute
setInterval(processScheduledOrders, 60000);

// Initialize database schema — see bootstrap() at end of file (await before listen)
const initializeSchema = require('./database/schema');
const MigrationRunner = require('./database/migrations');

// Legacy inline schema kept as fallback — remove once schema.js is verified
const SKIP_INLINE_SCHEMA = true;
if (!SKIP_INLINE_SCHEMA) {
db.serialize(() => {
  // Menu Items table
  db.run(`CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    category TEXT,
    image_url TEXT,
    is_available BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Modifiers table (for add-ons, sizes, etc.)
  db.run(`CREATE TABLE IF NOT EXISTS modifiers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    price_adjustment REAL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Menu Item Modifiers (many-to-many relationship)
  db.run(`CREATE TABLE IF NOT EXISTS menu_item_modifiers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    modifier_id INTEGER NOT NULL,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (modifier_id) REFERENCES modifiers(id) ON DELETE CASCADE,
    UNIQUE(menu_item_id, modifier_id)
  )`);

  // Menu Bundles table
  db.run(`CREATE TABLE IF NOT EXISTS menu_bundles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    image_url TEXT,
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Menu Bundle Items (many-to-many relationship)
  db.run(`CREATE TABLE IF NOT EXISTS menu_bundle_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bundle_id INTEGER NOT NULL,
    menu_item_id INTEGER NOT NULL,
    quantity INTEGER DEFAULT 1,
    FOREIGN KEY (bundle_id) REFERENCES menu_bundles(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
  )`);

  // Menu Item Recommendations
  db.run(`CREATE TABLE IF NOT EXISTS menu_item_recommendations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    recommended_item_id INTEGER NOT NULL,
    recommendation_type TEXT DEFAULT 'frequently_ordered',
    priority INTEGER DEFAULT 0,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (recommended_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
  )`);

  // Daily Specials
  db.run(`CREATE TABLE IF NOT EXISTS daily_specials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    special_price REAL,
    start_time TIME,
    end_time TIME,
    day_of_week INTEGER,
    is_active BOOLEAN DEFAULT 1,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
  )`);

  // Group Orders
  db.run(`CREATE TABLE IF NOT EXISTS group_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_code TEXT NOT NULL UNIQUE,
    table_id INTEGER,
    status TEXT DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (table_id) REFERENCES restaurant_tables(id)
  )`);

  // Stock Categories table
  db.run(`CREATE TABLE IF NOT EXISTS stock_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Stock Batches table for expiry tracking
  db.run(`CREATE TABLE IF NOT EXISTS stock_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stock_id INTEGER NOT NULL,
    batch_number TEXT,
    quantity REAL NOT NULL,
    expiry_date DATE,
    cost_per_unit REAL,
    received_date DATE DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (stock_id) REFERENCES stock(id) ON DELETE CASCADE
  )`);

  // Ingredients/Stock table
  db.run(`CREATE TABLE IF NOT EXISTS stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    unit TEXT DEFAULT 'pieces',
    quantity REAL NOT NULL DEFAULT 0,
    min_threshold REAL DEFAULT 10,
    cost_per_unit REAL DEFAULT 0,
    supplier TEXT,
    category TEXT,
    expiry_date DATE,
    track_expiry BOOLEAN DEFAULT 0,
    expiry_alert_days INTEGER DEFAULT 7,
    last_restocked DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Add expiry tracking columns if they don't exist (migration)
  db.run(`ALTER TABLE stock ADD COLUMN expiry_date DATE`, (err) => {});
  db.run(`ALTER TABLE stock ADD COLUMN track_expiry BOOLEAN DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE stock ADD COLUMN expiry_alert_days INTEGER DEFAULT 7`, (err) => {});

  // Add category column if it doesn't exist (migration)
  db.run(`ALTER TABLE stock ADD COLUMN category TEXT`, (err) => {});

  // Menu Item Ingredients (what ingredients are needed for each menu item)
  db.run(`CREATE TABLE IF NOT EXISTS menu_item_ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    stock_id INTEGER NOT NULL,
    quantity_required REAL NOT NULL DEFAULT 1,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (stock_id) REFERENCES stock(id) ON DELETE CASCADE
  )`);

  // Orders table
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT UNIQUE NOT NULL,
    total_amount REAL NOT NULL,
    status TEXT DEFAULT 'pending',
    customer_name TEXT,
    customer_phone TEXT,
    customer_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id)
  )`);

  // Add customer_id column if it doesn't exist (migration)
  db.run(`ALTER TABLE orders ADD COLUMN customer_id INTEGER`, (err) => {
    // Ignore error if column already exists
  });

  // Order Items table
  db.run(`CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    menu_item_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    price REAL NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
  )`);

  // Order Item Modifiers
  db.run(`CREATE TABLE IF NOT EXISTS order_item_modifiers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_item_id INTEGER NOT NULL,
    modifier_id INTEGER NOT NULL,
    FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
    FOREIGN KEY (modifier_id) REFERENCES modifiers(id)
  )`);

  // Stock Transactions (for tracking stock changes)
  db.run(`CREATE TABLE IF NOT EXISTS stock_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stock_id INTEGER NOT NULL,
    quantity_change REAL NOT NULL,
    quantity_before REAL,
    quantity_after REAL,
    transaction_type TEXT NOT NULL,
    reason_code TEXT,
    reference_id INTEGER,
    user_id INTEGER,
    cost_at_transaction REAL,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (stock_id) REFERENCES stock(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  // Add new columns to existing stock_transactions table (migration)
  db.run(`ALTER TABLE stock_transactions ADD COLUMN quantity_before REAL`, (err) => {});
  db.run(`ALTER TABLE stock_transactions ADD COLUMN quantity_after REAL`, (err) => {});
  db.run(`ALTER TABLE stock_transactions ADD COLUMN user_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE stock_transactions ADD COLUMN cost_at_transaction REAL`, (err) => {});
  db.run(`ALTER TABLE stock_transactions ADD COLUMN reason_code TEXT`, (err) => {});

  // Payments table
  db.run(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT DEFAULT 'completed',
    transaction_id TEXT,
    change_amount REAL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id)
  )`);

  // Users table
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'cashier',
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_login DATETIME
  )`);

  // User activity logs
  db.run(`CREATE TABLE IF NOT EXISTS user_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT,
    details TEXT,
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  // Customers table
  db.run(`CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT UNIQUE,
    email TEXT,
    address TEXT,
    total_orders INTEGER DEFAULT 0,
    total_spent REAL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Loyalty points table
  db.run(`CREATE TABLE IF NOT EXISTS loyalty_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER UNIQUE NOT NULL,
    points_balance INTEGER DEFAULT 0,
    tier TEXT DEFAULT 'Bronze',
    total_points_earned INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
  )`);

  // Loyalty transactions table
  db.run(`CREATE TABLE IF NOT EXISTS loyalty_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    points_change INTEGER NOT NULL,
    transaction_type TEXT NOT NULL,
    order_id INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
    FOREIGN KEY (order_id) REFERENCES orders(id)
  )`);

  // Suppliers table
  db.run(`CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    contact_person TEXT,
    email TEXT,
    phone TEXT,
    address TEXT,
    notes TEXT,
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Add supplier_id to stock table (migration)
  db.run(`ALTER TABLE stock ADD COLUMN supplier_id INTEGER`, (err) => {});

  // ==================== MENU MANAGEMENT ENHANCEMENT TABLES ====================

  // Menu Categories - structured hierarchy with scheduling
  db.run(`CREATE TABLE IF NOT EXISTS menu_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    parent_id INTEGER,
    display_order INTEGER DEFAULT 0,
    icon TEXT,
    color TEXT,
    is_active BOOLEAN DEFAULT 1,
    available_from TEXT,
    available_until TEXT,
    available_days TEXT,
    print_station_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parent_id) REFERENCES menu_categories(id) ON DELETE SET NULL
  )`);

  // Dietary tags - allergens and dietary labels
  db.run(`CREATE TABLE IF NOT EXISTS dietary_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL DEFAULT 'dietary',
    icon TEXT,
    color TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Menu item tags - many-to-many
  db.run(`CREATE TABLE IF NOT EXISTS menu_item_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES dietary_tags(id) ON DELETE CASCADE,
    UNIQUE(menu_item_id, tag_id)
  )`);

  // Modifier groups - structured grouping with selection rules
  db.run(`CREATE TABLE IF NOT EXISTS modifier_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    display_order INTEGER DEFAULT 0,
    is_required BOOLEAN DEFAULT 0,
    min_selections INTEGER DEFAULT 0,
    max_selections INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Menu item modifier groups - links items to modifier groups
  db.run(`CREATE TABLE IF NOT EXISTS menu_item_modifier_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    modifier_group_id INTEGER NOT NULL,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (modifier_group_id) REFERENCES modifier_groups(id) ON DELETE CASCADE,
    UNIQUE(menu_item_id, modifier_group_id)
  )`);

  // Combo meals
  db.run(`CREATE TABLE IF NOT EXISTS combo_meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    discount_type TEXT DEFAULT 'fixed',
    discount_value REAL DEFAULT 0,
    is_active BOOLEAN DEFAULT 1,
    category_id INTEGER,
    image_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES menu_categories(id) ON DELETE SET NULL
  )`);

  // Combo meal items
  db.run(`CREATE TABLE IF NOT EXISTS combo_meal_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    combo_id INTEGER NOT NULL,
    menu_item_id INTEGER NOT NULL,
    is_required BOOLEAN DEFAULT 1,
    group_name TEXT,
    FOREIGN KEY (combo_id) REFERENCES combo_meals(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
  )`);

  // Courses - defines available course levels
  db.run(`CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    display_order INTEGER DEFAULT 0,
    default_fire_delay_minutes INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Order courses - tracks course status per order
  db.run(`CREATE TABLE IF NOT EXISTS order_courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    course_id INTEGER NOT NULL,
    status TEXT DEFAULT 'waiting',
    fired_at DATETIME,
    ready_at DATETIME,
    served_at DATETIME,
    auto_fire_delay_minutes INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES courses(id)
  )`);

  // Print stations - kitchen/bar stations
  db.run(`CREATE TABLE IF NOT EXISTS print_stations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    station_type TEXT DEFAULT 'kitchen',
    printer_type TEXT DEFAULT 'screen',
    printer_ip TEXT,
    printer_port INTEGER DEFAULT 9100,
    is_active BOOLEAN DEFAULT 1,
    print_header TEXT,
    display_order INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Print station categories - maps categories to stations
  db.run(`CREATE TABLE IF NOT EXISTS print_station_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    FOREIGN KEY (station_id) REFERENCES print_stations(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES menu_categories(id) ON DELETE CASCADE,
    UNIQUE(station_id, category_id)
  )`);

  // Print jobs - audit log
  db.run(`CREATE TABLE IF NOT EXISTS print_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    station_id INTEGER NOT NULL,
    course_id INTEGER,
    status TEXT DEFAULT 'pending',
    docket_content TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    printed_at DATETIME,
    retry_count INTEGER DEFAULT 0,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (station_id) REFERENCES print_stations(id),
    FOREIGN KEY (course_id) REFERENCES courses(id)
  )`);

  // ==================== TABLE MANAGEMENT TABLES ====================

  // Restaurant areas (dining zones)
  db.run(`CREATE TABLE IF NOT EXISTS restaurant_areas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Restaurant tables
  db.run(`CREATE TABLE IF NOT EXISTS restaurant_tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    area_id INTEGER,
    table_number TEXT NOT NULL,
    capacity INTEGER DEFAULT 4,
    shape TEXT DEFAULT 'square',
    pos_x REAL DEFAULT 0,
    pos_y REAL DEFAULT 0,
    width REAL DEFAULT 80,
    height REAL DEFAULT 80,
    status TEXT DEFAULT 'available',
    current_order_id INTEGER,
    current_covers INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (area_id) REFERENCES restaurant_areas(id) ON DELETE SET NULL,
    FOREIGN KEY (current_order_id) REFERENCES orders(id) ON DELETE SET NULL
  )`);

  // Reservations
  db.run(`CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_id INTEGER,
    customer_id INTEGER,
    customer_name TEXT NOT NULL,
    customer_phone TEXT,
    party_size INTEGER DEFAULT 2,
    reservation_date TEXT NOT NULL,
    reservation_time TEXT NOT NULL,
    duration_minutes INTEGER DEFAULT 90,
    status TEXT DEFAULT 'confirmed',
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (table_id) REFERENCES restaurant_tables(id) ON DELETE SET NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
  )`);

  // Table sessions - tracks table occupation history
  db.run(`CREATE TABLE IF NOT EXISTS table_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_id INTEGER NOT NULL,
    order_id INTEGER,
    covers INTEGER DEFAULT 0,
    opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    closed_at DATETIME,
    FOREIGN KEY (table_id) REFERENCES restaurant_tables(id),
    FOREIGN KEY (order_id) REFERENCES orders(id)
  )`);

  // Add new columns to orders table for table management
  db.run(`ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'takeaway'`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN table_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN covers INTEGER`, (err) => {});

  // ==================== MENU ITEMS COLUMN MIGRATIONS ====================

  // Add new columns to menu_items
  db.run(`ALTER TABLE menu_items ADD COLUMN category_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN preparation_time INTEGER`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN calories INTEGER`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN tax_rate REAL DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN display_order INTEGER DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN is_featured BOOLEAN DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN is_seasonal BOOLEAN DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN course_type TEXT`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN default_course_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN spice_level INTEGER DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN serving_size TEXT`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN print_station_id INTEGER`, (err) => {});

  // Add new columns to modifiers
  db.run(`ALTER TABLE modifiers ADD COLUMN group_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE modifiers ADD COLUMN display_order INTEGER DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE modifiers ADD COLUMN is_available BOOLEAN DEFAULT 1`, (err) => {});
  db.run(`ALTER TABLE modifiers ADD COLUMN max_quantity INTEGER DEFAULT 1`, (err) => {});

  // Add course fields to order_items
  db.run(`ALTER TABLE order_items ADD COLUMN course_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN order_course_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN special_instructions TEXT`, (err) => {});

  // ==================== DINE-IN WORKFLOW MIGRATIONS ====================
  // Void tracking on order_items
  db.run(`ALTER TABLE order_items ADD COLUMN voided_at DATETIME`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN voided_by INTEGER`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN void_reason TEXT`, (err) => {});

  // Cancel tracking on orders
  db.run(`ALTER TABLE orders ADD COLUMN cancelled_at DATETIME`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN cancelled_by INTEGER`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN cancel_reason TEXT`, (err) => {});

  // Seated timestamp on table_sessions
  db.run(`ALTER TABLE table_sessions ADD COLUMN seated_at DATETIME`, (err) => {});

  // Course call type on order_courses
  db.run(`ALTER TABLE order_courses ADD COLUMN call_type TEXT`, (err) => {});

  // ==================== CUSTOMER AUTHENTICATION MIGRATIONS ====================
  // Add customer_id to orders table if it doesn't exist
  db.run(`ALTER TABLE orders ADD COLUMN customer_id INTEGER`, (err) => {});
  // Add zone_id to deliveries table if it doesn't exist
  db.run(`ALTER TABLE deliveries ADD COLUMN zone_id INTEGER`, (err) => {});
  // Add scheduled_time to orders table if it doesn't exist
  db.run(`ALTER TABLE orders ADD COLUMN scheduled_time DATETIME`, (err) => {});
  // Add password_hash to customers table
  db.run(`ALTER TABLE customers ADD COLUMN password_hash TEXT`, (err) => {});
  
  // Customer saved addresses table
  db.run(`CREATE TABLE IF NOT EXISTS customer_saved_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    label TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT,
    postcode TEXT,
    is_default BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
  )`, (err) => {});
  
  // Customer favorites table
  db.run(`CREATE TABLE IF NOT EXISTS customer_favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    menu_item_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    UNIQUE(customer_id, menu_item_id)
  )`, (err) => {});

  // Delivery zones table
  db.run(`CREATE TABLE IF NOT EXISTS delivery_zones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    postcodes TEXT NOT NULL,
    base_fee REAL DEFAULT 0,
    per_km_fee REAL DEFAULT 0,
    min_order_amount REAL DEFAULT 0,
    is_active BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`, (err) => {});

  // ==================== TAX & FINANCIAL COLUMNS ====================
  // Add financial breakdown columns to orders table
  db.run(`ALTER TABLE orders ADD COLUMN subtotal REAL`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN tax_amount REAL`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN discount_amount REAL`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN service_charge REAL`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN tip_amount REAL`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN tax_inclusive BOOLEAN DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN discount_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN discount_reason TEXT`, (err) => {});
  // Staff tracking
  db.run(`ALTER TABLE orders ADD COLUMN waiter_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN server_name TEXT`, (err) => {});
  // User enhancements
  db.run(`ALTER TABLE users ADD COLUMN employee_id TEXT`, (err) => {});
  db.run(`ALTER TABLE users ADD COLUMN hire_date DATETIME`, (err) => {});
  db.run(`ALTER TABLE users ADD COLUMN position TEXT`, (err) => {});
  // 86d items
  db.run(`ALTER TABLE menu_items ADD COLUMN is_86d BOOLEAN DEFAULT 0`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN "86d_at" DATETIME`, (err) => {});
  db.run(`ALTER TABLE menu_items ADD COLUMN "86d_by" INTEGER`, (err) => {});
  // Add financial columns to order_items table
  db.run(`ALTER TABLE order_items ADD COLUMN tax_rate REAL`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN tax_amount REAL`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN discount_amount REAL`, (err) => {});
  db.run(`ALTER TABLE order_items ADD COLUMN discount_reason TEXT`, (err) => {});

  // ==================== DISCOUNTS TABLE ====================
  db.run(`CREATE TABLE IF NOT EXISTS discounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT UNIQUE,
    type TEXT NOT NULL,
    value REAL NOT NULL,
    applies_to TEXT DEFAULT 'order',
    min_order_amount REAL DEFAULT 0,
    max_discount_amount REAL,
    is_active BOOLEAN DEFAULT 1,
    start_date DATETIME,
    end_date DATETIME,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id)
  )`);

  // ==================== REFUNDS TABLES ====================
  db.run(`CREATE TABLE IF NOT EXISTS refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    refund_type TEXT NOT NULL,
    amount REAL NOT NULL,
    reason TEXT NOT NULL,
    payment_method TEXT,
    processed_by INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (processed_by) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS refund_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    refund_id INTEGER NOT NULL,
    order_item_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    amount REAL NOT NULL,
    FOREIGN KEY (refund_id) REFERENCES refunds(id),
    FOREIGN KEY (order_item_id) REFERENCES order_items(id)
  )`);

  // ==================== SHIFTS TABLES ====================
  db.run(`CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    closed_at DATETIME,
    opening_float REAL NOT NULL DEFAULT 0,
    closing_cash REAL,
    expected_cash REAL,
    cash_difference REAL,
    status TEXT DEFAULT 'open',
    notes TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS cash_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shift_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    reason TEXT,
    user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (shift_id) REFERENCES shifts(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);

  // ==================== ORDER SPLITS TABLES ====================
  db.run(`CREATE TABLE IF NOT EXISTS order_splits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    split_number INTEGER NOT NULL,
    seat_number INTEGER,
    subtotal REAL NOT NULL,
    tax_amount REAL,
    discount_amount REAL,
    service_charge REAL,
    tip_amount REAL,
    total_amount REAL NOT NULL,
    status TEXT DEFAULT 'pending',
    FOREIGN KEY (order_id) REFERENCES orders(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS order_split_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    split_id INTEGER NOT NULL,
    order_item_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    FOREIGN KEY (split_id) REFERENCES order_splits(id),
    FOREIGN KEY (order_item_id) REFERENCES order_items(id)
  )`);

  // ==================== TABLE TRANSFERS TABLE ====================
  db.run(`ALTER TABLE orders ADD COLUMN transferred_from_table_id INTEGER`, (err) => {});
  db.run(`ALTER TABLE orders ADD COLUMN merged_with_order_id INTEGER`, (err) => {});

  db.run(`CREATE TABLE IF NOT EXISTS table_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    from_table_id INTEGER,
    to_table_id INTEGER NOT NULL,
    transferred_by INTEGER NOT NULL,
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (from_table_id) REFERENCES restaurant_tables(id),
    FOREIGN KEY (to_table_id) REFERENCES restaurant_tables(id),
    FOREIGN KEY (transferred_by) REFERENCES users(id)
  )`);

  // ==================== DELIVERY TABLES ====================
  db.run(`CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL UNIQUE,
    delivery_address TEXT NOT NULL,
    delivery_fee REAL DEFAULT 0,
    estimated_time INTEGER,
    driver_id INTEGER,
    driver_name TEXT,
    status TEXT DEFAULT 'pending',
    assigned_at DATETIME,
    picked_up_at DATETIME,
    delivered_at DATETIME,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (driver_id) REFERENCES users(id)
  )`);

  // Add created_at column if it doesn't exist (migration)
  db.run(`ALTER TABLE deliveries ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP`, () => {});

  // ==================== GIFT CARDS TABLES ====================
  db.run(`CREATE TABLE IF NOT EXISTS gift_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    card_number TEXT UNIQUE NOT NULL,
    initial_amount REAL NOT NULL,
    balance REAL NOT NULL,
    issued_to TEXT,
    issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME,
    is_active BOOLEAN DEFAULT 1
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS gift_card_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gift_card_id INTEGER NOT NULL,
    transaction_type TEXT NOT NULL,
    amount REAL NOT NULL,
    order_id INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (gift_card_id) REFERENCES gift_cards(id),
    FOREIGN KEY (order_id) REFERENCES orders(id)
  )`);

  // ==================== WAITLIST TABLE ====================
  db.run(`CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT,
    party_size INTEGER NOT NULL,
    estimated_wait INTEGER,
    status TEXT DEFAULT 'waiting',
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    seated_at DATETIME,
    notes TEXT
  )`);

  // ==================== HELD ORDERS TABLE ====================
  db.run(`CREATE TABLE IF NOT EXISTS held_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    items TEXT NOT NULL,
    customer_info TEXT,
    order_type TEXT,
    table_id INTEGER,
    covers INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (table_id) REFERENCES restaurant_tables(id)
  )`);

  // ==================== ACCESS CONTROL TABLES ====================

  // Permissions table
  db.run(`CREATE TABLE IF NOT EXISTS permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    module TEXT NOT NULL,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Roles table
  db.run(`CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    is_system BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Role-permission mapping
  db.run(`CREATE TABLE IF NOT EXISTS role_permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_id INTEGER NOT NULL,
    permission_id INTEGER NOT NULL,
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE,
    UNIQUE(role_id, permission_id)
  )`);

  // User-level permission overrides
  db.run(`CREATE TABLE IF NOT EXISTS user_permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    permission_id INTEGER NOT NULL,
    grant_type TEXT NOT NULL DEFAULT 'grant',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE,
    UNIQUE(user_id, permission_id)
  )`);

  // Restaurant settings table
  db.run(`CREATE TABLE IF NOT EXISTS restaurant_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL UNIQUE,
    value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // ==================== SAAS MULTI-TENANCY TABLES ====================
  
  // Tenants table - Core tenant information
  db.run(`CREATE TABLE IF NOT EXISTS tenants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    plan TEXT DEFAULT 'basic',
    subscription_status TEXT DEFAULT 'trial',
    trial_ends_at DATETIME,
    subscription_ends_at DATETIME,
    custom_domain TEXT,
    branding_json TEXT,
    settings_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Subscriptions table - Subscription history and billing
  db.run(`CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    plan TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    current_period_start DATETIME,
    current_period_end DATETIME,
    stripe_subscription_id TEXT,
    stripe_customer_id TEXT,
    amount REAL,
    currency TEXT DEFAULT 'USD',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  )`);

  // Tenant users table - Link users to tenants
  db.run(`CREATE TABLE IF NOT EXISTS tenant_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role TEXT,
    is_owner BOOLEAN DEFAULT 0,
    invited_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE(tenant_id, user_id)
  )`);

  // Tenant usage table - Track usage for billing/limits
  db.run(`CREATE TABLE IF NOT EXISTS tenant_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    metric TEXT NOT NULL,
    period TEXT NOT NULL,
    value INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    UNIQUE(tenant_id, metric, period)
  )`);

  // Tenant databases table - Track separate databases for sensitive data
  db.run(`CREATE TABLE IF NOT EXISTS tenant_databases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL UNIQUE,
    database_path TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  )`);

  // ==================== TERMINAL MANAGEMENT TABLES ====================
  
  // Terminals table - Track POS terminals per tenant
  db.run(`CREATE TABLE IF NOT EXISTS terminals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    terminal_code TEXT UNIQUE NOT NULL,
    terminal_name TEXT NOT NULL,
    device_id TEXT UNIQUE,
    device_type TEXT DEFAULT 'browser',
    location TEXT,
    is_active BOOLEAN DEFAULT 1,
    last_seen_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  )`);

  // Terminal sessions - tracks active terminal sessions
  db.run(`CREATE TABLE IF NOT EXISTS terminal_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    terminal_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    shift_id INTEGER,
    logged_in_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    logged_out_at DATETIME,
    ip_address TEXT,
    user_agent TEXT,
    FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);

  // Order locks - prevents concurrent modifications
  db.run(`CREATE TABLE IF NOT EXISTS order_locks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    terminal_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    locked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(order_id)
  )`);

  // Terminal activity log
  db.run(`CREATE TABLE IF NOT EXISTS terminal_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    terminal_id INTEGER NOT NULL,
    user_id INTEGER,
    action TEXT NOT NULL,
    resource_type TEXT,
    resource_id INTEGER,
    details_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  )`);

  // ==================== SUPER ADMIN TABLES ====================
  
  // Support tickets table
  db.run(`CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    user_id INTEGER,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT,
    priority TEXT DEFAULT 'medium',
    status TEXT DEFAULT 'open',
    assigned_to INTEGER,
    resolution_notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
  )`);

  // System health metrics table
  db.run(`CREATE TABLE IF NOT EXISTS system_health_metrics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER,
    metric_type TEXT NOT NULL,
    metric_value REAL NOT NULL,
    threshold_warning REAL,
    threshold_critical REAL,
    status TEXT,
    recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  )`);

  // Tenant feature overrides table
  db.run(`CREATE TABLE IF NOT EXISTS tenant_feature_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    feature_key TEXT NOT NULL,
    enabled BOOLEAN DEFAULT 1,
    reason TEXT,
    expires_at DATETIME,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE(tenant_id, feature_key)
  )`);

  // System alerts table
  db.run(`CREATE TABLE IF NOT EXISTS system_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER,
    alert_type TEXT NOT NULL,
    severity TEXT DEFAULT 'warning',
    title TEXT NOT NULL,
    message TEXT,
    resolved BOOLEAN DEFAULT 0,
    resolved_at DATETIME,
    resolved_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
  )`);

  // Super admin audit logs table
  db.run(`CREATE TABLE IF NOT EXISTS super_admin_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_user_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT,
    resource_id INTEGER,
    details_json TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_user_id) REFERENCES super_admins(id) ON DELETE CASCADE
  )`);

  // Super admins table (separate from regular users)
  db.run(`CREATE TABLE IF NOT EXISTS super_admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT,
    is_active BOOLEAN DEFAULT 1,
    last_login_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Add role_id column to users (migration)
  db.run(`ALTER TABLE users ADD COLUMN role_id INTEGER`, (err) => {});

  // ==================== RECIPE MANAGEMENT TABLES ====================

  db.run(`CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT,
    yield_quantity REAL NOT NULL DEFAULT 1,
    yield_unit TEXT NOT NULL DEFAULT 'portion',
    prep_time_mins INTEGER,
    cost_per_yield REAL,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipe_id INTEGER NOT NULL,
    stock_id INTEGER,
    sub_recipe_id INTEGER,
    quantity REAL NOT NULL,
    unit TEXT,
    notes TEXT,
    sort_order INTEGER DEFAULT 0,
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
    FOREIGN KEY (stock_id) REFERENCES stock(id),
    FOREIGN KEY (sub_recipe_id) REFERENCES recipes(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS menu_item_recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    recipe_id INTEGER NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    UNIQUE(menu_item_id, recipe_id),
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (recipe_id) REFERENCES recipes(id)
  )`);

  // ==================== PREP LISTS TABLES ====================

  db.run(`CREATE TABLE IF NOT EXISTS prep_lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    prep_date TEXT NOT NULL,
    sales_date TEXT,
    status TEXT DEFAULT 'draft',
    created_by INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (created_by) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS prep_list_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prep_list_id INTEGER NOT NULL,
    recipe_id INTEGER,
    stock_id INTEGER,
    item_name TEXT NOT NULL,
    quantity_required REAL NOT NULL,
    quantity_prepped REAL DEFAULT 0,
    unit TEXT,
    assigned_to INTEGER,
    status TEXT DEFAULT 'pending',
    notes TEXT,
    sort_order INTEGER DEFAULT 0,
    FOREIGN KEY (prep_list_id) REFERENCES prep_lists(id) ON DELETE CASCADE,
    FOREIGN KEY (recipe_id) REFERENCES recipes(id),
    FOREIGN KEY (stock_id) REFERENCES stock(id),
    FOREIGN KEY (assigned_to) REFERENCES users(id)
  )`);

  // ==================== CHECKLIST TABLES ====================

  db.run(`CREATE TABLE IF NOT EXISTS checklist_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'custom',
    role_assignments TEXT,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS checklist_template_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id INTEGER NOT NULL,
    label TEXT NOT NULL,
    description TEXT,
    category TEXT,
    is_critical INTEGER DEFAULT 0,
    sort_order INTEGER DEFAULT 0,
    FOREIGN KEY (template_id) REFERENCES checklist_templates(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS checklist_instances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    template_id INTEGER NOT NULL,
    instance_date TEXT NOT NULL,
    type TEXT NOT NULL,
    assigned_to INTEGER,
    status TEXT DEFAULT 'pending',
    completed_at DATETIME,
    approved_by INTEGER,
    approved_at DATETIME,
    critical_acknowledged INTEGER DEFAULT 0,
    notes TEXT,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (template_id) REFERENCES checklist_templates(id),
    FOREIGN KEY (assigned_to) REFERENCES users(id),
    FOREIGN KEY (approved_by) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS checklist_instance_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id INTEGER NOT NULL,
    template_item_id INTEGER,
    label TEXT NOT NULL,
    category TEXT,
    is_critical INTEGER DEFAULT 0,
    completed INTEGER DEFAULT 0,
    completed_by INTEGER,
    completed_at DATETIME,
    notes TEXT,
    sort_order INTEGER DEFAULT 0,
    FOREIGN KEY (instance_id) REFERENCES checklist_instances(id) ON DELETE CASCADE,
    FOREIGN KEY (completed_by) REFERENCES users(id)
  )`);

  // ==================== PURCHASE ORDERS TABLES ====================

  db.run(`CREATE TABLE IF NOT EXISTS purchase_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    supplier_id INTEGER NOT NULL,
    po_number TEXT,
    status TEXT DEFAULT 'draft',
    auto_generated INTEGER DEFAULT 0,
    created_by INTEGER,
    total_amount REAL DEFAULT 0,
    notes TEXT,
    expected_delivery TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
    FOREIGN KEY (created_by) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS purchase_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    po_id INTEGER NOT NULL,
    stock_id INTEGER NOT NULL,
    quantity_ordered REAL NOT NULL,
    unit_price REAL DEFAULT 0,
    quantity_received REAL DEFAULT 0,
    notes TEXT,
    FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
    FOREIGN KEY (stock_id) REFERENCES stock(id)
  )`);

  // ==================== SEED DEFAULT DATA ====================

  // ----- ADMIN / USERS -----
  const bcrypt = require('bcryptjs');
  const adminHash = bcrypt.hashSync('admin123', 10);
  const managerHash = bcrypt.hashSync('manager123', 10);
  const cashierHash = bcrypt.hashSync('cashier123', 10);
  const kitchenHash = bcrypt.hashSync('kitchen123', 10);
  db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('admin', 'admin@restaurant.com', ?, 'admin')`, [adminHash]);
  db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('manager', 'manager@restaurant.com', ?, 'manager')`, [managerHash]);
  db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('cashier', 'cashier@restaurant.com', ?, 'cashier')`, [cashierHash]);
  db.run(`INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES ('kitchen', 'kitchen@restaurant.com', ?, 'kitchen')`, [kitchenHash]);

  // ----- SUPER ADMIN (panel at /super-admin/login; not the same as tenant user "admin") -----
  const superAdminHash = bcrypt.hashSync('superadmin123', 10);
  db.run(
    `INSERT OR IGNORE INTO super_admins (username, email, password_hash, full_name, is_active) VALUES ('superadmin', 'superadmin@tkawa.com', ?, 'Super Administrator', 1)`,
    [superAdminHash]
  );

  // ----- PERMISSIONS & ROLES -----
  const allPermissions = [
    { key: 'pos.access', name: 'POS Access', module: 'operations', desc: 'Access the POS interface' },
    { key: 'tables.access', name: 'Table Management', module: 'operations', desc: 'Access table management' },
    { key: 'orders.access', name: 'Order Management', module: 'operations', desc: 'View and manage orders' },
    { key: 'kitchen.access', name: 'Kitchen Display', module: 'operations', desc: 'Access kitchen display' },
    { key: 'dashboard.access', name: 'Dashboard', module: 'operations', desc: 'Access the dashboard' },
    { key: 'menu.view', name: 'View Menu', module: 'management', desc: 'View menu items' },
    { key: 'menu.edit', name: 'Edit Menu', module: 'management', desc: 'Create, edit, delete menu items' },
    { key: 'stock.view', name: 'View Stock', module: 'management', desc: 'View stock levels' },
    { key: 'stock.edit', name: 'Edit Stock', module: 'management', desc: 'Adjust stock levels' },
    { key: 'suppliers.access', name: 'Supplier Management', module: 'management', desc: 'Manage suppliers' },
    { key: 'customers.access', name: 'Customer Management', module: 'management', desc: 'Manage customers' },
    { key: 'loyalty.access', name: 'Loyalty Program', module: 'management', desc: 'Manage loyalty program' },
    { key: 'reports.access', name: 'Reports', module: 'reports', desc: 'Access reports' },
    { key: 'invoices.access', name: 'Invoice Management', module: 'reports', desc: 'Upload and manage invoices' },
    { key: 'users.manage', name: 'User Management', module: 'admin', desc: 'Manage user accounts' },
    { key: 'roles.manage', name: 'Role Management', module: 'admin', desc: 'Manage roles and permissions' },
    { key: 'settings.access', name: 'Settings', module: 'admin', desc: 'Access system settings' },
    { key: 'printers.manage', name: 'Printer Setup', module: 'admin', desc: 'Manage print stations' },
    { key: 'backup.manage', name: 'Backup & Restore', module: 'admin', desc: 'Backup and restore data' },
    { key: 'pos.void_order', name: 'Void Orders', module: 'pos', desc: 'Void/cancel orders' },
    { key: 'pos.apply_discount', name: 'Apply Discounts', module: 'pos', desc: 'Apply discounts to orders' },
    { key: 'pos.refund', name: 'Process Refunds', module: 'pos', desc: 'Process order refunds' },
    { key: 'pos.open_price', name: 'Open Pricing', module: 'pos', desc: 'Add custom items with manual pricing' },
    { key: 'shifts.manage', name: 'Manage Shifts', module: 'shifts', desc: 'Open and close shifts, view reports' },
    { key: 'tables.transfer', name: 'Transfer Tables', module: 'tables', desc: 'Transfer orders between tables' },
    { key: 'menu.86_item', name: '86 Items', module: 'menu', desc: 'Mark items as out of stock (86\'d)' }
  ];

  db.get(`SELECT COUNT(*) as cnt FROM permissions`, (err, row) => {
    if (!err && row && row.cnt === 0) {
      const pStmt = db.prepare(`INSERT INTO permissions (key, name, module, description) VALUES (?, ?, ?, ?)`);
      allPermissions.forEach(p => pStmt.run([p.key, p.name, p.module, p.desc]));
      pStmt.finalize();
    }
  });

  // Seed roles
  const systemRoles = [
    { name: 'admin', desc: 'Full system access', is_system: 1 },
    { name: 'manager', desc: 'Operations and management access', is_system: 1 },
    { name: 'cashier', desc: 'POS and basic operations access', is_system: 1 },
    { name: 'kitchen', desc: 'Kitchen display and order access', is_system: 1 }
  ];
  db.get(`SELECT COUNT(*) as cnt FROM roles`, (err, row) => {
    if (!err && row && row.cnt === 0) {
      const rStmt = db.prepare(`INSERT INTO roles (name, description, is_system) VALUES (?, ?, ?)`);
      systemRoles.forEach(r => rStmt.run([r.name, r.desc, r.is_system]));
      rStmt.finalize();

      // After roles + permissions are seeded, create role_permissions mapping
      setTimeout(() => {
        // Permission keys per role
        const rolePerms = {
          admin: allPermissions.map(p => p.key), // admin gets everything
          manager: [
            'pos.access', 'tables.access', 'orders.access', 'kitchen.access', 'dashboard.access',
            'menu.view', 'menu.edit', 'stock.view', 'stock.edit', 'suppliers.access',
            'customers.access', 'loyalty.access', 'reports.access', 'invoices.access',
            'pos.void_order', 'pos.apply_discount', 'pos.refund', 'pos.open_price', 'shifts.manage', 'tables.transfer', 'menu.86_item'
          ],
          cashier: [
            'pos.access', 'tables.access', 'orders.access',
            'menu.view', 'stock.view', 'customers.access', 'loyalty.access'
          ],
          kitchen: [
            'orders.access', 'kitchen.access', 'menu.view'
          ]
        };

        Object.entries(rolePerms).forEach(([roleName, permKeys]) => {
          db.get(`SELECT id FROM roles WHERE name = ?`, [roleName], (err, role) => {
            if (!err && role) {
              permKeys.forEach(permKey => {
                db.get(`SELECT id FROM permissions WHERE key = ?`, [permKey], (err, perm) => {
                  if (!err && perm) {
                    db.run(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [role.id, perm.id]);
                  }
                });
              });
            }
          });
        });

        // Link users to role_ids
        db.all(`SELECT id, role FROM users`, (err, users) => {
          if (!err && users) {
            users.forEach(u => {
              db.get(`SELECT id FROM roles WHERE name = ?`, [u.role], (err, role) => {
                if (!err && role) {
                  db.run(`UPDATE users SET role_id = ? WHERE id = ? AND role_id IS NULL`, [role.id, u.id]);
                }
              });
            });
          }
        });
      }, 300);
    }
  });

  // Seed default restaurant settings
  const defaultSettings = [
    { key: 'restaurant_name', value: 'TKawa Restaurant' },
    { key: 'restaurant_address', value: '' },
    { key: 'restaurant_phone', value: '' },
    { key: 'currency', value: 'NZD' },
    { key: 'currency_symbol', value: '$' },
    { key: 'tax_rate', value: '15' },
    { key: 'tax_inclusive', value: 'false' },
    { key: 'service_charge_enabled', value: 'false' },
    { key: 'service_charge_rate', value: '10' },
    { key: 'service_charge_applies_to', value: 'dine_in' },
    { key: 'timezone', value: 'Pacific/Auckland' },
    { key: 'receipt_header', value: 'Thank you for dining with us!' },
    { key: 'receipt_footer', value: 'See you again soon!' },
    { key: 'session_timeout_minutes', value: '480' },
    { key: 'min_password_length', value: '6' },
    { key: 'force_password_change', value: 'false' }
  ];
  const settStmt = db.prepare(`INSERT OR IGNORE INTO restaurant_settings (key, value) VALUES (?, ?)`);
  defaultSettings.forEach(s => settStmt.run([s.key, s.value]));
  settStmt.finalize();

  // ----- DIETARY TAGS / ALLERGENS -----
  const dietaryTags = [
    { name: 'Vegetarian', type: 'dietary', icon: '🥬', color: '#22c55e' },
    { name: 'Vegan', type: 'dietary', icon: '🌱', color: '#16a34a' },
    { name: 'Gluten-Free', type: 'dietary', icon: '🌾', color: '#eab308' },
    { name: 'Dairy-Free', type: 'dietary', icon: '🥛', color: '#3b82f6' },
    { name: 'Nut-Free', type: 'dietary', icon: '🥜', color: '#f97316' },
    { name: 'Halal', type: 'dietary', icon: '☪️', color: '#059669' },
    { name: 'Kosher', type: 'dietary', icon: '✡️', color: '#7c3aed' },
    { name: 'Spicy', type: 'dietary', icon: '🌶️', color: '#ef4444' },
    { name: 'Contains Nuts', type: 'allergen', icon: '⚠️', color: '#f59e0b' },
    { name: 'Contains Dairy', type: 'allergen', icon: '⚠️', color: '#f59e0b' },
    { name: 'Contains Gluten', type: 'allergen', icon: '⚠️', color: '#f59e0b' },
    { name: 'Shellfish', type: 'allergen', icon: '🦐', color: '#dc2626' },
    { name: 'Eggs', type: 'allergen', icon: '🥚', color: '#fbbf24' },
    { name: 'Soy', type: 'allergen', icon: '🫘', color: '#a3e635' },
    { name: 'Sesame', type: 'allergen', icon: '⚠️', color: '#d97706' },
    { name: 'Fish', type: 'allergen', icon: '🐟', color: '#0ea5e9' }
  ];
  const tagStmt = db.prepare(`INSERT OR IGNORE INTO dietary_tags (name, type, icon, color) VALUES (?, ?, ?, ?)`);
  dietaryTags.forEach(t => tagStmt.run([t.name, t.type, t.icon, t.color]));
  tagStmt.finalize();


});
} // end SKIP_INLINE_SCHEMA

// Helper function to generate order number
function generateOrderNumber() {
  return `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

// Helper function to calculate order totals with tax, discount, service charge, tip
// Returns: { subtotal, tax_amount, discount_amount, service_charge, tip_amount, total_amount, items }
function calculateOrderTotals(items, discountAmount, discountType, serviceCharge, tipAmount, taxInclusive, defaultTaxRate, callback) {
  if (!items || items.length === 0) {
    return callback(null, { subtotal: 0, tax_amount: 0, discount_amount: 0, service_charge: 0, tip_amount: 0, total_amount: 0, items: [] });
  }

  // Calculate subtotal for each item (price * quantity + modifiers)
  const itemPromises = items.map(item => {
    return new Promise((resolve, reject) => {
      db.get(`SELECT price, tax_rate FROM menu_items WHERE id = ?`, [item.menu_item_id], (err, menuItem) => {
        if (err) return reject(err);
        if (!menuItem) return resolve({ item, itemSubtotal: 0, itemTaxRate: defaultTaxRate || 0 });

        let itemSubtotal = parseFloat(menuItem.price) * (item.quantity || 1);
        const itemTaxRate = parseFloat(menuItem.tax_rate) || defaultTaxRate || 0;

        // Add modifier prices if any
        if (item.modifiers && item.modifiers.length > 0) {
          const placeholders = item.modifiers.map(() => '?').join(',');
          db.all(`SELECT SUM(price_adjustment) as total FROM modifiers WHERE id IN (${placeholders})`, item.modifiers, (err, result) => {
            if (err) return reject(err);
            if (result && result[0] && result[0].total) {
              itemSubtotal += parseFloat(result[0].total) * (item.quantity || 1);
            }
            resolve({ item, itemSubtotal, itemTaxRate, menuItem });
          });
        } else {
          resolve({ item, itemSubtotal, itemTaxRate, menuItem });
        }
      });
    });
  });

  Promise.all(itemPromises).then(itemData => {
    // Calculate subtotal
    let subtotal = itemData.reduce((sum, d) => sum + d.itemSubtotal, 0);

    // Apply discount
    let calculatedDiscount = 0;
    if (discountAmount && discountAmount > 0) {
      if (discountType === 'percentage') {
        calculatedDiscount = subtotal * (parseFloat(discountAmount) / 100);
      } else {
        calculatedDiscount = Math.min(parseFloat(discountAmount), subtotal);
      }
    }

    const afterDiscount = subtotal - calculatedDiscount;

    // Calculate tax
    let totalTax = 0;
    const itemsWithTax = itemData.map(d => {
      const itemDiscount = subtotal > 0 ? (calculatedDiscount * (d.itemSubtotal / subtotal)) : 0;
      const itemSubtotalAfterDiscount = d.itemSubtotal - itemDiscount;
      let itemTax = 0;
      
      if (taxInclusive) {
        // Tax is included in price, extract it
        itemTax = itemSubtotalAfterDiscount * (d.itemTaxRate / (100 + d.itemTaxRate));
      } else {
        // Tax is added on top
        itemTax = itemSubtotalAfterDiscount * (d.itemTaxRate / 100);
      }
      
      totalTax += itemTax;
      return {
        ...d.item,
        itemSubtotal: d.itemSubtotal,
        itemTaxRate: d.itemTaxRate,
        itemTaxAmount: itemTax,
        itemDiscountAmount: itemDiscount
      };
    });

    // Add service charge (percentage of after-discount amount)
    const serviceChargeAmount = serviceCharge ? (afterDiscount * (parseFloat(serviceCharge) / 100)) : 0;

    // Add tip
    const tipAmountValue = tipAmount ? parseFloat(tipAmount) : 0;

    // Calculate grand total
    let totalAmount;
    if (taxInclusive) {
      totalAmount = afterDiscount + serviceChargeAmount + tipAmountValue;
    } else {
      totalAmount = afterDiscount + totalTax + serviceChargeAmount + tipAmountValue;
    }

    callback(null, {
      subtotal: subtotal,
      tax_amount: totalTax,
      discount_amount: calculatedDiscount,
      service_charge: serviceChargeAmount,
      tip_amount: tipAmountValue,
      total_amount: totalAmount,
      items: itemsWithTax
    });
  }).catch(err => {
    callback(err, null);
  });
}

// ==================== MENU ITEMS API (Extracted to routes/menu.js) ====================
const __SKIP_MENU_1 = true; if (!__SKIP_MENU_1) {

// Get all menu items (public for POS, but can be protected)
app.get('/api/menu-items', (req, res) => {
  const { category_id, course_type, featured, available_only } = req.query;
  let query = `SELECT mi.*, mc.name as category_name, mc.color as category_color, c.name as default_course_name, ps.name as station_name
    FROM menu_items mi
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    LEFT JOIN courses c ON mi.default_course_id = c.id
    LEFT JOIN print_stations ps ON mi.print_station_id = ps.id
    WHERE mi.tenant_id = ?`;
  const params = [req.tenantId];

  if (category_id) { query += ` AND mi.category_id = ?`; params.push(category_id); }
  if (course_type) { query += ` AND mi.course_type = ?`; params.push(course_type); }
  if (featured === 'true') { query += ` AND mi.is_featured = 1`; }
  if (available_only === 'true') { query += ` AND mi.is_available = 1`; }
  query += ` AND (mi.is_86d IS NULL OR mi.is_86d = 0)`; // Exclude 86'd items
  query += ` ORDER BY mc.display_order, mi.display_order, mi.category, mi.name`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    // Get tags for all items
    const itemIds = (rows || []).map(r => r.id);
    if (itemIds.length === 0) return res.json([]);

    db.all(`SELECT mit.menu_item_id, dt.* FROM menu_item_tags mit 
      INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
      WHERE mit.menu_item_id IN (${itemIds.map(() => '?').join(',')})`, itemIds, (err, tags) => {
      if (err) return res.json(rows); // fallback without tags

      const result = rows.map(item => ({
        ...item,
        tags: (tags || []).filter(t => t.menu_item_id === item.id)
      }));
      res.json(result);
    });
  });
});

// Get available menu items (time/day aware) -- MUST be before :id route
app.get('/api/menu-items/available', (req, res) => {
  const now = new Date();
  const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const currentDay = days[now.getDay()];

  db.all(`SELECT mi.*, mc.name as category_name, mc.available_from, mc.available_until, mc.available_days, mc.color as category_color,
    c.name as default_course_name
    FROM menu_items mi
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    LEFT JOIN courses c ON mi.default_course_id = c.id
    WHERE mi.tenant_id = ? AND mi.is_available = 1 AND (mi.is_86d IS NULL OR mi.is_86d = 0)
    ORDER BY mc.display_order, mi.display_order, mi.name`, [req.tenantId], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });

    // Filter by time/day availability
    const filtered = (items || []).filter(item => {
      if (item.available_from && item.available_until) {
        if (currentTime < item.available_from || currentTime > item.available_until) return false;
      }
      if (item.available_days) {
        const availDays = item.available_days.split(',').map(d => d.trim());
        if (!availDays.includes(currentDay)) return false;
      }
      return true;
    });

    // Get tags for each item
    const itemIds = filtered.map(i => i.id);
    if (itemIds.length === 0) return res.json([]);

    db.all(`SELECT mit.menu_item_id, dt.* FROM menu_item_tags mit 
      INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
      WHERE mit.menu_item_id IN (${itemIds.map(() => '?').join(',')})`, itemIds, (err, tags) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = filtered.map(item => ({
        ...item,
        tags: (tags || []).filter(t => t.menu_item_id === item.id)
      }));
      res.json(result);
    });
  });
});

// Get single menu item with modifiers, ingredients, tags, modifier groups
app.get('/api/menu-items/:id', (req, res) => {
  const id = req.params.id;
  
  db.get(`SELECT mi.*, mc.name as category_name, c.name as default_course_name, ps.name as station_name
    FROM menu_items mi
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    LEFT JOIN courses c ON mi.default_course_id = c.id
    LEFT JOIN print_stations ps ON mi.print_station_id = ps.id
    WHERE mi.id = ? AND mi.tenant_id = ?`, [id, req.tenantId], (err, item) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!item) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    // Get modifiers
    db.all(`SELECT m.* FROM modifiers m 
            INNER JOIN menu_item_modifiers mim ON m.id = mim.modifier_id 
            WHERE mim.menu_item_id = ?`, [id], (err, modifiers) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get ingredients
      db.all(`SELECT s.*, mii.quantity_required FROM stock s
              INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
              WHERE mii.menu_item_id = ?`, [id], (err, ingredients) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Get tags
        db.all(`SELECT dt.* FROM dietary_tags dt 
                INNER JOIN menu_item_tags mit ON dt.id = mit.tag_id
                WHERE mit.menu_item_id = ?`, [id], (err, tags) => {
          if (err) tags = [];

          // Get modifier groups
          db.all(`SELECT mg.* FROM modifier_groups mg
                  INNER JOIN menu_item_modifier_groups mimg ON mg.id = mimg.modifier_group_id
                  WHERE mimg.menu_item_id = ?`, [id], (err, modifierGroups) => {
            if (err) modifierGroups = [];

            res.json({
              ...item,
              modifiers: modifiers || [],
              ingredients: ingredients || [],
              tags: tags || [],
              modifier_groups: modifierGroups || [],
              tag_ids: (tags || []).map(t => t.id),
              modifier_group_ids: (modifierGroups || []).map(g => g.id)
            });
          });
        });
      });
    });
  });
});

// Create menu item
app.post('/api/menu-items', (req, res) => {
  const { name, description, price, category, image_url, is_available, modifiers, ingredients,
    category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
    course_type, default_course_id, spice_level, serving_size, print_station_id, tag_ids, modifier_group_ids } = req.body;

  if (!name || !price) {
    return res.status(400).json({ error: 'Name and price are required' });
  }

  db.run(`INSERT INTO menu_items (name, description, price, category, image_url, is_available,
    category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
    course_type, default_course_id, spice_level, serving_size, print_station_id, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description || null, price, category || null, image_url || null, is_available !== undefined ? is_available : 1,
     category_id || null, preparation_time || null, calories || null, tax_rate || 0, display_order || 0,
     is_featured ? 1 : 0, is_seasonal ? 1 : 0, course_type || null, default_course_id || null,
     spice_level || 0, serving_size || null, print_station_id || null, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const menuItemId = this.lastID;

      // Add modifiers if provided
      if (modifiers && modifiers.length > 0) {
        const stmt = db.prepare(`INSERT INTO menu_item_modifiers (menu_item_id, modifier_id) VALUES (?, ?)`);
        modifiers.forEach(modifierId => {
          stmt.run([menuItemId, modifierId]);
        });
        stmt.finalize();
      }

      // Add ingredients if provided
      if (ingredients && ingredients.length > 0) {
        const stmt = db.prepare(`INSERT INTO menu_item_ingredients (menu_item_id, stock_id, quantity_required) VALUES (?, ?, ?)`);
        ingredients.forEach(({ stock_id, quantity_required }) => {
          stmt.run([menuItemId, stock_id, quantity_required || 1]);
        });
        stmt.finalize();
      }

      // Add tags if provided
      if (tag_ids && tag_ids.length > 0) {
        const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_tags (menu_item_id, tag_id) VALUES (?, ?)`);
        tag_ids.forEach(tagId => stmt.run([menuItemId, tagId]));
        stmt.finalize();
      }

      // Add modifier groups if provided
      if (modifier_group_ids && modifier_group_ids.length > 0) {
        const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_modifier_groups (menu_item_id, modifier_group_id) VALUES (?, ?)`);
        modifier_group_ids.forEach(gid => stmt.run([menuItemId, gid]));
        stmt.finalize();
      }

      // Emit real-time update
      db.get(`SELECT * FROM menu_items WHERE id = ?`, [menuItemId], (err, item) => {
        if (!err && item) {
          emitUpdate('menu-item:created', item);
          emitUpdate('menu-items:updated', null); // Signal to refresh list
        }
      });

      res.status(201).json({ id: menuItemId, message: 'Menu item created successfully' });
    }
  );
});

// Update menu item
app.put('/api/menu-items/:id', (req, res) => {
  const id = req.params.id;
  const { name, description, price, category, image_url, is_available, modifiers, ingredients,
    category_id, preparation_time, calories, tax_rate, display_order, is_featured, is_seasonal,
    course_type, default_course_id, spice_level, serving_size, print_station_id, tag_ids, modifier_group_ids } = req.body;

  db.run(`UPDATE menu_items 
          SET name = ?, description = ?, price = ?, category = ?, image_url = ?, is_available = ?,
          category_id = ?, preparation_time = ?, calories = ?, tax_rate = ?, display_order = ?,
          is_featured = ?, is_seasonal = ?, course_type = ?, default_course_id = ?,
          spice_level = ?, serving_size = ?, print_station_id = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tenant_id = ?`,
    [name, description, price, category, image_url, is_available,
     category_id || null, preparation_time || null, calories || null, tax_rate || 0, display_order || 0,
     is_featured ? 1 : 0, is_seasonal ? 1 : 0, course_type || null, default_course_id || null,
     spice_level || 0, serving_size || null, print_station_id || null, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Menu item not found' });
      }

      // Update modifiers
      if (modifiers !== undefined) {
        db.run(`DELETE FROM menu_item_modifiers WHERE menu_item_id = ?`, [id], () => {
          if (modifiers.length > 0) {
            const stmt = db.prepare(`INSERT INTO menu_item_modifiers (menu_item_id, modifier_id) VALUES (?, ?)`);
            modifiers.forEach(modifierId => {
              stmt.run([id, modifierId]);
            });
            stmt.finalize();
          }
        });
      }

      // Update ingredients
      if (ingredients !== undefined) {
        db.run(`DELETE FROM menu_item_ingredients WHERE menu_item_id = ?`, [id], () => {
          if (ingredients.length > 0) {
            const stmt = db.prepare(`INSERT INTO menu_item_ingredients (menu_item_id, stock_id, quantity_required) VALUES (?, ?, ?)`);
            ingredients.forEach(({ stock_id, quantity_required }) => {
              stmt.run([id, stock_id, quantity_required || 1]);
            });
            stmt.finalize();
          }
        });
      }

      // Update tags
      if (tag_ids !== undefined) {
        db.run(`DELETE FROM menu_item_tags WHERE menu_item_id = ?`, [id], () => {
          if (tag_ids.length > 0) {
            const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_tags (menu_item_id, tag_id) VALUES (?, ?)`);
            tag_ids.forEach(tagId => stmt.run([id, tagId]));
            stmt.finalize();
          }
        });
      }

      // Update modifier groups
      if (modifier_group_ids !== undefined) {
        db.run(`DELETE FROM menu_item_modifier_groups WHERE menu_item_id = ?`, [id], () => {
          if (modifier_group_ids.length > 0) {
            const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_modifier_groups (menu_item_id, modifier_group_id) VALUES (?, ?)`);
            modifier_group_ids.forEach(gid => stmt.run([id, gid]));
            stmt.finalize();
          }
        });
      }

      // Emit real-time update
      db.get(`SELECT * FROM menu_items WHERE id = ?`, [id], (err, item) => {
        if (!err && item) {
          emitUpdate('menu-item:updated', item);
          emitUpdate('menu-items:updated', null); // Signal to refresh list
        }
      });

      res.json({ message: 'Menu item updated successfully' });
    }
  );
});

// Delete menu item
app.delete('/api/menu-items/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM menu_items WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    
    // Emit real-time update
    emitUpdate('menu-item:deleted', { id });
    emitUpdate('menu-items:updated', null); // Signal to refresh list
    
    res.json({ message: 'Menu item deleted successfully' });
  });
});

// ==================== MODIFIERS API ====================

// Get all modifiers
app.get('/api/modifiers', (req, res) => {
  db.all(`SELECT * FROM modifiers WHERE tenant_id = ? ORDER BY type, name`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Create modifier
app.post('/api/modifiers', (req, res) => {
  const { name, type, price_adjustment } = req.body;

  if (!name || !type) {
    return res.status(400).json({ error: 'Name and type are required' });
  }

  db.run(`INSERT INTO modifiers (name, type, price_adjustment, tenant_id) VALUES (?, ?, ?, ?)`,
    [name, type, price_adjustment || 0, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      const modifierId = this.lastID;
      // Emit real-time update
      db.get(`SELECT * FROM modifiers WHERE id = ?`, [modifierId], (err, modifier) => {
        if (!err && modifier) {
          emitUpdate('modifier:created', modifier);
          emitUpdate('modifiers:updated', null);
        }
      });
      res.status(201).json({ id: modifierId, message: 'Modifier created successfully' });
    }
  );
});

// Update modifier
app.put('/api/modifiers/:id', (req, res) => {
  const id = req.params.id;
  const { name, type, price_adjustment } = req.body;

  db.run(`UPDATE modifiers SET name = ?, type = ?, price_adjustment = ? WHERE id = ? AND tenant_id = ?`,
    [name, type, price_adjustment || 0, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Modifier not found' });
      }
      // Emit real-time update
      db.get(`SELECT * FROM modifiers WHERE id = ?`, [id], (err, modifier) => {
        if (!err && modifier) {
          emitUpdate('modifier:updated', modifier);
          emitUpdate('modifiers:updated', null);
        }
      });
      res.json({ message: 'Modifier updated successfully' });
    }
  );
});

// Delete modifier
app.delete('/api/modifiers/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM modifiers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Modifier not found' });
    }
    // Emit real-time update
    emitUpdate('modifier:deleted', { id });
    emitUpdate('modifiers:updated', null);
    res.json({ message: 'Modifier deleted successfully' });
  });
});

} // end __SKIP_MENU_1

// ==================== STOCK API (Extracted to routes/stock.js) ====================
const __SKIP_STOCK = true; if (!__SKIP_STOCK) {

// Get all stock items
app.get('/api/stock', (req, res) => {
  const { category } = req.query;
  let query = `SELECT * FROM stock WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (category) {
    query += ` AND category = ?`;
    params.push(category);
  }

  query += ` ORDER BY name`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get stock categories
app.get('/api/stock/categories', (req, res) => {
  db.all(`SELECT * FROM stock_categories WHERE tenant_id = ? ORDER BY name`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Create stock category
app.post('/api/stock/categories', (req, res) => {
  const { name, description } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO stock_categories (name, description, tenant_id) VALUES (?, ?, ?)`,
    [name, description || null, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ id: this.lastID, message: 'Category created successfully' });
    }
  );
});

// Delete stock category
app.delete('/api/stock/categories/:id', (req, res) => {
  const id = req.params.id;

  // Check if category is used
  db.get(`SELECT COUNT(*) as count FROM stock WHERE category = (SELECT name FROM stock_categories WHERE id = ? AND tenant_id = ?) AND tenant_id = ?`, [id, req.tenantId, req.tenantId], (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (result.count > 0) {
      return res.status(400).json({ error: 'Cannot delete category. It is being used by stock items.' });
    }

    db.run(`DELETE FROM stock_categories WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Category not found' });
      }
      res.json({ message: 'Category deleted successfully' });
    });
  });
});

// Get stock items with low stock alert
app.get('/api/stock/low-stock', (req, res) => {
  db.all(`SELECT * FROM stock WHERE tenant_id = ? AND quantity <= min_threshold ORDER BY quantity ASC`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get stock items expiring soon
app.get('/api/stock/expiring', (req, res) => {
  const days = req.query.days || 7;
  const query = `
    SELECT * FROM stock 
    WHERE tenant_id = ?
    AND track_expiry = 1 
    AND expiry_date IS NOT NULL 
    AND expiry_date <= date('now', '+' || ? || ' days')
    AND expiry_date >= date('now')
    ORDER BY expiry_date ASC
  `;
  db.all(query, [req.tenantId, days], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get expired stock items
app.get('/api/stock/expired', (req, res) => {
  db.all(`
    SELECT * FROM stock 
    WHERE tenant_id = ?
    AND track_expiry = 1 
    AND expiry_date IS NOT NULL 
    AND expiry_date < date('now')
    ORDER BY expiry_date ASC
  `, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Barcode lookup - Stock
app.get('/api/stock/barcode/:barcode', (req, res) => {
  const barcode = req.params.barcode;
  db.get(`SELECT * FROM stock WHERE barcode = ? AND tenant_id = ?`, [barcode, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'No stock item found with this barcode' });
    res.json(row);
  });
});

// Barcode lookup - Menu Items
app.get('/api/menu-items/barcode/:barcode', (req, res) => {
  const barcode = req.params.barcode;
  db.get(`SELECT * FROM menu_items WHERE barcode = ?`, [barcode], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'No menu item found with this barcode' });
    res.json(row);
  });
});

// Get stock batches for a stock item
app.get('/api/stock/:id/batches', (req, res) => {
  const stockId = req.params.id;
  db.all(`
    SELECT * FROM stock_batches 
    WHERE stock_id = ? AND tenant_id = ?
    ORDER BY expiry_date ASC, received_date DESC
  `, [stockId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Create stock batch
app.post('/api/stock/:id/batches', (req, res) => {
  const stockId = req.params.id;
  const { batch_number, quantity, expiry_date, cost_per_unit, received_date } = req.body;

  if (!quantity || quantity <= 0) {
    return res.status(400).json({ error: 'Quantity is required and must be greater than 0' });
  }

  db.run(`INSERT INTO stock_batches (stock_id, batch_number, quantity, expiry_date, cost_per_unit, received_date, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [stockId, batch_number || null, quantity, expiry_date || null, cost_per_unit || null, received_date || new Date().toISOString().split('T')[0], req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ id: this.lastID, message: 'Batch created successfully' });
    }
  );
});

// Get stock transaction history
app.get('/api/stock/transactions', (req, res) => {
  const { stockId, transactionType, startDate, endDate, limit = 100 } = req.query;
  
  let query = `
    SELECT 
      st.*,
      s.name as stock_name,
      s.unit as stock_unit,
      u.username as user_name
    FROM stock_transactions st
    INNER JOIN stock s ON st.stock_id = s.id
    LEFT JOIN users u ON st.user_id = u.id
    WHERE st.tenant_id = ?
  `;
  const params = [req.tenantId];

  if (stockId) {
    query += ` AND st.stock_id = ?`;
    params.push(stockId);
  }

  if (transactionType) {
    query += ` AND st.transaction_type = ?`;
    params.push(transactionType);
  }

  if (startDate) {
    query += ` AND DATE(st.created_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(st.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` ORDER BY st.created_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get transaction history for a specific stock item
app.get('/api/stock/:id/transactions', (req, res) => {
  const stockId = req.params.id;
  const { startDate, endDate, limit = 50 } = req.query;
  
  let query = `
    SELECT 
      st.*,
      u.username as user_name
    FROM stock_transactions st
    LEFT JOIN users u ON st.user_id = u.id
    WHERE st.stock_id = ? AND st.tenant_id = ?
  `;
  const params = [stockId, req.tenantId];

  if (startDate) {
    query += ` AND DATE(st.created_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(st.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` ORDER BY st.created_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get stock valuation
app.get('/api/stock/valuation', (req, res) => {
  db.all(`
    SELECT 
      s.id,
      s.name,
      s.quantity,
      s.cost_per_unit,
      (s.quantity * s.cost_per_unit) as total_value,
      s.unit
    FROM stock s
    WHERE s.tenant_id = ? AND s.quantity > 0
    ORDER BY total_value DESC
  `, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const totalValue = rows.reduce((sum, item) => sum + (item.total_value || 0), 0);
    const itemCount = rows.length;

    res.json({
      items: rows,
      summary: {
        total_value: totalValue,
        item_count: itemCount,
        average_value_per_item: itemCount > 0 ? totalValue / itemCount : 0
      }
    });
  });
});

// Get smart reorder point suggestions
app.get('/api/stock/reorder-suggestions', (req, res) => {
  // Calculate sales velocity for each stock item based on order history
  db.all(`
    SELECT 
      s.id,
      s.name,
      s.quantity,
      s.min_threshold,
      s.cost_per_unit,
      s.unit,
      COALESCE(SUM(oi.quantity), 0) as total_ordered,
      COUNT(DISTINCT o.id) as order_count,
      COUNT(DISTINCT DATE(o.created_at)) as days_with_orders,
      MAX(o.created_at) as last_order_date
    FROM stock s
    LEFT JOIN menu_item_ingredients mii ON s.id = mii.stock_id
    LEFT JOIN order_items oi ON mii.menu_item_id = oi.menu_item_id
    LEFT JOIN orders o ON oi.order_id = o.id AND o.status != 'cancelled'
      AND o.created_at >= datetime('now', '-30 days')
    WHERE s.tenant_id = ?
    GROUP BY s.id, s.name, s.quantity, s.min_threshold, s.cost_per_unit, s.unit
  `, [req.tenantId], (err, stockItems) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const suggestions = stockItems.map(item => {
      // Calculate average daily usage
      const daysAnalyzed = 30;
      const avgDailyUsage = item.days_with_orders > 0 
        ? item.total_ordered / item.days_with_orders 
        : item.total_ordered / daysAnalyzed;

      // Estimate lead time (default 7 days, can be customized per supplier)
      const leadTimeDays = 7;
      
      // Safety stock (buffer for variability) - 20% of average usage
      const safetyStock = avgDailyUsage * 0.2 * leadTimeDays;
      
      // Reorder point = (average daily usage × lead time) + safety stock
      const suggestedReorderPoint = Math.ceil((avgDailyUsage * leadTimeDays) + safetyStock);
      
      // Suggested order quantity (enough for 2 weeks)
      const suggestedOrderQuantity = Math.ceil(avgDailyUsage * 14);
      
      // Current status
      const currentStock = item.quantity || 0;
      const daysUntilReorder = avgDailyUsage > 0 
        ? Math.floor((currentStock - suggestedReorderPoint) / avgDailyUsage)
        : null;
      
      const needsReorder = currentStock <= suggestedReorderPoint;
      const urgency = needsReorder 
        ? (currentStock <= suggestedReorderPoint * 0.5 ? 'critical' : 'high')
        : (daysUntilReorder !== null && daysUntilReorder <= 3 ? 'medium' : 'low');

      return {
        stock_id: item.id,
        stock_name: item.name,
        current_quantity: currentStock,
        current_min_threshold: item.min_threshold,
        suggested_reorder_point: suggestedReorderPoint,
        suggested_order_quantity: suggestedOrderQuantity,
        average_daily_usage: parseFloat(avgDailyUsage.toFixed(2)),
        days_until_reorder: daysUntilReorder,
        needs_reorder: needsReorder,
        urgency: urgency,
        last_order_date: item.last_order_date,
        order_count_30d: item.order_count,
        days_with_orders: item.days_with_orders
      };
    });

    // Sort by urgency and current stock level
    suggestions.sort((a, b) => {
      const urgencyOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
        return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
      }
      return a.current_quantity - b.current_quantity;
    });

    res.json({
      suggestions: suggestions,
      summary: {
        total_items: suggestions.length,
        needs_reorder: suggestions.filter(s => s.needs_reorder).length,
        critical: suggestions.filter(s => s.urgency === 'critical').length,
        high_priority: suggestions.filter(s => s.urgency === 'high').length
      }
    });
  });
});

// Get stock valuation by category (if categories exist)
app.get('/api/stock/valuation/by-category', (req, res) => {
  db.all(`
    SELECT 
      COALESCE(s.category, 'Uncategorized') as category,
      COUNT(*) as item_count,
      SUM(s.quantity * s.cost_per_unit) as total_value,
      AVG(s.cost_per_unit) as avg_cost_per_unit
    FROM stock s
    WHERE s.tenant_id = ? AND s.quantity > 0
    GROUP BY COALESCE(s.category, 'Uncategorized')
    ORDER BY total_value DESC
  `, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get cost of goods sold (COGS) for a date range
app.get('/api/stock/cogs', (req, res) => {
  const { startDate, endDate } = req.query;
  
  let query = `
    SELECT 
      s.name,
      s.unit,
      SUM(ABS(st.quantity_change)) as total_quantity_sold,
      AVG(st.cost_at_transaction) as avg_cost,
      SUM(ABS(st.quantity_change) * COALESCE(st.cost_at_transaction, 0)) as total_cogs
    FROM stock_transactions st
    INNER JOIN stock s ON st.stock_id = s.id
    WHERE st.tenant_id = ? AND st.transaction_type = 'sale'
  `;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(st.created_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(st.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` GROUP BY s.id, s.name, s.unit ORDER BY total_cogs DESC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const totalCOGS = rows.reduce((sum, item) => sum + (item.total_cogs || 0), 0);

    res.json({
      items: rows,
      summary: {
        total_cogs: totalCOGS,
        item_count: rows.length
      }
    });
  });
});

// Get single stock item
app.get('/api/stock/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!row) {
      return res.status(404).json({ error: 'Stock item not found' });
    }
    res.json(row);
  });
});

// Create stock item
app.post('/api/stock', (req, res) => {
  const { name, unit, quantity, min_threshold, cost_per_unit, supplier, category, track_expiry, expiry_date, expiry_alert_days } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO stock (name, unit, quantity, min_threshold, cost_per_unit, supplier, category, track_expiry, expiry_date, expiry_alert_days, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, unit || 'pieces', quantity || 0, min_threshold || 10, cost_per_unit || 0, supplier || null, category || null, track_expiry ? 1 : 0, expiry_date || null, expiry_alert_days || 7, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const stockId = this.lastID;
      db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, cost_at_transaction, notes, tenant_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [stockId, quantity || 0, 0, quantity || 0, 'initial', cost_per_unit || 0, 'Initial stock entry', req.tenantId], () => {
          db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [stockId, req.tenantId], (err, stockItem) => {
            if (!err && stockItem) {
              emitUpdate('stock:created', stockItem);
              emitUpdate('stock:updated', null);
            }
          });
        });

      res.status(201).json({ id: stockId, message: 'Stock item created successfully' });
    }
  );
});

// Update stock item
app.put('/api/stock/:id', (req, res) => {
  const id = req.params.id;
  const { name, unit, quantity, min_threshold, cost_per_unit, supplier, category, track_expiry, expiry_date, expiry_alert_days } = req.body;

  db.get(`SELECT quantity FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, current) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!current) {
      return res.status(404).json({ error: 'Stock item not found' });
    }

    const quantityChange = (quantity || 0) - current.quantity;

    db.run(`UPDATE stock 
            SET name = ?, unit = ?, quantity = ?, min_threshold = ?, cost_per_unit = ?, supplier = ?, category = ?, track_expiry = ?, expiry_date = ?, expiry_alert_days = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND tenant_id = ?`,
      [name, unit, quantity, min_threshold, cost_per_unit, supplier, category || null, track_expiry ? 1 : 0, expiry_date || null, expiry_alert_days || 7, id, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        if (quantityChange !== 0) {
          db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, cost_at_transaction, notes, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, quantityChange, current.quantity, quantity || 0, quantityChange > 0 ? 'restock' : 'adjustment', cost_per_unit || current.cost_per_unit || 0, 'Stock update', req.tenantId]);
        }

        db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, stockItem) => {
          if (!err && stockItem) {
            emitUpdate('stock:updated', stockItem);
            emitUpdate('stock:list-updated', null);
            // Check if low stock
            if (stockItem.quantity <= stockItem.min_threshold) {
              emitUpdate('stock:low-stock', stockItem);
            }
          }
        });

        res.json({ message: 'Stock item updated successfully' });
      }
    );
  });
});

// Restock item
app.post('/api/stock/:id/restock', (req, res) => {
  const id = req.params.id;
  const { quantity, notes } = req.body;

  if (!quantity || quantity <= 0) {
    return res.status(400).json({ error: 'Valid quantity is required' });
  }

  db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, current) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!current) {
      return res.status(404).json({ error: 'Stock item not found' });
    }

    const quantityBefore = current.quantity;
    const quantityAfter = quantityBefore + quantity;
    const userId = req.user?.id;

    db.run(`UPDATE stock 
            SET quantity = quantity + ?, last_restocked = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND tenant_id = ?`,
      [quantity, id, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, user_id, cost_at_transaction, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, quantity, quantityBefore, quantityAfter, 'restock', userId || null, current.cost_per_unit || 0, notes || 'Stock restocked', req.tenantId], () => {
          db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, stockItem) => {
            if (!err && stockItem) {
              emitUpdate('stock:restocked', stockItem);
              emitUpdate('stock:updated', stockItem);
              emitUpdate('stock:list-updated', null);
            }
          });
        });

      res.json({ message: 'Stock restocked successfully' });
    }
  );
  });
});

// Stock adjustment with reason codes
app.post('/api/stock/:id/adjust', authenticateToken, (req, res) => {
  const id = req.params.id;
  const { quantity, reason_code, notes } = req.body;

  // Valid reason codes
  const validReasonCodes = [
    'damaged', 'expired', 'theft', 'found', 'waste', 
    'spoilage', 'return', 'correction', 'other'
  ];

  if (quantity === undefined || quantity === null) {
    return res.status(400).json({ error: 'Quantity is required' });
  }

  if (reason_code && !validReasonCodes.includes(reason_code)) {
    return res.status(400).json({ 
      error: `Invalid reason code. Valid codes: ${validReasonCodes.join(', ')}` 
    });
  }

  db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, current) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!current) {
      return res.status(404).json({ error: 'Stock item not found' });
    }

    const quantityBefore = current.quantity;
    const quantityAfter = quantity;
    const quantityChange = quantityAfter - quantityBefore;
    const userId = req.user?.id;

    db.run(`UPDATE stock 
            SET quantity = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND tenant_id = ?`,
      [quantity, id, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        db.run(`INSERT INTO stock_transactions (
                stock_id, quantity_change, quantity_before, quantity_after, 
                transaction_type, reason_code, user_id, cost_at_transaction, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id, 
            quantityChange, 
            quantityBefore, 
            quantityAfter, 
            'adjustment',
            reason_code || null,
            userId || null, 
            current.cost_per_unit || 0, 
            notes || `Stock adjusted from ${quantityBefore} to ${quantityAfter}`,
            req.tenantId
          ], 
          () => {
            db.get(`SELECT * FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, stockItem) => {
              if (!err && stockItem) {
                emitUpdate('stock:adjusted', stockItem);
                emitUpdate('stock:updated', stockItem);
                emitUpdate('stock:list-updated', null);
              }
            });
          }
        );

        res.json({ 
          message: 'Stock adjusted successfully',
          quantity_before: quantityBefore,
          quantity_after: quantityAfter,
          quantity_change: quantityChange
        });
      }
    );
  });
});

// Delete stock item
app.delete('/api/stock/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM stock WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Stock item not found' });
    }
    emitUpdate('stock:deleted', { id });
    emitUpdate('stock:list-updated', null);
    res.json({ message: 'Stock item deleted successfully' });
  });
});

// Check stock availability for menu item
app.get('/api/menu-items/:id/stock-check', (req, res) => {
  const menuItemId = req.params.id;

  db.all(`SELECT s.*, mii.quantity_required, 
          CASE WHEN s.quantity >= mii.quantity_required THEN 1 ELSE 0 END as available
          FROM stock s
          INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
          WHERE mii.menu_item_id = ? AND s.tenant_id = ?`,
    [menuItemId, req.tenantId],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const allAvailable = rows.every(row => row.available === 1);
      res.json({
        available: allAvailable,
        ingredients: rows
      });
    }
  );
});

} // end __SKIP_STOCK

// ==================== ORDERS API (Extracted to routes/orders.js) ====================
const __SKIP_ORDERS_1 = true; if (!__SKIP_ORDERS_1) {

// Create order (with stock deduction)
app.post('/api/orders', (req, res) => {
  const { items, customer_name, customer_phone, customer_id, order_type, table_id, covers,
          discount_amount, discount_type, discount_id, discount_reason,
          service_charge, tip_amount, tax_inclusive } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Order must have at least one item' });
  }

  const orderNumber = generateOrderNumber();

  // First, check stock availability for all items
  const stockChecks = [];
  items.forEach(item => {
    stockChecks.push(new Promise((resolve, reject) => {
      db.all(`SELECT s.id, s.quantity, mii.quantity_required, s.name
              FROM stock s
              INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
              WHERE mii.menu_item_id = ?`,
        [item.menu_item_id],
        (err, ingredients) => {
          if (err) return reject(err);
          
          const insufficient = ingredients.filter(ing => ing.quantity < (ing.quantity_required * item.quantity));
          resolve({ item, ingredients, insufficient });
        }
      );
    }));
  });

  Promise.all(stockChecks).then(results => {
    const insufficientStock = results.find(r => r.insufficient.length > 0);
    if (insufficientStock) {
      return res.status(400).json({
        error: 'Insufficient stock',
        details: insufficientStock.insufficient.map(ing => ({
          ingredient: ing.name,
          required: ing.quantity_required * insufficientStock.item.quantity,
          available: ing.quantity
        }))
      });
    }

    // Get default tax rate from settings
    db.get(
      `SELECT value FROM restaurant_settings WHERE key = 'tax_rate' AND (tenant_id = ? OR tenant_id IS NULL)
       ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END LIMIT 1`,
      [req.tenantId, req.tenantId],
      (err, taxSetting) => {
      if (err) {
        return res.status(500).json({ error: 'Error fetching tax rate: ' + err.message });
      }
      const defaultTaxRate = taxSetting ? parseFloat(taxSetting.value) || 15 : 15;
      const taxInclusiveValue = tax_inclusive === true || tax_inclusive === 'true' || tax_inclusive === 1;

      // Calculate order totals with tax, discount, service charge, tip
      calculateOrderTotals(
        items,
        discount_amount || 0,
        discount_type || 'fixed',
        service_charge || 0,
        tip_amount || 0,
        taxInclusiveValue,
        defaultTaxRate,
        (err, totals) => {
          if (err) {
            return res.status(500).json({ error: 'Error calculating order totals: ' + err.message });
          }

          const { subtotal, tax_amount, discount_amount: calcDiscount, service_charge: calcServiceCharge, tip_amount: calcTip, total_amount } = totals;

      // Find or create customer - short-circuit if customer_id already provided
      const findOrCreateCustomer = (callback) => {
        if (customer_id) {
          return callback(customer_id);
        }
        if (!customer_phone) {
          return callback(null);
        }

        db.get(`SELECT id FROM customers WHERE phone = ?`, [customer_phone], (err, customer) => {
          if (err) {
            return callback(null);
          }
          if (customer) {
            return callback(customer.id);
          }
          // Create new customer
          if (customer_name) {
            db.run(`INSERT INTO customers (name, phone) VALUES (?, ?)`,
              [customer_name, customer_phone],
              function(err) {
                if (err) {
                  return callback(null);
                }
                callback(this.lastID);
              }
            );
          } else {
            callback(null);
          }
        });
      };

          findOrCreateCustomer((customerId) => {
            // Auto-assign waiter_id from authenticated user
            const waiterId = req.user?.id || null;
            const serverName = req.user?.username || null;

            // Create order with financial breakdown
            db.run(`INSERT INTO orders (order_number, total_amount, subtotal, tax_amount, discount_amount, service_charge, tip_amount, tax_inclusive, discount_id, discount_reason, customer_name, customer_phone, customer_id, order_type, table_id, covers, waiter_id, server_name, tenant_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [orderNumber, total_amount, subtotal, tax_amount, calcDiscount, calcServiceCharge, calcTip, taxInclusiveValue ? 1 : 0, discount_id || null, discount_reason || null, customer_name || null, customer_phone || null, customerId, order_type || 'takeaway', table_id || null, covers || null, waiterId, serverName, req.tenantId],
          function(err) {
            if (err) {
              return res.status(500).json({ error: err.message });
            }

            const orderId = this.lastID;

            // Create order items sequentially
            let itemIndex = 0;
            const createOrderItems = () => {
              if (itemIndex >= totals.items.length) {
                // Update customer stats and earn loyalty points
                if (customerId) {
                  db.run(`UPDATE customers 
                          SET total_orders = total_orders + 1,
                              total_spent = total_spent + ?,
                              updated_at = CURRENT_TIMESTAMP
                          WHERE id = ? AND tenant_id = ?`,
                    [total_amount, customerId, req.tenantId],
                    (err) => {
                      if (err) {
                        console.error('Error updating customer stats:', err);
                      }

                      // Earn loyalty points (10% of order value, rounded down)
                      const pointsToEarn = Math.floor(total_amount * 0.1);
                      if (pointsToEarn > 0) {
                        db.get(`SELECT * FROM loyalty_points WHERE customer_id = ?`, [customerId], (err, loyalty) => {
                          if (!err) {
                            if (!loyalty) {
                              db.run(`INSERT INTO loyalty_points (customer_id, points_balance, total_points_earned)
                                      VALUES (?, ?, ?)`,
                                [customerId, pointsToEarn, pointsToEarn]);
                            } else {
                              const newBalance = loyalty.points_balance + pointsToEarn;
                              db.run(`UPDATE loyalty_points 
                                      SET points_balance = ?, total_points_earned = total_points_earned + ?, updated_at = CURRENT_TIMESTAMP
                                      WHERE customer_id = ?`,
                                [newBalance, pointsToEarn, customerId]);
                              
                              // Update tier
                              let tier = 'Bronze';
                              if (newBalance >= 1000) {
                                tier = 'Gold';
                              } else if (newBalance >= 500) {
                                tier = 'Silver';
                              }
                              db.run(`UPDATE loyalty_points SET tier = ? WHERE customer_id = ?`, [tier, customerId]);
                            }
                            // Log transaction
                            db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes)
                                    VALUES (?, ?, ?, ?, ?)`,
                              [customerId, pointsToEarn, 'earned', orderId, `Points earned from order ${orderNumber}`]);
                          }
                        });
                      }
                    }
                  );
                }

                // If dine-in, link table to order and set table as occupied
                if (table_id && order_type === 'dine_in') {
                  db.run(`UPDATE restaurant_tables SET status = 'occupied', current_order_id = ?, current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [orderId, covers || 0, table_id]);
                  db.run(`INSERT INTO table_sessions (table_id, order_id, covers) VALUES (?, ?, ?)`, [table_id, orderId, covers || 0]);
                  emitUpdate('tables:updated', null);
                }

                // Emit real-time update for new order
                db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
                  if (!err && order) {
                    emitUpdate('order:created', order);
                    emitUpdate('orders:updated', null);
                    if (customerId) {
                      // Get updated customer data to emit
                      db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, customer) => {
                        if (!err && customer) {
                          emitUpdate('customer:updated', customer);
                        }
                      });
                      emitUpdate('loyalty:updated', { customerId });
                    }
                  }
                });
                return res.status(201).json({ 
                  id: orderId, 
                  order_number: orderNumber, 
                  total_amount: total_amount,
                  subtotal: subtotal,
                  tax_amount: tax_amount,
                  discount_amount: calcDiscount,
                  service_charge: calcServiceCharge,
                  tip_amount: calcTip,
                  message: 'Order created successfully' 
                });
              }

              const item = totals.items[itemIndex];
              const itemPrice = item.itemSubtotal;
              const itemTaxRate = item.itemTaxRate;
              const itemTaxAmount = item.itemTaxAmount;
              const itemDiscountAmount = item.itemDiscountAmount;

              insertOrderItem(item, itemPrice, orderId, orderNumber, itemTaxRate, itemTaxAmount, itemDiscountAmount);
            };

            const insertOrderItem = (item, itemPrice, orderId, orderNumber, itemTaxRate, itemTaxAmount, itemDiscountAmount) => {
              db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, tax_rate, tax_amount, discount_amount, tenant_id)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [orderId, item.menu_item_id, item.quantity || 1, itemPrice, itemTaxRate || null, itemTaxAmount || 0, itemDiscountAmount || 0, req.tenantId],
                function(err) {
                  if (err) {
                    return res.status(500).json({ error: err.message });
                  }

                  const orderItemId = this.lastID;

                  // Add modifiers to order item
                  if (item.modifiers && item.modifiers.length > 0) {
                    const stmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                    item.modifiers.forEach(modifierId => {
                      stmt.run([orderItemId, modifierId, req.tenantId]);
                    });
                    stmt.finalize();
                  }

                  // Deduct stock
                  db.all(`SELECT stock_id, quantity_required FROM menu_item_ingredients WHERE menu_item_id = ? AND tenant_id = ?`,
                    [item.menu_item_id, req.tenantId],
                    (err, ingredients) => {
                      if (!err && ingredients) {
                        ingredients.forEach(ing => {
                          const quantityToDeduct = ing.quantity_required * item.quantity;
                          // Get current quantity before deduction
                          db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [ing.stock_id, req.tenantId], (err, stockItem) => {
                            if (err || !stockItem) return;
                            
                            const quantityBefore = stockItem.quantity;
                            const quantityAfter = quantityBefore - quantityToDeduct;
                            
                            db.run(`UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?`,
                              [quantityToDeduct, ing.stock_id, req.tenantId], () => {
                                // Log transaction
                                db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes, tenant_id)
                                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                                  [ing.stock_id, -quantityToDeduct, quantityBefore, quantityAfter, 'sale', orderId, stockItem.cost_per_unit || 0, `Order ${orderNumber}`, req.tenantId]);
                              });
                          });
                        });
                      }

                      itemIndex++;
                      createOrderItems();
                    }
                  );
                }
              );
            };

            createOrderItems();
          });
        }
      );
    });
  });
  });
});

// Get all orders
app.get('/api/orders', (req, res) => {
  const status = req.query.status;
  let query = `SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count,
    rt.table_number
    FROM orders o
    LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
    WHERE o.tenant_id = ?`;
  
  const params = [req.tenantId];
  if (status && status.trim() !== '') {
    query += ` AND o.status = ?`;
    params.push(status);
  }
  
  // Order by id DESC (always exists) as fallback, or created_at if it exists
  query += ` ORDER BY o.id DESC`;
  
  db.all(query, params, (err, rows) => {
    if (err) {
      console.error('Orders query error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get active orders (pending, preparing, ready)
app.get('/api/orders/active', (req, res) => {
  db.all(`SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count,
    GROUP_CONCAT(mi.name, ', ') as items,
    rt.table_number
    FROM orders o
    LEFT JOIN order_items oi ON o.id = oi.order_id
    LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
    LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
    WHERE o.tenant_id = ? AND o.status IN ('pending', 'preparing', 'ready')
    GROUP BY o.id
    ORDER BY 
      CASE o.status
        WHEN 'pending' THEN 1
        WHEN 'preparing' THEN 2
        WHEN 'ready' THEN 3
      END,
      o.id ASC`, [req.tenantId], (err, rows) => {
    if (err) {
      console.error('Active orders query error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get order history with filters
app.get('/api/orders/history', (req, res) => {
  const { startDate, endDate, status, customer } = req.query;
  let query = `SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count,
    rt.table_number
    FROM orders o
    LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
    WHERE o.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate && startDate.trim() !== '') {
    query += ` AND DATE(o.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate && endDate.trim() !== '') {
    query += ` AND DATE(o.created_at) <= ?`;
    params.push(endDate);
  }
  if (status && status.trim() !== '') {
    query += ` AND o.status = ?`;
    params.push(status);
  }
  if (customer && customer.trim() !== '') {
    query += ` AND (o.customer_name LIKE ? OR o.customer_phone LIKE ?)`;
    const searchTerm = `%${customer}%`;
    params.push(searchTerm, searchTerm);
  }

  query += ` ORDER BY o.id DESC LIMIT 100`;

  db.all(query, params, (err, rows) => {
    if (err) {
      console.error('Order history query error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Search orders
app.get('/api/orders/search', (req, res) => {
  const { q } = req.query;
  if (!q) {
    return res.status(400).json({ error: 'Search query is required' });
  }

  const searchTerm = `%${q}%`;
  db.all(`SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count
    FROM orders o
    WHERE o.tenant_id = ? AND (o.order_number LIKE ? 
       OR o.customer_name LIKE ? 
       OR o.customer_phone LIKE ?)
    ORDER BY o.created_at DESC
    LIMIT 50`, [req.tenantId, searchTerm, searchTerm, searchTerm], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get single order with details
app.get('/api/orders/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT o.*, rt.table_number, ra.name as area_name
          FROM orders o
          LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
          LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
          WHERE o.id = ?`, [id], (err, order) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Get order items with modifiers (include voided items flagged)
    db.all(`SELECT oi.*, mi.name as menu_item_name, mi.price as menu_item_price,
            mi.category_id, mc.name as category_name, mc.color as category_color,
            oi.voided_at, oi.voided_by, oi.void_reason, oi.course_id, oi.special_instructions
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            LEFT JOIN menu_categories mc ON mi.category_id = mc.id
            WHERE oi.order_id = ? AND oi.tenant_id = ?
            ORDER BY oi.id ASC`, [id, req.tenantId], (err, items) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get modifiers for each item
      const itemsWithModifiers = items.map(item => {
        return new Promise((resolve) => {
          db.all(`SELECT m.* FROM modifiers m
                  INNER JOIN order_item_modifiers oim ON m.id = oim.modifier_id
                  WHERE oim.order_item_id = ? AND oim.tenant_id = ?`, [item.id, req.tenantId], (err, modifiers) => {
            resolve({ ...item, modifiers: modifiers || [] });
          });
        });
      });

      Promise.all(itemsWithModifiers).then(itemsData => {
        // Get courses for this order
        db.all(`SELECT oc.*, c.name as course_name, c.display_order
                FROM order_courses oc
                INNER JOIN courses c ON oc.course_id = c.id
                WHERE oc.order_id = ? AND oc.tenant_id = ?
                ORDER BY c.display_order`, [id, req.tenantId], (err, courses) => {
          // Get table session for timing
          db.get(`SELECT * FROM table_sessions WHERE order_id = ? AND tenant_id = ? ORDER BY opened_at DESC LIMIT 1`, [id, req.tenantId], (err, session) => {
            res.json({
              ...order,
              items: itemsData,
              courses: courses || [],
              session: session || null
            });
          });
        });
      });
    });
  });
});

// Update order status
app.put('/api/orders/:id/status', (req, res) => {
  const id = req.params.id;
  const { status } = req.body;

  const validStatuses = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Valid status is required' });
  }

  db.run(`UPDATE orders 
          SET status = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tenant_id = ?`,
    [status, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // Get updated order and emit real-time update
      db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, order) => {
        if (!err && order) {
          // Get old status before update (we'll fetch it)
          db.get(`SELECT status FROM orders WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, oldOrder) => {
            const oldStatus = oldOrder?.status;
            
            // Get order items for notification
            db.all(`SELECT oi.*, mi.name as menu_item_name
                    FROM order_items oi
                    LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
                    WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [id, req.tenantId], (err, items) => {
              // Send notification if status changed
              if (notificationService && oldStatus && oldStatus !== status && (order.customer_email || order.customer_phone)) {
                notificationService.notifyOrderStatusChange(order, oldStatus, status, items || []);
              }
            });
          });

          emitUpdate('order:status-updated', order);
          emitUpdate('orders:updated', null);
          // Emit to order-specific room for real-time tracking
          if (order.order_number) {
            io.to(`order:${order.order_number}`).emit(`order:${order.order_number}:updated`, { status: order.status, order });
          }
        }
      });

      res.json({ message: 'Order status updated successfully' });
    }
  );
});

// ==================== DINE-IN WORKFLOW API ====================

// Add items to an existing order (running order append)
app.post('/api/orders/:id/items', authenticateToken, terminalContext(db), (req, res) => {
  const orderId = req.params.id;
  const { items } = req.body;
  const terminalId = req.terminal?.id;
  const userId = req.user?.id;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Items are required' });
  }

  // Require terminal identification for order modifications
  if (!terminalId) {
    return res.status(400).json({ error: 'Terminal identification required' });
  }

  // Acquire lock on order
  if (orderLockService) {
    orderLockService.acquireLock(orderId, terminalId, userId).then(() => {
      // Verify order exists and is still active
      db.get(`SELECT * FROM orders WHERE id = ? AND status IN ('pending', 'preparing') AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Active order not found' });

    // Check stock availability
    const stockChecks = items.map(item => new Promise((resolve, reject) => {
      db.all(`SELECT s.id, s.quantity, mii.quantity_required, s.name
              FROM stock s
              INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
              WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, ingredients) => {
        if (err) return reject(err);
        const insufficient = (ingredients || []).filter(ing => ing.quantity < (ing.quantity_required * item.quantity));
        resolve({ item, ingredients: ingredients || [], insufficient });
      });
    }));

    Promise.all(stockChecks).then(results => {
      const insufficientItems = results.filter(r => r.insufficient.length > 0);
      if (insufficientItems.length > 0) {
        return res.status(400).json({
          error: 'Insufficient stock',
          details: insufficientItems.map(r => ({
            menu_item_id: r.item.menu_item_id,
            ingredients: r.insufficient.map(i => ({ ingredient: i.name, available: i.quantity, required: i.quantity_required * r.item.quantity }))
          }))
        });
      }

      // Get order's current financial settings
        db.get(`SELECT discount_amount, discount_id, discount_reason, service_charge, tip_amount, tax_inclusive FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, orderSettings) => {
        if (err) return res.status(500).json({ error: err.message });

        // Get default tax rate
        db.get(
          `SELECT value FROM restaurant_settings WHERE key = 'tax_rate' AND (tenant_id = ? OR tenant_id IS NULL)
           ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END LIMIT 1`,
          [req.tenantId, req.tenantId],
          (err, taxSetting) => {
          if (err) return res.status(500).json({ error: err.message });
          const defaultTaxRate = taxSetting ? parseFloat(taxSetting.value) || 15 : 15;
          const taxInclusiveValue = orderSettings?.tax_inclusive === 1 || orderSettings?.tax_inclusive === true;

          // Get prices and insert items
          let itemIndex = 0;

          const insertNextItem = () => {
            if (itemIndex >= items.length) {
              // Recalculate order total using all items (existing + new)
              db.all(`SELECT oi.menu_item_id, oi.quantity, oi.price, oi.tax_rate, oi.tax_amount, oi.discount_amount
                      FROM order_items oi 
                      WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, allOrderItems) => {
                if (err) return res.status(500).json({ error: err.message });

                // Get modifiers for all items
                db.all(`SELECT oim.order_item_id, oi.id as order_item_id, m.id as modifier_id
                        FROM order_item_modifiers oim
                        INNER JOIN modifiers m ON oim.modifier_id = m.id
                        INNER JOIN order_items oi ON oim.order_item_id = oi.id
                        WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, allModifiers) => {
                  if (err) return res.status(500).json({ error: err.message });

                  // Build items array for calculation
                  const itemsForCalc = allOrderItems.map(oi => {
                    const itemModifiers = allModifiers.filter(m => m.order_item_id === oi.id).map(m => m.modifier_id);
                    return {
                      menu_item_id: oi.menu_item_id,
                      quantity: oi.quantity,
                      modifiers: itemModifiers
                    };
                  });

                  // Recalculate totals
                  calculateOrderTotals(
                    itemsForCalc,
                    orderSettings?.discount_amount || 0,
                    'fixed', // Assuming fixed discount for now
                    orderSettings?.service_charge || 0,
                    orderSettings?.tip_amount || 0,
                    taxInclusiveValue,
                    defaultTaxRate,
                    (err, totals) => {
                      if (err) return res.status(500).json({ error: 'Error recalculating totals: ' + err.message });

                      // Update order with new totals
                      db.run(`UPDATE orders SET 
                              total_amount = ?, subtotal = ?, tax_amount = ?, 
                              service_charge = ?, tip_amount = ?, updated_at = CURRENT_TIMESTAMP 
                              WHERE id = ? AND tenant_id = ?`,
                        [totals.total_amount, totals.subtotal, totals.tax_amount, totals.service_charge, totals.tip_amount, orderId, req.tenantId],
                        (err) => {
                          if (err) return res.status(500).json({ error: err.message });
                          emitUpdate('orders:updated', null, { tenantId: req.tenant?.id });
                          emitUpdate('order:items-added', { order_id: parseInt(orderId) }, { tenantId: req.tenant?.id });
                          
                          // Release lock
                          orderLockService.releaseLock(orderId, terminalId).catch(() => {});
                          
                          res.json({ 
                            message: 'Items added', 
                            total_amount: totals.total_amount,
                            subtotal: totals.subtotal,
                            tax_amount: totals.tax_amount,
                            items_added: items.length 
                          });
                        });
                    }
                  );
                });
              });
              return;
            }

            const item = items[itemIndex];
            db.get(`SELECT price, tax_rate FROM menu_items WHERE id = ? AND tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, menuItem) => {
              if (err || !menuItem) { itemIndex++; insertNextItem(); return; }

              const itemPrice = menuItem.price;
              const itemTaxRate = menuItem.tax_rate || defaultTaxRate;
              // Calculate item tax (will be recalculated later, but store initial value)
              let itemTaxAmount = 0;
              if (taxInclusiveValue) {
                itemTaxAmount = itemPrice * (itemTaxRate / (100 + itemTaxRate));
              } else {
                itemTaxAmount = itemPrice * (itemTaxRate / 100);
              }

              db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, tax_rate, tax_amount, course_id, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [orderId, item.menu_item_id, item.quantity, itemPrice, itemTaxRate, itemTaxAmount, item.course_id || null, item.special_instructions || null, req.tenantId],
            function(err) {
              if (err) { itemIndex++; insertNextItem(); return; }
              const orderItemId = this.lastID;

              // Add modifiers
              if (item.modifiers && item.modifiers.length > 0) {
                const stmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                item.modifiers.forEach(modId => stmt.run([orderItemId, modId, req.tenantId]));
                stmt.finalize();
              }

              // Create order_course row if course_id is set and doesn't exist yet
              if (item.course_id) {
                db.get(`SELECT id FROM order_courses WHERE order_id = ? AND course_id = ? AND tenant_id = ?`, [orderId, item.course_id, req.tenantId], (err, existing) => {
                  if (!existing) {
                    db.run(`INSERT INTO order_courses (order_id, course_id, status, tenant_id) VALUES (?, ?, 'waiting', ?)`, [orderId, item.course_id, req.tenantId]);
                  }
                });
              }

              // Deduct stock
              const stockResult = results.find(r => r.item.menu_item_id === item.menu_item_id);
              if (stockResult && stockResult.ingredients.length > 0) {
                stockResult.ingredients.forEach(ing => {
                  const qty = ing.quantity_required * item.quantity;
                  db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [ing.id, req.tenantId], (err, stockItem) => {
                    if (err || !stockItem) return;
                    const qBefore = stockItem.quantity;
                    const qAfter = qBefore - qty;
                    db.run(`UPDATE stock SET quantity = quantity - ? WHERE id = ? AND tenant_id = ?`, [qty, ing.id, req.tenantId]);
                    db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                      [ing.id, -qty, qBefore, qAfter, 'sale', orderId, stockItem.cost_per_unit || 0, `Order ${order.order_number} (added)`, req.tenantId]);
                  });
                });
              }

              itemIndex++;
              insertNextItem();
            });
          });
        };

        insertNextItem();
      });
    });
    }).catch(err => res.status(500).json({ error: err.message }));
  });
    });
  }
});

// Void a single order item
app.delete('/api/orders/:id/items/:itemId', authenticateToken, requirePermission('pos.void_order'), (req, res) => {
  const { id: orderId, itemId } = req.params;
  const { reason } = req.body || {};
  const userId = req.user?.id;

  db.get(`SELECT oi.*, o.order_number FROM order_items oi INNER JOIN orders o ON oi.order_id = o.id WHERE oi.id = ? AND oi.order_id = ? AND o.tenant_id = ?`, [itemId, orderId, req.tenantId], (err, item) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!item) return res.status(404).json({ error: 'Order item not found' });
    if (item.voided_at) return res.status(400).json({ error: 'Item already voided' });

    // Mark as voided
    db.run(`UPDATE order_items SET voided_at = CURRENT_TIMESTAMP, voided_by = ?, void_reason = ? WHERE id = ? AND tenant_id = ?`,
      [userId, reason || 'No reason', itemId, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Reverse stock deduction
        db.all(`SELECT s.id as stock_id, mii.quantity_required, s.name, s.cost_per_unit
                FROM stock s
                INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, ingredients) => {
          if (!err && ingredients) {
            ingredients.forEach(ing => {
              const restoreQty = ing.quantity_required * item.quantity;
              db.get(`SELECT quantity FROM stock WHERE id = ? AND tenant_id = ?`, [ing.stock_id, req.tenantId], (err, stockItem) => {
                if (err || !stockItem) return;
                const qBefore = stockItem.quantity;
                const qAfter = qBefore + restoreQty;
                db.run(`UPDATE stock SET quantity = quantity + ? WHERE id = ? AND tenant_id = ?`, [restoreQty, ing.stock_id, req.tenantId]);
                db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, user_id, cost_at_transaction, reason_code, notes, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                  [ing.stock_id, restoreQty, qBefore, qAfter, 'void_reversal', parseInt(orderId), userId, ing.cost_per_unit || 0, 'item_void', `Void item: ${reason || 'No reason'} (Order ${item.order_number})`, req.tenantId]);
              });
            });
          }
        });

        // Recalculate order total (exclude voided items)
        db.get(`SELECT COALESCE(SUM(oi.price * oi.quantity), 0) as total FROM order_items oi WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, row) => {
          db.all(`SELECT oim.order_item_id, m.price_adjustment, oi.quantity
                  FROM order_item_modifiers oim
                  INNER JOIN modifiers m ON oim.modifier_id = m.id
                  INNER JOIN order_items oi ON oim.order_item_id = oi.id
                  WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, mods) => {
            const modTotal = (mods || []).reduce((sum, m) => sum + (m.price_adjustment * m.quantity), 0);
            const newTotal = (row?.total || 0) + modTotal;
            db.run(`UPDATE orders SET total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [newTotal, orderId, req.tenantId]);
          });
        });

        emitUpdate('orders:updated', null);
        emitUpdate('order:item-voided', { order_id: parseInt(orderId), item_id: parseInt(itemId) });
        res.json({ message: 'Item voided', void_reason: reason });
      });
  });
});

// Cancel entire order with stock reversal
app.put('/api/orders/:id/cancel', authenticateToken, requirePermission('pos.void_order'), terminalContext(db), (req, res) => {
  const orderId = req.params.id;
  const { reason } = req.body || {};
  const userId = req.user?.id;
  const terminalId = req.terminal?.id;

  // Require terminal identification for order modifications
  if (!terminalId) {
    return res.status(400).json({ error: 'Terminal identification required' });
  }

  // Acquire lock on order
  if (orderLockService) {
    orderLockService.acquireLock(orderId, terminalId, userId).then(() => {

  db.get(`SELECT * FROM orders WHERE id = ? AND status NOT IN ('completed', 'cancelled') AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Active order not found' });

    // Get all non-voided items to reverse stock
    db.all(`SELECT oi.* FROM order_items oi WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      // Reverse stock for each item
      const reversePromises = (items || []).map(item => new Promise((resolve) => {
        db.all(`SELECT s.id as stock_id, mii.quantity_required, s.cost_per_unit
                FROM stock s INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [item.menu_item_id, req.tenantId], (err, ingredients) => {
          if (!err && ingredients) {
            ingredients.forEach(ing => {
              const restoreQty = ing.quantity_required * item.quantity;
              db.get(`SELECT quantity FROM stock WHERE id = ? AND tenant_id = ?`, [ing.stock_id, req.tenantId], (err, stockItem) => {
                if (err || !stockItem) return;
                db.run(`UPDATE stock SET quantity = quantity + ? WHERE id = ? AND tenant_id = ?`, [restoreQty, ing.stock_id, req.tenantId]);
                db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, user_id, cost_at_transaction, reason_code, notes, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                  [ing.stock_id, restoreQty, stockItem.quantity, stockItem.quantity + restoreQty, 'order_cancel', parseInt(orderId), userId, ing.cost_per_unit || 0, 'order_cancel', `Cancel: ${reason || 'No reason'} (Order ${order.order_number})`, req.tenantId]);
              });
            });
          }
          resolve();
        });
      }));

      Promise.all(reversePromises).then(() => {
        // Update order status
        db.run(`UPDATE orders SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
          [userId, reason || 'No reason', orderId, req.tenantId], function(err) {
            if (err) return res.status(500).json({ error: err.message });

            // Release table if dine-in
            if (order.table_id && order.order_type === 'dine_in') {
              db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [order.table_id, req.tenantId]);
              db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND order_id = ? AND closed_at IS NULL AND tenant_id = ?`, [order.table_id, orderId, req.tenantId]);
              emitUpdate('tables:updated', null);
            }

            emitUpdate('order:cancelled', { order_id: parseInt(orderId) });
            emitUpdate('orders:updated', null);
            res.json({ message: 'Order cancelled', cancel_reason: reason });
          });
      });
    });
  });
    });
  }
});

// Get running order for a table
app.get('/api/tables/:id/order', authenticateToken, (req, res) => {
  const tableId = req.params.id;

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });

    // Get the current active order for this table
    db.get(`SELECT o.* FROM orders o WHERE o.table_id = ? AND o.status IN ('pending', 'preparing', 'ready') AND o.tenant_id = ? ORDER BY o.created_at DESC LIMIT 1`, [tableId, req.tenantId], (err, order) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!order) return res.json({ table, order: null, items: [], courses: [], session: null });

      // Get items (including voided ones, flagged)
      db.all(`SELECT oi.*, mi.name as menu_item_name, mi.category_id, mc.name as category_name, mc.color as category_color,
              oi.voided_at, oi.void_reason
              FROM order_items oi
              INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
              LEFT JOIN menu_categories mc ON mi.category_id = mc.id
              WHERE oi.order_id = ? AND oi.tenant_id = ?
              ORDER BY oi.id ASC`, [order.id, req.tenantId], (err, items) => {
        if (err) return res.status(500).json({ error: err.message });

        // Get modifiers for each item
        const modifierPromises = (items || []).map(item => new Promise((resolve) => {
          db.all(`SELECT oim.modifier_id, m.name, m.price_adjustment
                  FROM order_item_modifiers oim
                  INNER JOIN modifiers m ON oim.modifier_id = m.id
                  WHERE oim.order_item_id = ? AND oim.tenant_id = ?`, [item.id, req.tenantId], (err, mods) => {
            resolve({ ...item, modifiers_detail: mods || [] });
          });
        }));

        Promise.all(modifierPromises).then(itemsWithMods => {
          // Get courses
          db.all(`SELECT oc.*, c.name as course_name, c.display_order
                  FROM order_courses oc
                  INNER JOIN courses c ON oc.course_id = c.id
                  WHERE oc.order_id = ? AND oc.tenant_id = ?
                  ORDER BY c.display_order`, [order.id, req.tenantId], (err, courses) => {

            // Get session with seated_at
            db.get(`SELECT * FROM table_sessions WHERE table_id = ? AND order_id = ? AND closed_at IS NULL AND tenant_id = ? ORDER BY opened_at DESC LIMIT 1`, [tableId, order.id, req.tenantId], (err, session) => {

              res.json({
                table,
                order,
                items: itemsWithMods || [],
                courses: courses || [],
                session: session || null
              });
            });
          });
        });
      });
    });
  });
});
} // end __SKIP_ORDERS_1

// ==================== INVOICE PROCESSING API ====================
// [Legacy inline invoice code — now in routes/invoices.js]
const __SKIP_INVOICES = true; if (!__SKIP_INVOICES) {

// Helper function to extract items from OCR text
function parseInvoiceText(text) {
  const items = [];
  const lines = text.split('\n').filter(line => line.trim());
  
  // Common patterns for invoice items
  const itemPatterns = [
    /(.+?)\s+(\d+(?:\.\d+)?)\s+(?:x|X|\*)\s+\$?(\d+(?:\.\d+)?)/, // Name Qty x $Price
    /(.+?)\s+Qty[:\s]+(\d+(?:\.\d+)?)\s+Price[:\s]+\$?(\d+(?:\.\d+)?)/i, // Name Qty: X Price: $Y
    /(.+?)\s+(\d+(?:\.\d+)?)\s+\$?(\d+(?:\.\d+)?)/, // Name Qty $Price
    /(.+?)\s+(\d+)\s+(\d+\.\d+)/, // Name Qty Price (no $)
    /(.+?)\s+(\d+)\s+\.(\d+)/, // Name Qty .Price (OCR might miss $)
  ];

  // Also look for table-like structures
  let inTableSection = false;
  let foundHeader = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Detect table header
    if (line.toLowerCase().includes('item') || 
        line.toLowerCase().includes('qty') || 
        line.toLowerCase().includes('quantity') ||
        line.toLowerCase().includes('price')) {
      inTableSection = true;
      foundHeader = true;
      continue;
    }

    // Stop at totals
    if (line.toLowerCase().includes('total') || 
        line.toLowerCase().includes('subtotal') ||
        line.toLowerCase().includes('tax')) {
      inTableSection = false;
    }

    // Try to match item patterns
    for (const pattern of itemPatterns) {
      const match = line.match(pattern);
      if (match) {
        const name = match[1].trim();
        const quantity = parseFloat(match[2]) || 1;
        let price = parseFloat(match[3]) || 0;
        
        // Handle cases where OCR might split price (e.g., "8.50" becomes "8 .50")
        if (price < 1 && match[3].startsWith('.')) {
          price = parseFloat('0' + match[3]);
        }
        
        // Skip if it looks like a header or total line
        if (!name.toLowerCase().includes('total') && 
            !name.toLowerCase().includes('subtotal') &&
            !name.toLowerCase().includes('tax') &&
            !name.toLowerCase().includes('invoice') &&
            !name.toLowerCase().includes('date') &&
            !name.toLowerCase().includes('item name') &&
            quantity > 0 && quantity < 10000 &&
            name.length > 2) {
          items.push({ name, quantity, price });
        }
        break;
      }
    }
  }

  return items;
}

// Helper function to match invoice items with stock items
function matchStockItems(invoiceItems, stockItems) {
  return invoiceItems.map(invItem => {
    // Try exact match first
    let matched = stockItems.find(s => 
      s.name.toLowerCase() === invItem.name.toLowerCase()
    );

    // Try partial match
    if (!matched) {
      matched = stockItems.find(s => 
        invItem.name.toLowerCase().includes(s.name.toLowerCase()) ||
        s.name.toLowerCase().includes(invItem.name.toLowerCase())
      );
    }

    // Try fuzzy match (contains common words)
    if (!matched) {
      const invWords = invItem.name.toLowerCase().split(/\s+/);
      matched = stockItems.find(s => {
        const stockWords = s.name.toLowerCase().split(/\s+/);
        return invWords.some(w => stockWords.includes(w));
      });
    }

    // Calculate price comparison if matched
    let priceComparison = null;
    if (matched && invItem.price && matched.cost_per_unit) {
      const invoicePricePerUnit = invItem.price / invItem.quantity;
      const currentCostPerUnit = matched.cost_per_unit;
      const priceDifference = invoicePricePerUnit - currentCostPerUnit;
      const priceChangePercent = currentCostPerUnit > 0 
        ? (priceDifference / currentCostPerUnit) * 100 
        : 0;

      priceComparison = {
        invoice_price_per_unit: invoicePricePerUnit,
        current_cost_per_unit: currentCostPerUnit,
        price_difference: priceDifference,
        price_change_percent: priceChangePercent,
        is_increase: priceDifference > 0
      };
    }

    return {
      invoiceItem: invItem,
      stockItem: matched || null,
      matched: !!matched,
      priceComparison: priceComparison
    };
  });
}

// Upload and process invoice
app.post('/api/invoices/upload', upload.single('invoice'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  try {
    let text = '';
    const filePath = req.file.path;
    const fileExt = path.extname(req.file.originalname).toLowerCase();

    // Process PDF
    if (fileExt === '.pdf') {
      try {
        const dataBuffer = fs.readFileSync(filePath);
        text = await extractPdfText(dataBuffer);
      } catch (pdfError) {
        console.error('Error parsing PDF:', pdfError);
        throw new Error('Failed to parse PDF: ' + pdfError.message);
      }
    } 
    // Process image with OCR
    else {
      console.log('Processing image with OCR...');
      const { data: { text: ocrText } } = await Tesseract.recognize(filePath, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            // Can emit progress updates here if needed
          }
        }
      });
      text = ocrText;
    }

    // Get all stock items for matching
    db.all(`SELECT * FROM stock WHERE tenant_id = ? ORDER BY name`, [req.tenantId], async (err, stockItems) => {
      if (err) {
        fs.unlinkSync(filePath); // Clean up uploaded file
        return res.status(500).json({ error: err.message });
      }

      // Parse invoice text
      const invoiceItems = parseInvoiceText(text);
      const matchedItems = matchStockItems(invoiceItems, stockItems);

      // Extract invoice amount and date from text
      const amountMatch = text.match(/(?:total|amount|sum)[\s:]*\$?[\s]*([\d,]+\.?\d*)/i);
      const dateMatch = text.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
      const extractedAmount = amountMatch ? parseFloat(amountMatch[1].replace(/,/g, '')) : null;
      const extractedDate = dateMatch ? dateMatch[1] : null;
      const supplierId = req.body.supplier_id ? parseInt(req.body.supplier_id) : null;

      // Table `invoices` is created in database/schema.js; legacy idempotent ALTERs only
      db.serialize(() => {
        const legacyInvoiceAlters = [
          'ALTER TABLE invoices ADD COLUMN tenant_id INTEGER',
          'ALTER TABLE invoices ADD COLUMN supplier_id INTEGER',
          'ALTER TABLE invoices ADD COLUMN total_amount REAL',
          'ALTER TABLE invoices ADD COLUMN ocr_confidence REAL',
          'ALTER TABLE invoices ADD COLUMN invoice_date TEXT',
          'ALTER TABLE invoices ADD COLUMN is_duplicate BOOLEAN DEFAULT 0',
          'ALTER TABLE invoices ADD COLUMN duplicate_of INTEGER',
          'ALTER TABLE invoices ADD COLUMN validation_status TEXT DEFAULT \'pending\'',
          'ALTER TABLE invoices ADD COLUMN validation_errors TEXT',
        ];
        legacyInvoiceAlters.forEach((sql) => db.run(sql, () => {}));

        // Check for duplicate invoices
        const checkDuplicate = (callback) => {
          if (!extractedAmount || !supplierId) {
            return callback(null);
          }

          // Check for invoices with same amount, supplier, and date (within 7 days)
          const dateRange = extractedDate 
            ? `AND DATE(processed_at) BETWEEN DATE(?, '-7 days') AND DATE(?, '+7 days')`
            : `AND DATE(processed_at) >= DATE('now', '-7 days')`;
          const dateRangeParams = extractedDate ? [extractedDate, extractedDate] : [];

          db.get(`SELECT id, total_amount, processed_at, supplier_id 
                  FROM invoices 
                  WHERE supplier_id = ? 
                    AND ABS(total_amount - ?) < 0.01
                    ${dateRange}
                    AND status != 'rejected'
                    AND tenant_id = ?
                  ORDER BY processed_at DESC 
                  LIMIT 1`,
            [supplierId, extractedAmount, ...dateRangeParams, req.tenantId],
            (err, duplicate) => {
              if (err) {
                console.error('Error checking duplicate:', err);
                return callback(null);
              }
              callback(duplicate);
            }
          );
        };

        db.run('SELECT 1', [], () => {
          checkDuplicate((duplicate) => {
            const isDuplicate = !!duplicate;
            const duplicateOf = duplicate ? duplicate.id : null;

            // Calculate OCR confidence (for images only)
            let ocrConfidence = null;
            if (fileExt !== '.pdf') {
              const textQuality = text.length > 100 &&
                                 text.match(/\d+/) &&
                                 text.match(/[a-zA-Z]+/) ? 0.85 : 0.65;
              ocrConfidence = textQuality;
            }

            const validationErrors = [];
            if (extractedAmount && extractedAmount <= 0) {
              validationErrors.push('Invalid invoice amount');
            }
            if (matchedItems.length === 0) {
              validationErrors.push('No items found in invoice');
            }
            if (matchedItems.filter(m => m.matched).length === 0) {
              validationErrors.push('No items matched to stock');
            }
            const validationStatus = validationErrors.length > 0 ? 'failed' : 'passed';

            db.run(
              `INSERT INTO invoices (
                tenant_id, filename, original_name, file_path, ocr_text, ocr_confidence,
                processed_at, status, supplier_id, total_amount, invoice_date,
                is_duplicate, duplicate_of, validation_status, validation_errors)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`,
              [
                req.tenantId,
                req.file.filename,
                req.file.originalname,
                filePath,
                text,
                ocrConfidence,
                new Date().toISOString(),
                supplierId,
                extractedAmount,
                extractedDate,
                isDuplicate ? 1 : 0,
                duplicateOf,
                validationStatus,
                validationErrors.length > 0 ? JSON.stringify(validationErrors) : null
              ],
              function(err) {
                if (err) {
                  fs.unlinkSync(filePath);
                  return res.status(500).json({ error: err.message });
                }

                res.json({
                  invoiceId: this.lastID,
                  text: text,
                  items: matchedItems,
                  extractedAmount: extractedAmount,
                  extractedDate: extractedDate,
                  ocrConfidence: ocrConfidence,
                  isDuplicate: isDuplicate,
                  duplicateOf: duplicateOf,
                  validationStatus: validationStatus,
                  validationErrors: validationErrors,
                  message: isDuplicate
                    ? 'Invoice processed but may be a duplicate. Review carefully.'
                    : 'Invoice processed successfully. Review and confirm to update inventory.'
                });
              }
            );
          });
        });
      });
    });
  } catch (error) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    console.error('Error processing invoice:', error);
    res.status(500).json({ error: 'Error processing invoice: ' + error.message });
  }
});

// Confirm and update inventory from invoice
app.post('/api/invoices/:id/confirm', (req, res) => {
  const invoiceId = req.params.id;
  const { items } = req.body; // Array of { stockId, quantity }

  if (!items || !Array.isArray(items)) {
    return res.status(400).json({ error: 'Items array is required' });
  }

  db.serialize(() => {
    // Update invoice status
    db.run(`UPDATE invoices SET status = 'confirmed' WHERE id = ? AND tenant_id = ?`, [invoiceId, req.tenantId]);

    // Update stock quantities
    items.forEach(({ stockId, quantity }) => {
      if (stockId && quantity > 0) {
        // Get current stock info
        db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [stockId, req.tenantId], (err, current) => {
          if (err || !current) {
            console.error(`Error getting stock ${stockId}:`, err);
            return;
          }
          
          const quantityBefore = current.quantity;
          const quantityAfter = quantityBefore + quantity;
          
          db.run(`UPDATE stock 
                  SET quantity = quantity + ?, last_restocked = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                  WHERE id = ? AND tenant_id = ?`,
            [quantity, stockId, req.tenantId],
            function(err) {
              if (err) {
                console.error(`Error updating stock ${stockId}:`, err);
              } else {
                // Log stock transaction
                db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                  [stockId, quantity, quantityBefore, quantityAfter, 'invoice', invoiceId, current.cost_per_unit || 0, 'Restocked from invoice']);

                // Get updated stock item and emit real-time update
                db.get(`SELECT * FROM stock WHERE id = ?`, [stockId], (err, stockItem) => {
                  if (!err && stockItem) {
                    emitUpdate('stock:restocked', stockItem);
                    emitUpdate('stock:updated', stockItem);
                    emitUpdate('stock:list-updated', null);
                  }
                });
              }
            }
          );
        });
      }
    });

    res.json({ message: 'Inventory updated successfully from invoice' });
  });
});

// Get all invoices
app.get('/api/invoices', (req, res) => {
  const { status, startDate, endDate, supplierId, limit = 100 } = req.query;
  
  let query = `SELECT id, filename, original_name, processed_at, status, supplier_id, total_amount FROM invoices WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (status) {
    query += ` AND status = ?`;
    params.push(status);
  }

  if (supplierId) {
    query += ` AND supplier_id = ?`;
    params.push(supplierId);
  }

  if (startDate) {
    query += ` AND DATE(processed_at) >= ?`;
    params.push(startDate);
  }

  if (endDate) {
    query += ` AND DATE(processed_at) <= ?`;
    params.push(endDate);
  }

  query += ` ORDER BY processed_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get invoice details
app.get('/api/invoices/:id', (req, res) => {
  const id = req.params.id;
  db.get(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!row) {
      return res.status(404).json({ error: 'Invoice not found' });
    }
    res.json(row);
  });
});

// Download invoice file
app.get('/api/invoices/:id/download', (req, res) => {
  const id = req.params.id;
  db.get(`SELECT file_path, original_name FROM invoices WHERE id = ?`, [id], (err, invoice) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!invoice || !invoice.file_path) {
      return res.status(404).json({ error: 'Invoice file not found' });
    }
    if (!fs.existsSync(invoice.file_path)) {
      return res.status(404).json({ error: 'Invoice file no longer exists on server' });
    }
    res.download(invoice.file_path, invoice.original_name || invoice.file_path);
  });
});

// Delete invoice
app.delete('/api/invoices/:id', (req, res) => {
  const id = req.params.id;
  db.get(`SELECT file_path FROM invoices WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, invoice) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice not found' });
    }

    db.run(`DELETE FROM invoices WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Delete file if it exists
      if (invoice.file_path && fs.existsSync(invoice.file_path)) {
        try {
          fs.unlinkSync(invoice.file_path);
        } catch (fileErr) {
          console.error('Error deleting invoice file:', fileErr);
        }
      }

      res.json({ message: 'Invoice deleted successfully' });
    });
  });
});

// Update invoice status
app.put('/api/invoices/:id/status', (req, res) => {
  const id = req.params.id;
  const { status } = req.body;

  if (!['pending', 'confirmed', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be pending, confirmed, or rejected' });
  }

  db.run(`UPDATE invoices SET status = ? WHERE id = ?`, [status, id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Invoice not found' });
    }
    res.json({ message: 'Invoice status updated successfully' });
  });
});
} // end __SKIP_INVOICES

// ==================== AUTHENTICATION API ====================
// auth routes are mounted earlier (right after tenantMembership) so /api/auth/login is not caught by stock/menu requireTenant

// [Legacy auth routes removed — now in routes/auth.js]
const __SKIP_AUTH = true; if (!__SKIP_AUTH) {
app.post('/api/auth/register', authLimiter, async (req, res) => {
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

app.post('/api/auth/login', authLimiter, (req, res) => {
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

    // Get tenant information for this user
    db.all(`SELECT t.*, tu.role as tenant_role, tu.is_owner 
            FROM tenant_users tu 
            INNER JOIN tenants t ON tu.tenant_id = t.id 
            WHERE tu.user_id = ?`, 
      [user.id], 
      (err, userTenants) => {
        if (err) {
          console.error('Error fetching user tenants:', err);
          userTenants = [];
        }

        // Determine the user's primary tenant
        const primaryTenant = (userTenants || []).find(t => t.is_owner) || (userTenants || [])[0] || null;

        // Check if the tenant is suspended/cancelled and block login
        if (primaryTenant && (primaryTenant.subscription_status === 'suspended' || primaryTenant.subscription_status === 'cancelled')) {
          return res.status(403).json({
            error: 'Account suspended',
            message: `Your account is ${primaryTenant.subscription_status}. Please contact support to restore access.`,
            subscription_status: primaryTenant.subscription_status,
            tenant_id: primaryTenant.id,
            tenant_name: primaryTenant.name
          });
        }

        // Include tenant_id in JWT so subsequent requests can resolve tenant context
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

        // Get effective permissions to include in response
        getUserPermissions(user.id, user.role, (err, permissions) => {
          const permKeys = (permissions || []).map(p => p.key);

          // Parse JSON fields for tenants
          const tenants = (userTenants || []).map(t => {
            if (t.branding_json) {
              try { t.branding = JSON.parse(t.branding_json); } catch (e) { t.branding = {}; }
            }
            if (t.settings_json) {
              try { t.settings = JSON.parse(t.settings_json); } catch (e) { t.settings = {}; }
            }
            return t;
          });

          res.json({
            token,
            user: {
              id: user.id,
              username: user.username,
              email: user.email,
              role: user.role,
              permissions: permKeys,
              tenants: tenants,
              tenant_id: primaryTenant ? primaryTenant.id : null,
              subscription_status: primaryTenant ? primaryTenant.subscription_status : null
            }
          });
        });
      });
    });
});

// Get current user
app.get('/api/auth/me', authenticateToken, (req, res) => {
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

      // Include effective permissions
      getUserPermissions(user.id, user.role, (err, permissions) => {
        if (err) permissions = [];
        res.json({
          ...user,
          permissions: permissions.map(p => p.key),
          tenant_id: tenantInfo ? tenantInfo.tenant_id : null,
          tenant_name: tenantInfo ? tenantInfo.tenant_name : null,
          subscription_status: tenantInfo ? tenantInfo.subscription_status : null,
          plan: tenantInfo ? tenantInfo.plan : null
        });
      });
    });
  });
});

// Change password
app.put('/api/auth/change-password', authenticateToken, async (req, res) => {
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
      db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id)
              VALUES (?, ?, ?, ?)`,
        [req.user.id, 'change_password', 'Password changed', req.tenantId]);

      res.json({ message: 'Password changed successfully' });
    });
  });
});
} // end __SKIP_AUTH

// ==================== USER MANAGEMENT API ====================

// Helper: resolve tenant ID from request context or fall back to user's own membership.
// Allows global admins (whose JWT may not carry tenant_id) to manage their tenant.
function resolveTenantId(req, db, cb) {
  if (req.tenantId != null) return cb(null, req.tenantId);
  db.get(
    `SELECT tenant_id FROM tenant_users WHERE user_id = ? ORDER BY is_owner DESC, id ASC LIMIT 1`,
    [req.user.id],
    (err, row) => {
      if (err || !row) return cb(new Error('Tenant context required'));
      cb(null, row.tenant_id);
    }
  );
}

// Get all users (tenant-scoped: users linked to this tenant)
app.get('/api/users', authenticateToken, requirePermission('users.manage'), (req, res) => {
  resolveTenantId(req, db, (err, tenantId) => {
    if (err) return res.status(400).json({ error: err.message });
    db.all(
      `SELECT DISTINCT u.id, u.username, u.email, u.role, u.is_active, u.created_at, u.last_login,
              u.pin_enabled, u.pin_set_at,
              u.position, u.employee_id, u.hire_date, u.hourly_rate
       FROM users u
       INNER JOIN tenant_users tu ON u.id = tu.user_id AND tu.tenant_id = ?
       ORDER BY u.created_at DESC`,
      [tenantId],
      (err2, rows) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json(rows);
      }
    );
  });
});

// Create user (staff) for current tenant — must not use /api/auth/register (that omits tenant_id / tenant_users)
app.post('/api/users', authenticateToken, requirePermission('users.manage'), async (req, res) => {
  const { username, email, password, role, is_active } = req.body;

  resolveTenantId(req, db, (tenantErr, tenantId) => {
    if (tenantErr) return res.status(400).json({ error: tenantErr.message });
    doCreate(tenantId);
  });

  function doCreate(tenantId) {
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    db.get(`SELECT id FROM users WHERE username = ? OR (email IS NOT NULL AND email != '' AND email = ?)`, [username, email || ''], async (err, existing) => {
      if (err) return res.status(500).json({ error: err.message });
      if (existing) return res.status(400).json({ error: 'Username or email already exists' });

      let passwordHash;
      try {
        passwordHash = await bcrypt.hash(password, 10);
      } catch (e) {
        return res.status(500).json({ error: 'Could not hash password' });
      }

      const active = is_active !== undefined ? (is_active ? 1 : 0) : 1;
      const roleVal = role || 'cashier';

      db.run(
        `INSERT INTO users (username, email, password_hash, role, is_active, tenant_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [username, email || null, passwordHash, roleVal, active, tenantId],
        function(insertErr) {
          if (insertErr) return res.status(500).json({ error: insertErr.message });
          const newUserId = this.lastID;

          db.run(
            `INSERT INTO tenant_users (tenant_id, user_id, role, is_owner) VALUES (?, ?, ?, 0)`,
            [tenantId, newUserId, roleVal],
            (tuErr) => {
              if (tuErr) console.error('tenant_users insert failed:', tuErr.message);
              db.run(
                `INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
                [req.user.id, 'user_created', `Created user ${username}`, tenantId],
                () => {}
              );
              res.status(201).json({ id: newUserId, message: 'User created successfully' });
            }
          );
        }
      );
    });
  }
});

// Get single user (must belong to current tenant)
app.get('/api/users/:id', authenticateToken, requirePermission('users.manage'), (req, res) => {
  const id = req.params.id;
  resolveTenantId(req, db, (err, tenantId) => {
    if (err) return res.status(400).json({ error: err.message });
    db.get(
      `SELECT u.id, u.username, u.email, u.role, u.is_active, u.created_at, u.last_login,
              u.position, u.employee_id, u.hire_date, u.hourly_rate
       FROM users u
       INNER JOIN tenant_users tu ON u.id = tu.user_id AND tu.tenant_id = ?
       WHERE u.id = ?`,
      [tenantId, id],
      (err2, row) => {
        if (err2) return res.status(500).json({ error: err2.message });
        if (!row) return res.status(404).json({ error: 'User not found' });
        res.json(row);
      }
    );
  });
});

// Update user
app.put('/api/users/:id', authenticateToken, requirePermission('users.manage'), (req, res) => {
  const id = req.params.id;
  const { username, email, role, is_active, position, employee_id, hire_date, hourly_rate } = req.body;

  resolveTenantId(req, db, (err, tenantId) => {
    if (err) return res.status(400).json({ error: err.message });

    db.run(
      `UPDATE users SET username = ?, email = ?, role = ?, is_active = ?,
       position = ?, employee_id = ?, hire_date = ?, hourly_rate = ?
       WHERE id = ? AND id IN (SELECT user_id FROM tenant_users WHERE tenant_id = ?)`,
      [username, email, role, is_active !== undefined ? is_active : 1,
       position ?? null, employee_id ?? null, hire_date ?? null, hourly_rate ?? null,
       id, tenantId],
      function(err2) {
        if (err2) return res.status(500).json({ error: err2.message });
        if (this.changes === 0) return res.status(404).json({ error: 'User not found' });

        db.run(`UPDATE tenant_users SET role = ? WHERE user_id = ? AND tenant_id = ?`, [role, id, tenantId], () => {});
        db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
          [req.user.id, 'update_user', `Updated user ${id}`, tenantId]);

        res.json({ message: 'User updated successfully' });
      }
    );
  });
});

// Delete user
app.delete('/api/users/:id', authenticateToken, requirePermission('users.manage'), (req, res) => {
  const id = req.params.id;

  if (parseInt(id) === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete your own account' });
  }

  db.run(
    `DELETE FROM tenant_users WHERE user_id = ? AND tenant_id = ?`,
    [id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'User not found' });
      }
      // Remove user row only if no other tenant memberships (optional cleanup)
      db.get(`SELECT COUNT(*) as c FROM tenant_users WHERE user_id = ?`, [id], (e2, row) => {
        if (!e2 && row && row.c === 0) {
          db.run(`DELETE FROM users WHERE id = ?`, [id]);
        }
      });

      db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id)
            VALUES (?, ?, ?, ?)`,
      [req.user.id, 'delete_user', `Removed user ${id} from tenant`, req.tenantId]);

      res.json({ message: 'User removed from tenant successfully' });
    }
  );
});

// Get user activity logs
app.get('/api/users/:id/activity', authenticateToken, requirePermission('users.manage'), (req, res) => {
  const id = req.params.id;
  db.all(`SELECT * FROM user_activity WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 100`, [id, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// ==================== PERMISSIONS & ROLES API ====================

// Get all permissions
app.get('/api/permissions', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM permissions ORDER BY module, name`, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Shared system roles: tenant_id IS NULL and is_system=1. Custom roles: tenant_id = current tenant.
const roleAccessibleSql = `id = ? AND ((is_system = 1 AND tenant_id IS NULL) OR tenant_id = ?)`;

// Get all roles
app.get('/api/roles', authenticateToken, (req, res) => {
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }
  db.all(
    `SELECT * FROM roles WHERE (is_system = 1 AND tenant_id IS NULL) OR tenant_id = ? ORDER BY is_system DESC, name`,
    [req.tenantId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// Get single role with its permissions
app.get('/api/roles/:id', authenticateToken, (req, res) => {
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }
  db.get(`SELECT * FROM roles WHERE ${roleAccessibleSql}`, [req.params.id, req.tenantId], (err, role) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    db.all(`
      SELECT p.* FROM permissions p
      INNER JOIN role_permissions rp ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `, [role.id], (err, perms) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...role, permissions: perms || [], permission_keys: (perms || []).map(p => p.key) });
    });
  });
});

// Create custom role
app.post('/api/roles', authenticateToken, requirePermission('roles.manage'), (req, res) => {
  const { name, description, permission_keys } = req.body;
  if (!name) return res.status(400).json({ error: 'Role name is required' });
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }

  db.run(`INSERT INTO roles (name, description, is_system, tenant_id) VALUES (?, ?, 0, ?)`, [name, description || '', req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    const roleId = this.lastID;

    if (permission_keys && permission_keys.length > 0) {
      db.all(`SELECT id, key FROM permissions WHERE key IN (${permission_keys.map(() => '?').join(',')})`, permission_keys, (err, perms) => {
        if (!err && perms) {
          const stmt = db.prepare(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`);
          perms.forEach(p => stmt.run([roleId, p.id]));
          stmt.finalize();
        }
        res.json({ id: roleId, name, description, is_system: 0 });
      });
    } else {
      res.json({ id: roleId, name, description, is_system: 0 });
    }
  });
});

// Update role
app.put('/api/roles/:id', authenticateToken, requirePermission('roles.manage'), (req, res) => {
  const { name, description } = req.body;
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }
  db.get(`SELECT * FROM roles WHERE ${roleAccessibleSql}`, [req.params.id, req.tenantId], (err, role) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    // Don't allow renaming system roles
    const newName = role.is_system ? role.name : (name || role.name);
    db.run(`UPDATE roles SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newName, description !== undefined ? description : role.description, role.id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ...role, name: newName, description: description !== undefined ? description : role.description });
      });
  });
});

// Delete custom role
app.delete('/api/roles/:id', authenticateToken, requirePermission('roles.manage'), (req, res) => {
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }
  db.get(`SELECT * FROM roles WHERE ${roleAccessibleSql}`, [req.params.id, req.tenantId], (err, role) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!role) return res.status(404).json({ error: 'Role not found' });
    if (role.is_system) return res.status(400).json({ error: 'Cannot delete system roles' });

    db.run(`DELETE FROM roles WHERE id = ? AND tenant_id = ?`, [role.id, req.tenantId], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      db.run(`DELETE FROM role_permissions WHERE role_id = ?`, [role.id]);
      res.json({ success: true });
    });
  });
});

// Get role permissions
app.get('/api/roles/:id/permissions', authenticateToken, (req, res) => {
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }
  db.get(`SELECT id FROM roles WHERE ${roleAccessibleSql}`, [req.params.id, req.tenantId], (err, role) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!role) return res.status(404).json({ error: 'Role not found' });
    db.all(`
    SELECT p.* FROM permissions p
    INNER JOIN role_permissions rp ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `, [req.params.id], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    });
  });
});

// Update role permissions (replace all)
app.put('/api/roles/:id/permissions', authenticateToken, requirePermission('roles.manage'), (req, res) => {
  const { permission_keys } = req.body;
  const roleId = req.params.id;
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }

  db.get(`SELECT * FROM roles WHERE ${roleAccessibleSql}`, [roleId, req.tenantId], (err, role) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    // Clear existing
    db.run(`DELETE FROM role_permissions WHERE role_id = ?`, [roleId], (err) => {
      if (err) return res.status(500).json({ error: err.message });

      if (!permission_keys || permission_keys.length === 0) {
        return res.json({ success: true, permissions: [] });
      }

      db.all(`SELECT id, key FROM permissions WHERE key IN (${permission_keys.map(() => '?').join(',')})`, permission_keys, (err, perms) => {
        if (err) return res.status(500).json({ error: err.message });
        const stmt = db.prepare(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`);
        (perms || []).forEach(p => stmt.run([roleId, p.id]));
        stmt.finalize();
        res.json({ success: true, permissions: perms });
      });
    });
  });
});

// Get user-level permission overrides
app.get('/api/users/:id/permissions', authenticateToken, requirePermission('users.manage'), (req, res) => {
  const userId = req.params.id;
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }

  db.get(
    `SELECT u.id, u.username, u.role, u.role_id
     FROM users u
     INNER JOIN tenant_users tu ON u.id = tu.user_id AND tu.tenant_id = ?
     WHERE u.id = ?`,
    [req.tenantId, userId],
    (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Get user overrides
    db.all(`
      SELECT p.key, p.name, p.module, up.grant_type
      FROM user_permissions up
      INNER JOIN permissions p ON up.permission_id = p.id
      WHERE up.user_id = ?
    `, [userId], (err, overrides) => {
      if (err) return res.status(500).json({ error: err.message });

      // Get effective permissions
      getUserPermissions(userId, user.role, (err, effective) => {
        if (err) return res.status(500).json({ error: err.message });

        res.json({
          user_id: userId,
          username: user.username,
          role: user.role,
          overrides: overrides || [],
          effective_permissions: effective
        });
      });
    });
  });
});

// Update user-level permission overrides
app.put('/api/users/:id/permissions', authenticateToken, requirePermission('users.manage'), (req, res) => {
  const userId = req.params.id;
  const { overrides } = req.body; // [{ key: 'pos.access', grant_type: 'grant'|'deny' }, ...]
  if (req.tenantId == null) {
    return res.status(400).json({ error: 'Tenant context required' });
  }

  db.get(
    `SELECT u.id FROM users u
     INNER JOIN tenant_users tu ON u.id = tu.user_id AND tu.tenant_id = ?
     WHERE u.id = ?`,
    [req.tenantId, userId],
    (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Clear existing overrides
    db.run(`DELETE FROM user_permissions WHERE user_id = ?`, [userId], (err) => {
      if (err) return res.status(500).json({ error: err.message });

      if (!overrides || overrides.length === 0) {
        return res.json({ success: true, overrides: [] });
      }

      const keys = overrides.map(o => o.key);
      db.all(`SELECT id, key FROM permissions WHERE key IN (${keys.map(() => '?').join(',')})`, keys, (err, perms) => {
        if (err) return res.status(500).json({ error: err.message });

        const permMap = {};
        (perms || []).forEach(p => { permMap[p.key] = p.id; });

        const stmt = db.prepare(`INSERT OR IGNORE INTO user_permissions (user_id, permission_id, grant_type) VALUES (?, ?, ?)`);
        overrides.forEach(o => {
          if (permMap[o.key]) {
            stmt.run([userId, permMap[o.key], o.grant_type]);
          }
        });
        stmt.finalize();

        res.json({ success: true, overrides });
      });
    });
  });
});

// Get current user's effective permissions
app.get('/api/auth/permissions', authenticateToken, (req, res) => {
  getUserPermissions(req.user.id, req.user.role, (err, permissions) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(permissions);
  });
});

// ==================== SETTINGS API ====================

// Get all settings
app.get('/api/settings', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM restaurant_settings ORDER BY key`, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    // Return as key-value object
    const settings = {};
    (rows || []).forEach(r => { settings[r.key] = r.value; });
    res.json(settings);
  });
});

// Update settings (batch)
app.put('/api/settings', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const updates = req.body; // { key: value, key: value, ... }

  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ error: 'Invalid settings data' });
  }

  const stmt = db.prepare(`INSERT OR REPLACE INTO restaurant_settings (key, value, updated_at, tenant_id) VALUES (?, ?, CURRENT_TIMESTAMP, ?)`);
  Object.entries(updates).forEach(([key, value]) => {
    stmt.run([key, String(value), req.tenantId]);
  });
  stmt.finalize();

  res.json({ success: true });
});

// ==================== RECEIPT GENERATION ====================

// Generate receipt PDF
app.get('/api/orders/:id/receipt', (req, res) => {
  const orderId = req.params.id;

  // Get order details
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Get order items
    db.all(`SELECT oi.*, mi.name as menu_item_name
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE oi.order_id = ? AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, items) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      // Get modifiers for each item
      const itemsWithModifiers = items.map(item => {
        return new Promise((resolve) => {
          db.all(`SELECT m.name FROM modifiers m
                  INNER JOIN order_item_modifiers oim ON m.id = oim.modifier_id
                  WHERE oim.order_item_id = ?`, [item.id], (err, modifiers) => {
            resolve({ ...item, modifiers: modifiers || [] });
          });
        });
      });

      Promise.all(itemsWithModifiers).then(itemsData => {
        // Generate PDF
        const doc = new PDFDocument({ margin: 50 });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=receipt-${order.order_number}.pdf`);
        doc.pipe(res);

        // Header
        doc.fontSize(20).text('TKawa Restaurant', { align: 'center' });
        doc.moveDown();
        doc.fontSize(12).text('123 Restaurant Street', { align: 'center' });
        doc.text('City, State 12345 | Phone: (555) 123-4567', { align: 'center' });
        doc.moveDown(2);

        // Order Info
        doc.fontSize(14).text('RECEIPT', { align: 'center' });
        doc.moveDown();
        doc.fontSize(10);
        doc.text(`Order Number: ${order.order_number}`, { align: 'left' });
        doc.text(`Date: ${new Date(order.created_at).toLocaleString()}`, { align: 'left' });
        if (order.customer_name) {
          doc.text(`Customer: ${order.customer_name}`, { align: 'left' });
        }
        if (order.customer_phone) {
          doc.text(`Phone: ${order.customer_phone}`, { align: 'left' });
        }
        doc.moveDown();

        // Items
        doc.fontSize(12).text('Items:', { underline: true });
        doc.moveDown(0.5);
        
        itemsData.forEach((item) => {
          doc.fontSize(10);
          doc.text(`${item.quantity}x ${item.menu_item_name}`, { continued: false });
          if (item.modifiers.length > 0) {
            doc.fontSize(8).fillColor('gray');
            doc.text(`  ${item.modifiers.map(m => m.name).join(', ')}`, { indent: 20 });
            doc.fillColor('black');
          }
          doc.text(`$${(parseFloat(item.price) * item.quantity).toFixed(2)}`, { align: 'right' });
          doc.moveDown(0.3);
        });

        doc.moveDown();
        doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
        doc.moveDown();

        // Financial breakdown
        doc.fontSize(10);
        const subtotal = order.subtotal || order.total_amount;
        doc.text(`Subtotal: $${parseFloat(subtotal).toFixed(2)}`, { align: 'right' });
        
        if (order.discount_amount && parseFloat(order.discount_amount) > 0) {
          doc.text(`Discount: -$${parseFloat(order.discount_amount).toFixed(2)}`, { align: 'right' });
        }
        
        if (order.tax_amount && parseFloat(order.tax_amount) > 0) {
          const taxLabel = order.tax_inclusive ? 'Tax (included)' : 'Tax';
          doc.text(`${taxLabel}: $${parseFloat(order.tax_amount).toFixed(2)}`, { align: 'right' });
        }
        
        if (order.service_charge && parseFloat(order.service_charge) > 0) {
          doc.text(`Service Charge: $${parseFloat(order.service_charge).toFixed(2)}`, { align: 'right' });
        }
        
        if (order.tip_amount && parseFloat(order.tip_amount) > 0) {
          doc.text(`Tip: $${parseFloat(order.tip_amount).toFixed(2)}`, { align: 'right' });
        }
        
        doc.moveDown(0.5);
        doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
        doc.moveDown(0.5);
        
        // Grand Total
        doc.fontSize(12).font('Helvetica-Bold');
        doc.text(`Total: $${parseFloat(order.total_amount).toFixed(2)}`, { align: 'right' });
        doc.font('Helvetica');
        doc.moveDown(2);

        // Footer
        doc.fontSize(8).fillColor('gray');
        doc.text('Thank you for your business!', { align: 'center' });
        doc.text(`Receipt generated on ${new Date().toLocaleString()}`, { align: 'center' });

        doc.end();
      });
    });
  });
});

// Send receipt via email (placeholder - requires email service)
app.post('/api/orders/:id/send-receipt', (req, res) => {
  const orderId = req.params.id;
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email address is required' });
  }

  // TODO: Implement email sending with nodemailer
  res.json({ message: 'Receipt email sent successfully (email service not configured)' });
});

// ==================== PAYMENT PROCESSING (Extracted to routes/payments.js) ====================
const __SKIP_PAYMENTS = true; if (!__SKIP_PAYMENTS) {

// Process payment
app.post('/api/orders/:id/payment', (req, res) => {
  const orderId = req.params.id;
  const { payments } = req.body; // Array of { payment_method, amount }

  if (!payments || !Array.isArray(payments) || payments.length === 0) {
    return res.status(400).json({ error: 'Payments array is required' });
  }

  // Get order total
  db.get(`SELECT total_amount FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const totalPaid = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
    const changeAmount = totalPaid - parseFloat(order.total_amount);

    if (changeAmount < 0) {
      return res.status(400).json({ error: 'Insufficient payment amount' });
    }

    // Create payment records
    const paymentPromises = payments.map(payment => {
      return new Promise((resolve, reject) => {
        db.run(`INSERT INTO payments (order_id, payment_method, amount, status, change_amount, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          [orderId, payment.payment_method, payment.amount, 'completed', changeAmount, req.tenantId],
          function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
          }
        );
      });
    });

    Promise.all(paymentPromises).then(() => {
      // Update order status to completed
      db.run(`UPDATE orders SET status = 'completed' WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], () => {
        // Release table if dine-in order
        db.get(`SELECT table_id, order_type FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
          if (!err && order && order.table_id && order.order_type === 'dine_in') {
            db.run(`UPDATE restaurant_tables SET status = 'cleaning', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [order.table_id, req.tenantId]);
            db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND order_id = ? AND closed_at IS NULL AND tenant_id = ?`, [order.table_id, orderId, req.tenantId]);
            emitUpdate('tables:updated', null);
          }
        });

        emitUpdate('order:payment-processed', { orderId, totalPaid, changeAmount });
        emitUpdate('orders:updated', null);

        res.json({
          message: 'Payment processed successfully',
          total_paid: totalPaid,
          change_amount: changeAmount
        });
      });
    }).catch(err => {
      res.status(500).json({ error: err.message });
    });
  });
});

// Get payment history for an order
app.get('/api/orders/:id/payments', (req, res) => {
  const orderId = req.params.id;

  db.all(`SELECT * FROM payments WHERE order_id = ? AND tenant_id = ? ORDER BY created_at DESC`, [orderId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get all payments
app.get('/api/payments', (req, res) => {
  const { startDate, endDate, method } = req.query;
  let query = `SELECT p.*, o.order_number, o.total_amount as order_total
               FROM payments p
               INNER JOIN orders o ON p.order_id = o.id
               WHERE p.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(p.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(p.created_at) <= ?`;
    params.push(endDate);
  }
  if (method) {
    query += ` AND p.payment_method = ?`;
    params.push(method);
  }

  query += ` ORDER BY p.created_at DESC LIMIT 100`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// ==================== DISCOUNTS API ====================

// Get all discounts
app.get('/api/discounts', authenticateToken, (req, res) => {
  const { active_only } = req.query;
  let query = `SELECT d.*, u.username as created_by_name 
               FROM discounts d 
               LEFT JOIN users u ON d.created_by = u.id 
               WHERE d.tenant_id = ?`;
  const params = [req.tenantId];

  if (active_only === 'true') {
    query += ` AND d.is_active = 1 AND (d.start_date IS NULL OR d.start_date <= CURRENT_TIMESTAMP) AND (d.end_date IS NULL OR d.end_date >= CURRENT_TIMESTAMP)`;
  }

  query += ` ORDER BY d.created_at DESC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get single discount
app.get('/api/discounts/:id', authenticateToken, (req, res) => {
  db.get(`SELECT d.*, u.username as created_by_name 
          FROM discounts d 
          LEFT JOIN users u ON d.created_by = u.id 
          WHERE d.id = ? AND d.tenant_id = ?`, [req.params.id, req.tenantId], (err, discount) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!discount) {
      return res.status(404).json({ error: 'Discount not found' });
    }
    res.json(discount);
  });
});

// Create discount
app.post('/api/discounts', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  const { name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, start_date, end_date } = req.body;
  const userId = req.user?.id;

  if (!name || !type || value === undefined) {
    return res.status(400).json({ error: 'Name, type, and value are required' });
  }

  if (type !== 'percentage' && type !== 'fixed') {
    return res.status(400).json({ error: 'Type must be "percentage" or "fixed"' });
  }

  db.run(`INSERT INTO discounts (name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, start_date, end_date, created_by, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, code || null, type, value, applies_to || 'order', min_order_amount || 0, max_discount_amount || null, is_active !== undefined ? is_active : 1, start_date || null, end_date || null, userId, req.tenantId],
    function(err) {
      if (err) {
        if (err.message.includes('UNIQUE constraint')) {
          return res.status(400).json({ error: 'Discount code already exists' });
        }
        return res.status(500).json({ error: err.message });
      }

      // Log activity
      db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
        [userId, 'discount_created', `Created discount: ${name}`, req.tenantId]);

      res.status(201).json({ id: this.lastID, message: 'Discount created successfully' });
    }
  );
});

// Update discount
app.put('/api/discounts/:id', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  const { name, code, type, value, applies_to, min_order_amount, max_discount_amount, is_active, start_date, end_date } = req.body;

  db.get(`SELECT * FROM discounts WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, discount) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!discount) return res.status(404).json({ error: 'Discount not found' });

    db.run(`UPDATE discounts 
            SET name = ?, code = ?, type = ?, value = ?, applies_to = ?, min_order_amount = ?, max_discount_amount = ?, is_active = ?, start_date = ?, end_date = ?
            WHERE id = ? AND tenant_id = ?`,
      [name || discount.name, code !== undefined ? code : discount.code, type || discount.type, value !== undefined ? value : discount.value, applies_to || discount.applies_to, min_order_amount !== undefined ? min_order_amount : discount.min_order_amount, max_discount_amount !== undefined ? max_discount_amount : discount.max_discount_amount, is_active !== undefined ? is_active : discount.is_active, start_date !== undefined ? start_date : discount.start_date, end_date !== undefined ? end_date : discount.end_date, req.params.id, req.tenantId],
      function(err) {
        if (err) {
          if (err.message.includes('UNIQUE constraint')) {
            return res.status(400).json({ error: 'Discount code already exists' });
          }
          return res.status(500).json({ error: err.message });
        }

        // Log activity
        db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
          [req.user?.id, 'discount_updated', `Updated discount: ${name || discount.name}`, req.tenantId]);

        res.json({ message: 'Discount updated successfully' });
      }
    );
  });
});

// Delete discount
app.delete('/api/discounts/:id', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  db.run(`DELETE FROM discounts WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Discount not found' });
    }

    // Log activity
    db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
      [req.user?.id, 'discount_deleted', `Deleted discount ID: ${req.params.id}`, req.tenantId]);

    res.json({ message: 'Discount deleted successfully' });
  });
});

// ==================== REFUNDS API ====================

// Process refund
app.post('/api/orders/:id/refund', authenticateToken, requirePermission('pos.refund'), (req, res) => {
  const orderId = req.params.id;
  const { refund_type, items, reason, payment_method } = req.body;
  const userId = req.user?.id;

  if (!refund_type || !reason) {
    return res.status(400).json({ error: 'Refund type and reason are required' });
  }

  if (refund_type !== 'full' && refund_type !== 'partial') {
    return res.status(400).json({ error: 'Refund type must be "full" or "partial"' });
  }

  if (refund_type === 'partial' && (!items || items.length === 0)) {
    return res.status(400).json({ error: 'Items are required for partial refund' });
  }

  // Get order
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status !== 'completed') {
      return res.status(400).json({ error: 'Can only refund completed orders' });
    }

    let refundAmount = 0;
    let itemsToRefund = [];

    if (refund_type === 'full') {
      refundAmount = parseFloat(order.total_amount);
      // Get all order items
      db.all(`SELECT * FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, allItems) => {
        if (err) return res.status(500).json({ error: err.message });
        itemsToRefund = allItems.map(item => ({ order_item_id: item.id, quantity: item.quantity, amount: item.price * item.quantity }));
        processRefund();
      });
    } else {
      // Partial refund - calculate from selected items
      const itemIds = items.map(i => i.order_item_id);
      db.all(`SELECT * FROM order_items WHERE id IN (${itemIds.map(() => '?').join(',')}) AND order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [...itemIds, orderId, req.tenantId], (err, selectedItems) => {
        if (err) return res.status(500).json({ error: err.message });
        
        items.forEach(item => {
          const orderItem = selectedItems.find(oi => oi.id === item.order_item_id);
          if (orderItem) {
            const qty = Math.min(item.quantity || orderItem.quantity, orderItem.quantity);
            const amount = (orderItem.price * qty);
            itemsToRefund.push({ order_item_id: orderItem.id, quantity: qty, amount });
            refundAmount += amount;
          }
        });
        processRefund();
      });
    }

    function processRefund() {
      // Create refund record
      db.run(`INSERT INTO refunds (order_id, refund_type, amount, reason, payment_method, processed_by, tenant_id)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, refund_type, refundAmount, reason, payment_method || 'original', userId, req.tenantId],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          const refundId = this.lastID;

          // Create refund_items records
          const stmt = db.prepare(`INSERT INTO refund_items (refund_id, order_item_id, quantity, amount, tenant_id) VALUES (?, ?, ?, ?, ?)`);
          itemsToRefund.forEach(item => {
            stmt.run([refundId, item.order_item_id, item.quantity, item.amount, req.tenantId]);
          });
          stmt.finalize();

          // Reverse stock for refunded items
          itemsToRefund.forEach(refundItem => {
            db.get(`SELECT oi.menu_item_id, oi.quantity FROM order_items oi WHERE oi.id = ? AND oi.tenant_id = ?`, [refundItem.order_item_id, req.tenantId], (err, orderItem) => {
              if (err || !orderItem) return;

              db.all(`SELECT s.id as stock_id, mii.quantity_required
                      FROM stock s
                      INNER JOIN menu_item_ingredients mii ON s.id = mii.stock_id
                      WHERE mii.menu_item_id = ? AND s.tenant_id = ?`, [orderItem.menu_item_id, req.tenantId], (err, ingredients) => {
                if (!err && ingredients) {
                  ingredients.forEach(ing => {
                    const restoreQty = ing.quantity_required * refundItem.quantity;
                    db.get(`SELECT quantity, cost_per_unit FROM stock WHERE id = ? AND tenant_id = ?`, [ing.stock_id, req.tenantId], (err, stockItem) => {
                      if (err || !stockItem) return;
                      const qBefore = stockItem.quantity;
                      const qAfter = qBefore + restoreQty;
                      db.run(`UPDATE stock SET quantity = quantity + ? WHERE id = ? AND tenant_id = ?`, [restoreQty, ing.stock_id, req.tenantId]);
                      db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, cost_at_transaction, notes, tenant_id)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [ing.stock_id, restoreQty, qBefore, qAfter, 'refund', orderId, stockItem.cost_per_unit || 0, `Refund for order ${order.order_number}`, req.tenantId]);
                    });
                  });
                }
              });
            });
          });

          // Update order status if full refund
          if (refund_type === 'full') {
            db.run(`UPDATE orders SET status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId]);
          }

          // Log activity
          db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
            [userId, 'refund_processed', `Processed ${refund_type} refund of $${refundAmount.toFixed(2)} for order ${order.order_number}`, req.tenantId]);

          emitUpdate('orders:updated', null);
          res.json({ 
            message: 'Refund processed successfully', 
            refund_id: refundId,
            refund_amount: refundAmount,
            refund_type: refund_type
          });
        }
      );
    }
  });
});

// Get all refunds
app.get('/api/refunds', authenticateToken, requirePermission('pos.refund'), (req, res) => {
  const { startDate, endDate, order_id } = req.query;
  let query = `SELECT r.*, o.order_number, u.username as processed_by_name
               FROM refunds r
               INNER JOIN orders o ON r.order_id = o.id
               LEFT JOIN users u ON r.processed_by = u.id
               WHERE r.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(r.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(r.created_at) <= ?`;
    params.push(endDate);
  }
  if (order_id) {
    query += ` AND r.order_id = ?`;
    params.push(order_id);
  }

  query += ` ORDER BY r.created_at DESC LIMIT 100`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// Get refunds for specific order
app.get('/api/orders/:id/refunds', authenticateToken, (req, res) => {
  const orderId = req.params.id;

  db.all(`SELECT r.*, u.username as processed_by_name
          FROM refunds r
          LEFT JOIN users u ON r.processed_by = u.id
          WHERE r.order_id = ? AND r.tenant_id = ?
          ORDER BY r.created_at DESC`, [orderId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    // Get refund items for each refund
    const refundPromises = rows.map(refund => {
      return new Promise((resolve) => {
        db.all(`SELECT ri.*, oi.menu_item_id, mi.name as menu_item_name
                FROM refund_items ri
                INNER JOIN order_items oi ON ri.order_item_id = oi.id
                INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
                WHERE ri.refund_id = ? AND ri.tenant_id = ?`, [refund.id, req.tenantId], (err, items) => {
          resolve({ ...refund, items: items || [] });
        });
      });
    });

    Promise.all(refundPromises).then(refundsWithItems => {
      res.json(refundsWithItems);
    });
  });
});

// ==================== SHIFTS API ====================

// Open shift
app.post('/api/shifts/open', authenticateToken, (req, res) => {
  const { opening_float } = req.body;
  const userId = req.user?.id;

  if (opening_float === undefined || opening_float < 0) {
    return res.status(400).json({ error: 'Opening float amount is required and must be >= 0' });
  }

  // Check if user has an open shift
  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, existingShift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (existingShift) {
      return res.status(400).json({ error: 'You already have an open shift' });
    }

    db.run(`INSERT INTO shifts (user_id, opening_float, status, tenant_id) VALUES (?, ?, 'open', ?)`,
      [userId, opening_float, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        db.get(`SELECT * FROM shifts WHERE id = ?`, [this.lastID], (err, shift) => {
          if (err) return res.status(500).json({ error: err.message });
          emitUpdate('shift:opened', shift);
          res.status(201).json(shift);
        });
      }
    );
  });
});

// Close shift
app.post('/api/shifts/close', authenticateToken, (req, res) => {
  const { closing_cash, notes } = req.body;
  const userId = req.user?.id;

  if (closing_cash === undefined || closing_cash < 0) {
    return res.status(400).json({ error: 'Closing cash amount is required and must be >= 0' });
  }

  // Get current open shift
  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) return res.status(404).json({ error: 'No open shift found' });

    // Calculate expected cash: opening_float + cash payments - cash out movements
    db.all(`SELECT p.amount FROM payments p
            INNER JOIN orders o ON p.order_id = o.id
            WHERE p.payment_method = 'cash' 
            AND p.created_at >= ? 
            AND o.status = 'completed'
            AND p.tenant_id = ?`, [shift.opened_at, req.tenantId], (err, cashPayments) => {
      if (err) return res.status(500).json({ error: err.message });

      const totalCashPayments = (cashPayments || []).reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);

      db.all(`SELECT amount FROM cash_movements 
              WHERE shift_id = ? AND type IN ('cash_out', 'tip_out', 'petty_cash')`, [shift.id], (err, cashOuts) => {
        if (err) return res.status(500).json({ error: err.message });

        const totalCashOuts = (cashOuts || []).reduce((sum, m) => sum + parseFloat(m.amount || 0), 0);
        const expectedCash = shift.opening_float + totalCashPayments - totalCashOuts;
        const cashDifference = parseFloat(closing_cash) - expectedCash;

        db.run(`UPDATE shifts 
                SET closed_at = CURRENT_TIMESTAMP, 
                    closing_cash = ?, 
                    expected_cash = ?, 
                    cash_difference = ?, 
                    notes = ?, 
                    status = 'closed' 
                WHERE id = ?`,
          [closing_cash, expectedCash, cashDifference, notes || null, shift.id],
          function(err) {
            if (err) return res.status(500).json({ error: err.message });

            db.get(`SELECT * FROM shifts WHERE id = ?`, [shift.id], (err, closedShift) => {
              if (err) return res.status(500).json({ error: err.message });
              emitUpdate('shift:closed', closedShift);
              res.json(closedShift);
            });
          }
        );
      });
    });
  });
});

// Get current open shift
app.get('/api/shifts/current', authenticateToken, (req, res) => {
  const userId = req.user?.id;

  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) {
      return res.json(null);
    }

    // Get cash movements
    db.all(`SELECT cm.*, u.username as user_name 
            FROM cash_movements cm
            LEFT JOIN users u ON cm.user_id = u.id
            WHERE cm.shift_id = ?
            ORDER BY cm.created_at DESC`, [shift.id], (err, movements) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...shift, movements: movements || [] });
    });
  });
});

// Record cash movement
app.post('/api/shifts/current/cash-movement', authenticateToken, (req, res) => {
  const { type, amount, reason } = req.body;
  const userId = req.user?.id;

  if (!type || !amount) {
    return res.status(400).json({ error: 'Type and amount are required' });
  }

  const validTypes = ['cash_in', 'cash_out', 'tip_out', 'petty_cash'];
  if (!validTypes.includes(type)) {
    return res.status(400).json({ error: `Type must be one of: ${validTypes.join(', ')}` });
  }

  // Get current open shift
  db.get(`SELECT * FROM shifts WHERE user_id = ? AND status = 'open' AND tenant_id = ?`, [userId, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) return res.status(404).json({ error: 'No open shift found' });

    db.run(`INSERT INTO cash_movements (shift_id, type, amount, reason, user_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [shift.id, type, amount, reason || null, userId, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        db.get(`SELECT cm.*, u.username as user_name 
                FROM cash_movements cm
                LEFT JOIN users u ON cm.user_id = u.id
                WHERE cm.id = ?`, [this.lastID], (err, movement) => {
          if (err) return res.status(500).json({ error: err.message });
          emitUpdate('shift:movement', movement);
          res.status(201).json(movement);
        });
      }
    );
  });
});

// Get shift report (X or Z report)
app.get('/api/shifts/:id/report', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { type } = req.query; // 'x' or 'z'

  db.get(`SELECT * FROM shifts WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, shift) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!shift) return res.status(404).json({ error: 'Shift not found' });

    // Get all orders during shift
    const startTime = shift.opened_at;
    const endTime = shift.closed_at || new Date().toISOString();

    db.all(`SELECT o.*, COUNT(oi.id) as item_count
            FROM orders o
            LEFT JOIN order_items oi ON o.id = oi.order_id AND oi.voided_at IS NULL
            WHERE o.created_at >= ? AND o.created_at <= ? AND o.tenant_id = ?
            GROUP BY o.id
            ORDER BY o.created_at`, [startTime, endTime, req.tenantId], (err, orders) => {
      if (err) return res.status(500).json({ error: err.message });

      // Get payments
      db.all(`SELECT p.*, o.order_number
              FROM payments p
              INNER JOIN orders o ON p.order_id = o.id
              WHERE p.created_at >= ? AND p.created_at <= ? AND p.tenant_id = ?`, [startTime, endTime, req.tenantId], (err, payments) => {
        if (err) return res.status(500).json({ error: err.message });

        // Get cash movements
        db.all(`SELECT * FROM cash_movements WHERE shift_id = ?`, [id], (err, movements) => {
          if (err) return res.status(500).json({ error: err.message });

          const totalSales = orders.reduce((sum, o) => sum + parseFloat(o.total_amount || 0), 0);
          const totalOrders = orders.length;
          const paymentsByMethod = {};
          (payments || []).forEach(p => {
            paymentsByMethod[p.payment_method] = (paymentsByMethod[p.payment_method] || 0) + parseFloat(p.amount || 0);
          });

          const report = {
            shift,
            summary: {
              total_sales: totalSales,
              total_orders: totalOrders,
              payments_by_method: paymentsByMethod,
              opening_float: shift.opening_float,
              expected_cash: shift.expected_cash,
              closing_cash: shift.closing_cash,
              cash_difference: shift.cash_difference
            },
            orders: orders || [],
            payments: payments || [],
            cash_movements: movements || []
          };

          // If Z report, close the shift if not already closed
          if (type === 'z' && shift.status === 'open') {
            // Note: This doesn't actually close the shift - user must call close endpoint
            report.note = 'Z report generated. Shift must be closed separately.';
          }

          res.json(report);
        });
      });
    });
  });
});

// Get shift history
app.get('/api/shifts', authenticateToken, (req, res) => {
  const { user_id, status, limit } = req.query;
  let query = `SELECT s.*, u.username as user_name 
               FROM shifts s
               LEFT JOIN users u ON s.user_id = u.id
               WHERE s.tenant_id = ?`;
  const params = [req.tenantId];

  if (user_id) {
    query += ` AND s.user_id = ?`;
    params.push(user_id);
  }
  if (status) {
    query += ` AND s.status = ?`;
    params.push(status);
  }

  query += ` ORDER BY s.opened_at DESC LIMIT ?`;
  params.push(parseInt(limit) || 50);

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});
} // end __SKIP_PAYMENTS

// ==================== CUSTOMER MANAGEMENT API (Extracted to routes/customers.js) ====================
const __SKIP_CUSTOMERS = true; if (!__SKIP_CUSTOMERS) {

// Get all customers
app.get('/api/customers', (req, res) => {
  const { search } = req.query;
  let query = `SELECT * FROM customers WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (search) {
    query += ` AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)`;
    const searchTerm = `%${search}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  query += ` ORDER BY name ASC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get single customer
app.get('/api/customers/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, customer) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // Get customer orders
    db.all(`SELECT * FROM orders WHERE customer_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 20`, [id, req.tenantId], (err, orders) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ ...customer, orders: orders || [] });
    });
  });
});

// Create customer
app.post('/api/customers', (req, res) => {
  const { name, phone, email, address } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO customers (name, phone, email, address, tenant_id)
          VALUES (?, ?, ?, ?, ?)`,
    [name, phone || null, email || null, address || null, req.tenantId],
    function(err) {
      if (err) {
        if (err.message.includes('UNIQUE constraint')) {
          return res.status(400).json({ error: 'Phone number already exists' });
        }
        return res.status(500).json({ error: err.message });
      }

      // Emit real-time update
      db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [this.lastID, req.tenantId], (err, customer) => {
        if (!err && customer) {
          emitUpdate('customer:created', customer);
        }
      });

      res.status(201).json({ id: this.lastID, message: 'Customer created successfully' });
    }
  );
});

// Update customer
app.put('/api/customers/:id', (req, res) => {
  const id = req.params.id;
  const { name, phone, email, address } = req.body;

  db.run(`UPDATE customers 
          SET name = ?, phone = ?, email = ?, address = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tenant_id = ?`,
    [name, phone, email, address, id, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Customer not found' });
      }

      // Emit real-time update
      db.get(`SELECT * FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, customer) => {
        if (!err && customer) {
          emitUpdate('customer:updated', customer);
        }
      });

      res.json({ message: 'Customer updated successfully' });
    }
  );
});

// Delete customer
app.delete('/api/customers/:id', (req, res) => {
  const id = req.params.id;

  db.run(`DELETE FROM customers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    emitUpdate('customer:deleted', { id });
    res.json({ message: 'Customer deleted successfully' });
  });
});

// Search customers
app.get('/api/customers/search/:query', (req, res) => {
  const query = req.params.query;
  const searchTerm = `%${query}%`;

  db.all(`SELECT * FROM customers 
          WHERE tenant_id = ? AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)
          ORDER BY name ASC
          LIMIT 20`,
    [req.tenantId, searchTerm, searchTerm, searchTerm],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    }
  );
});

// ==================== LOYALTY PROGRAM API ====================

// Get loyalty points for customer
app.get('/api/customers/:id/loyalty', (req, res) => {
  const customerId = req.params.id;

  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, points) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!points) {
      // Initialize loyalty account
      db.run(`INSERT INTO loyalty_points (customer_id, tenant_id) VALUES (?, ?)`, [customerId, req.tenantId], function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, newPoints) => {
          if (err) {
            return res.status(500).json({ error: err.message });
          }
          res.json(newPoints);
        });
      });
    } else {
      res.json(points);
    }
  });
});

// Get loyalty transaction history
app.get('/api/customers/:id/loyalty/transactions', (req, res) => {
  const customerId = req.params.id;

  db.all(`SELECT * FROM loyalty_transactions 
          WHERE customer_id = ? AND tenant_id = ?
          ORDER BY created_at DESC 
          LIMIT 50`, [customerId, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Earn points from order (called after order completion)
app.post('/api/customers/:id/loyalty/earn', (req, res) => {
  const customerId = req.params.id;
  const { orderId, amount, pointsRate } = req.body;

  const pointsToEarn = Math.floor((amount || 0) * (pointsRate || 0.1)); // Default 10% of order value

  if (pointsToEarn <= 0) {
    return res.json({ message: 'No points earned', points: 0 });
  }

  // Get or create loyalty account
  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, loyalty) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (!loyalty) {
      // Create loyalty account
      db.run(`INSERT INTO loyalty_points (customer_id, points_balance, total_points_earned, tenant_id)
              VALUES (?, ?, ?, ?)`,
        [customerId, pointsToEarn, pointsToEarn, req.tenantId],
        function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }
          // Log transaction
          db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?)`,
            [customerId, pointsToEarn, 'earned', orderId, `Points earned from order`, req.tenantId]);

          updateTier(customerId, pointsToEarn, req.tenantId);
          res.json({ points_earned: pointsToEarn, new_balance: pointsToEarn });
        }
      );
    } else {
      // Update points
      const newBalance = loyalty.points_balance + pointsToEarn;
      db.run(`UPDATE loyalty_points 
              SET points_balance = ?, total_points_earned = total_points_earned + ?, updated_at = CURRENT_TIMESTAMP
              WHERE customer_id = ? AND tenant_id = ?`,
        [newBalance, pointsToEarn, customerId, req.tenantId],
        function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }
          // Log transaction
          db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?)`,
            [customerId, pointsToEarn, 'earned', orderId, `Points earned from order`, req.tenantId]);

          updateTier(customerId, newBalance, req.tenantId);
          res.json({ points_earned: pointsToEarn, new_balance: newBalance });
        }
      );
    }
  });
});

// Redeem points
app.post('/api/customers/:id/loyalty/redeem', (req, res) => {
  const customerId = req.params.id;
  const { points, orderId, notes } = req.body;

  if (!points || points <= 0) {
    return res.status(400).json({ error: 'Valid points amount is required' });
  }

  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, loyalty) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!loyalty || loyalty.points_balance < points) {
      return res.status(400).json({ error: 'Insufficient points balance' });
    }

    const newBalance = loyalty.points_balance - points;
    db.run(`UPDATE loyalty_points 
            SET points_balance = ?, updated_at = CURRENT_TIMESTAMP
            WHERE customer_id = ? AND tenant_id = ?`,
      [newBalance, customerId, req.tenantId],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }

        // Log transaction
        db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          [customerId, -points, 'redeemed', orderId || null, notes || 'Points redeemed', req.tenantId]);

        emitUpdate('loyalty:updated', { customerId, newBalance });

        res.json({ 
          message: 'Points redeemed successfully',
          points_redeemed: points,
          new_balance: newBalance
        });
      }
    );
  });
});

// Helper function to update loyalty tier
function updateTier(customerId, totalPoints, tenantId) {
  let tier = 'Bronze';
  if (totalPoints >= 1000) {
    tier = 'Gold';
  } else if (totalPoints >= 500) {
    tier = 'Silver';
  }

  db.run(`UPDATE loyalty_points SET tier = ? WHERE customer_id = ? AND tenant_id = ?`, [tier, customerId, tenantId]);
}

// Get all loyalty accounts with customer data
app.get('/api/loyalty', (req, res) => {
  db.all(`SELECT 
    lp.*, 
    c.name as customer_name, 
    c.phone, 
    c.email,
    c.total_orders,
    c.total_spent
    FROM loyalty_points lp
    INNER JOIN customers c ON lp.customer_id = c.id
    WHERE lp.tenant_id = ?
    ORDER BY lp.points_balance DESC`, [req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});
} // end __SKIP_CUSTOMERS

// ==================== SUPPLIER MANAGEMENT API ====================

// Get all suppliers
app.get('/api/suppliers', (req, res) => {
  const { active } = req.query;
  let query = `SELECT * FROM suppliers WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (active !== undefined) {
    query += ` AND is_active = ?`;
    params.push(active === 'true' ? 1 : 0);
  }

  query += ` ORDER BY name`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// Get single supplier
app.get('/api/suppliers/:id', (req, res) => {
  const id = req.params.id;
  db.get(`SELECT * FROM suppliers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!row) {
      return res.status(404).json({ error: 'Supplier not found' });
    }
    res.json(row);
  });
});

// Create supplier
app.post('/api/suppliers', (req, res) => {
  const { name, contact_person, email, phone, address, notes, is_active,
          delivery_days, cutoff_time, lead_time_days, min_order_amount,
          preferred_order_method, order_email, payment_terms, account_number,
          email_template, auto_send, holiday_calendar, notes_for_orders } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  db.run(`INSERT INTO suppliers (name, contact_person, email, phone, address, notes, is_active,
          delivery_days, cutoff_time, lead_time_days, min_order_amount,
          preferred_order_method, order_email, payment_terms, account_number,
          email_template, auto_send, holiday_calendar, notes_for_orders, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, contact_person || null, email || null, phone || null, address || null, notes || null,
     is_active !== undefined ? is_active : 1,
     delivery_days ? JSON.stringify(delivery_days) : null, cutoff_time || null,
     lead_time_days || 1, min_order_amount || 0,
     preferred_order_method || 'email', order_email || null,
     payment_terms || 'account', account_number || null,
     email_template || null, auto_send ? 1 : 0,
     holiday_calendar || 'use_occasions', notes_for_orders || null, req.tenantId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const supplierId = this.lastID;
      db.get(`SELECT * FROM suppliers WHERE id = ? AND tenant_id = ?`, [supplierId, req.tenantId], (err, supplier) => {
        if (!err && supplier) {
          emitUpdate('supplier:created', supplier);
          res.status(201).json(supplier);
        } else {
          res.status(201).json({ id: supplierId, message: 'Supplier created successfully' });
        }
      });
    }
  );
});

// Update supplier
app.put('/api/suppliers/:id', (req, res) => {
  const id = req.params.id;
  const fields = ['name', 'contact_person', 'email', 'phone', 'address', 'notes', 'is_active',
    'delivery_days', 'cutoff_time', 'lead_time_days', 'min_order_amount',
    'preferred_order_method', 'order_email', 'payment_terms', 'account_number',
    'email_template', 'auto_send', 'holiday_calendar', 'notes_for_orders'];

  const setClauses = [];
  const params = [];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      setClauses.push(`${field} = ?`);
      let val = req.body[field];
      if (field === 'delivery_days' && Array.isArray(val)) val = JSON.stringify(val);
      if (field === 'auto_send') val = val ? 1 : 0;
      params.push(val);
    }
  }

  if (setClauses.length === 0) return res.status(400).json({ error: 'No fields to update' });
  setClauses.push('updated_at = CURRENT_TIMESTAMP');
  params.push(id, req.tenantId);

  db.run(`UPDATE suppliers SET ${setClauses.join(', ')} WHERE id = ? AND tenant_id = ?`, params,
    function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Supplier not found' });
      }

      db.get(`SELECT * FROM suppliers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], (err, supplier) => {
        if (!err && supplier) {
          emitUpdate('supplier:updated', supplier);
        }
        res.json(supplier || { message: 'Supplier updated successfully' });
      });
    }
  );
});

// Delete supplier
app.delete('/api/suppliers/:id', (req, res) => {
  const id = req.params.id;

  db.get(`SELECT COUNT(*) as count FROM stock WHERE supplier_id = ? AND tenant_id = ?`, [id, req.tenantId], (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (result.count > 0) {
      return res.status(400).json({ error: 'Cannot delete supplier. It is being used by stock items.' });
    }

    db.run(`DELETE FROM suppliers WHERE id = ? AND tenant_id = ?`, [id, req.tenantId], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Supplier not found' });
      }

      emitUpdate('supplier:deleted', { id });
      res.json({ message: 'Supplier deleted successfully' });
    });
  });
});

// Get supplier statistics
app.get('/api/suppliers/:id/stats', (req, res) => {
  const id = req.params.id;

  db.all(`
    SELECT 
      COUNT(DISTINCT s.id) as stock_items_count,
      COUNT(DISTINCT i.id) as invoices_count,
      COALESCE(SUM(i.total_amount), 0) as total_purchases
    FROM suppliers sup
    LEFT JOIN stock s ON s.supplier_id = sup.id
    LEFT JOIN invoices i ON i.supplier_id = sup.id
    WHERE sup.id = ? AND sup.tenant_id = ?
    GROUP BY sup.id
  `, [id, req.tenantId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows[0] || { stock_items_count: 0, invoices_count: 0, total_purchases: 0 });
  });
});

// ==================== KITCHEN STATIONS API ====================

app.get('/api/kitchen-stations', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM kitchen_stations WHERE tenant_id=? AND is_active=1 ORDER BY display_order`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/kitchen-stations', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const { name, code, color, print_station_id, display_order } = req.body;
  if (!name || !code) return res.status(400).json({ error: 'name and code are required' });
  db.run(`INSERT INTO kitchen_stations (tenant_id, name, code, color, print_station_id, display_order) VALUES (?,?,?,?,?,?)`,
    [req.tenantId, name, code, color || null, print_station_id || null, display_order || 0],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT * FROM kitchen_stations WHERE id=?`, [this.lastID], (e, r) => res.status(201).json(r));
    });
});

app.put('/api/kitchen-stations/:id', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const { name, code, color, print_station_id, display_order, is_active } = req.body;
  db.run(`UPDATE kitchen_stations SET name=?, code=?, color=?, print_station_id=?, display_order=?, is_active=? WHERE id=? AND tenant_id=?`,
    [name, code, color, print_station_id || null, display_order || 0, is_active !== undefined ? is_active : 1, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT * FROM kitchen_stations WHERE id=?`, [req.params.id], (e, r) => res.json(r));
    });
});

// ==================== RECIPES API ====================

// List recipes (with station info)
app.get('/api/recipes', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { category, active, station_id } = req.query;
  let q = `SELECT r.*, ks.name as station_name, ks.code as station_code, ks.color as station_color,
    (SELECT COUNT(*) FROM recipe_ingredients ri WHERE ri.recipe_id = r.id) as ingredient_count,
    (SELECT COUNT(*) FROM menu_item_recipes mir WHERE mir.recipe_id = r.id) as menu_item_count
    FROM recipes r LEFT JOIN kitchen_stations ks ON ks.id = r.station_id WHERE r.tenant_id = ?`;
  const params = [req.tenantId];
  if (category) { q += ' AND r.category = ?'; params.push(category); }
  if (active !== undefined) { q += ' AND r.is_active = ?'; params.push(active === 'true' ? 1 : 0); }
  if (station_id) { q += ' AND r.station_id = ?'; params.push(station_id); }
  q += ' ORDER BY r.name';
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows.map(r => ({
      ...r,
      instructions: r.instructions ? JSON.parse(r.instructions) : [],
      allergens: r.allergens ? JSON.parse(r.allergens) : [],
    })));
  });
});

// Create recipe
app.post('/api/recipes', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { name, description, category, yield_quantity, yield_unit, prep_time_mins, cost_per_yield,
          station_id, instructions, chef_notes, allergens, difficulty, shelf_life_hours, par_level, par_unit,
          ingredients } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  db.run(
    `INSERT INTO recipes (tenant_id, name, description, category, yield_quantity, yield_unit, prep_time_mins, cost_per_yield,
     station_id, instructions, chef_notes, allergens, difficulty, shelf_life_hours, par_level, par_unit)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [req.tenantId, name, description || null, category || null,
     yield_quantity || 1, yield_unit || 'portion', prep_time_mins || null, cost_per_yield || null,
     station_id || null, instructions ? JSON.stringify(instructions) : null, chef_notes || null,
     allergens ? JSON.stringify(allergens) : null, difficulty || 'medium', shelf_life_hours || null,
     par_level || null, par_unit || null],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const recipeId = this.lastID;
      if (!ingredients || !ingredients.length) {
        return db.get(`SELECT * FROM recipes WHERE id = ?`, [recipeId], (e, row) => res.status(201).json(row));
      }
      const stmt = db.prepare(`INSERT INTO recipe_ingredients (recipe_id, stock_id, sub_recipe_id, quantity, unit, notes, sort_order) VALUES (?,?,?,?,?,?,?)`);
      ingredients.forEach((ing, i) => stmt.run([recipeId, ing.stock_id || null, ing.sub_recipe_id || null, ing.quantity, ing.unit || null, ing.notes || null, i]));
      stmt.finalize(() => {
        db.get(`SELECT * FROM recipes WHERE id = ?`, [recipeId], (e, row) => res.status(201).json(row));
      });
    }
  );
});

// Get single recipe with ingredients, station, and menu items
app.get('/api/recipes/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const id = req.params.id;
  db.get(`SELECT r.*, ks.name as station_name, ks.code as station_code, ks.color as station_color
    FROM recipes r LEFT JOIN kitchen_stations ks ON ks.id = r.station_id
    WHERE r.id = ? AND r.tenant_id = ?`, [id, req.tenantId], (err, recipe) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    db.all(
      `SELECT ri.*, s.name as stock_name, s.unit as stock_unit, s.cost_per_unit as stock_cost,
       r2.name as sub_recipe_name, r2.cost_per_yield as sub_recipe_cost
       FROM recipe_ingredients ri
       LEFT JOIN stock s ON s.id = ri.stock_id
       LEFT JOIN recipes r2 ON r2.id = ri.sub_recipe_id
       WHERE ri.recipe_id = ? ORDER BY ri.sort_order`,
      [id], (e, ingredients) => {
        db.all(
          `SELECT mir.*, mi.name as menu_item_name, mi.price as menu_item_price FROM menu_item_recipes mir
           JOIN menu_items mi ON mi.id = mir.menu_item_id WHERE mir.recipe_id = ?`,
          [id], (e2, menuItems) => {
            // Auto-calculate cost from ingredients
            let totalCost = 0;
            (ingredients || []).forEach(ing => {
              if (ing.stock_cost) totalCost += ing.quantity * ing.stock_cost;
              else if (ing.sub_recipe_cost) totalCost += ing.quantity * ing.sub_recipe_cost;
            });
            const costPerYield = recipe.yield_quantity ? totalCost / recipe.yield_quantity : totalCost;
            res.json({
              ...recipe,
              instructions: recipe.instructions ? JSON.parse(recipe.instructions) : [],
              allergens: recipe.allergens ? JSON.parse(recipe.allergens) : [],
              ingredients: ingredients || [],
              menu_items: menuItems || [],
              calculated_cost: Math.round(totalCost * 100) / 100,
              calculated_cost_per_yield: Math.round(costPerYield * 100) / 100,
            });
          }
        );
      }
    );
  });
});

// Update recipe
app.put('/api/recipes/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const id = req.params.id;
  const { name, description, category, yield_quantity, yield_unit, prep_time_mins, cost_per_yield, is_active,
          station_id, instructions, chef_notes, allergens, difficulty, shelf_life_hours, par_level, par_unit,
          ingredients } = req.body;
  db.run(
    `UPDATE recipes SET name=?, description=?, category=?, yield_quantity=?, yield_unit=?, prep_time_mins=?, cost_per_yield=?, is_active=?,
     station_id=?, instructions=?, chef_notes=?, allergens=?, difficulty=?, shelf_life_hours=?, par_level=?, par_unit=?,
     updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [name, description || null, category || null, yield_quantity || 1, yield_unit || 'portion', prep_time_mins || null, cost_per_yield || null,
     is_active !== undefined ? is_active : 1,
     station_id || null, instructions ? JSON.stringify(instructions) : null, chef_notes || null,
     allergens ? JSON.stringify(allergens) : null, difficulty || 'medium', shelf_life_hours || null,
     par_level || null, par_unit || null, id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Recipe not found' });
      if (ingredients !== undefined) {
        db.run(`DELETE FROM recipe_ingredients WHERE recipe_id = ?`, [id], () => {
          if (!ingredients.length) return db.get(`SELECT * FROM recipes WHERE id=?`, [id], (e, r) => res.json(r));
          const stmt = db.prepare(`INSERT INTO recipe_ingredients (recipe_id, stock_id, sub_recipe_id, quantity, unit, notes, sort_order) VALUES (?,?,?,?,?,?,?)`);
          ingredients.forEach((ing, i) => stmt.run([id, ing.stock_id || null, ing.sub_recipe_id || null, ing.quantity, ing.unit || null, ing.notes || null, i]));
          stmt.finalize(() => db.get(`SELECT * FROM recipes WHERE id=?`, [id], (e, r) => res.json(r)));
        });
      } else {
        db.get(`SELECT * FROM recipes WHERE id=?`, [id], (e, r) => res.json(r));
      }
    }
  );
});

// Soft-delete recipe
app.delete('/api/recipes/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.run(`UPDATE recipes SET is_active=0 WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Recipe not found' });
    res.json({ success: true });
  });
});

// Link recipe to menu item
app.post('/api/menu-items/:id/recipes', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { recipe_id, quantity } = req.body;
  if (!recipe_id) return res.status(400).json({ error: 'recipe_id is required' });
  db.run(
    `INSERT OR REPLACE INTO menu_item_recipes (menu_item_id, recipe_id, quantity) VALUES (?, ?, ?)`,
    [req.params.id, recipe_id, quantity || 1],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ menu_item_id: parseInt(req.params.id), recipe_id, quantity: quantity || 1 });
    }
  );
});

// Unlink recipe from menu item
app.delete('/api/menu-items/:id/recipes/:recipeId', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.run(`DELETE FROM menu_item_recipes WHERE menu_item_id=? AND recipe_id=?`, [req.params.id, req.params.recipeId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// Cost breakdown (auto-calculate from ingredients)
app.get('/api/recipes/:id/cost-breakdown', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.get(`SELECT * FROM recipes WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (err, recipe) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    db.all(
      `SELECT ri.quantity, ri.unit, s.name as stock_name, s.cost_per_unit,
       (ri.quantity * s.cost_per_unit) as line_cost
       FROM recipe_ingredients ri JOIN stock s ON s.id = ri.stock_id WHERE ri.recipe_id = ?`,
      [req.params.id], (e, lines) => {
        const totalCost = (lines || []).reduce((s, l) => s + (l.line_cost || 0), 0);
        const costPerYield = recipe.yield_quantity ? totalCost / recipe.yield_quantity : totalCost;
        // Get linked menu items for margin calculation
        db.all(`SELECT mi.name, mi.price, mir.quantity FROM menu_item_recipes mir JOIN menu_items mi ON mi.id=mir.menu_item_id WHERE mir.recipe_id=?`,
          [req.params.id], (e2, menuItems) => {
            const margins = (menuItems || []).map(mi => ({
              menu_item: mi.name,
              selling_price: mi.price,
              recipe_cost_in_dish: costPerYield * mi.quantity,
              margin: mi.price - (costPerYield * mi.quantity),
              margin_pct: mi.price ? Math.round(((mi.price - costPerYield * mi.quantity) / mi.price) * 100) : 0,
            }));
            res.json({ ingredient_lines: lines || [], total_cost: Math.round(totalCost * 100) / 100, cost_per_yield: Math.round(costPerYield * 100) / 100, yield_quantity: recipe.yield_quantity, yield_unit: recipe.yield_unit, margins });
          });
      }
    );
  });
});

// Duplicate recipe
app.post('/api/recipes/:id/duplicate', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.get(`SELECT * FROM recipes WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (err, recipe) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    db.run(
      `INSERT INTO recipes (tenant_id, name, description, category, yield_quantity, yield_unit, prep_time_mins, cost_per_yield, station_id, instructions, chef_notes, allergens, difficulty, shelf_life_hours, par_level, par_unit)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.tenantId, recipe.name + ' (Copy)', recipe.description, recipe.category, recipe.yield_quantity, recipe.yield_unit, recipe.prep_time_mins, recipe.cost_per_yield, recipe.station_id, recipe.instructions, recipe.chef_notes, recipe.allergens, recipe.difficulty, recipe.shelf_life_hours, recipe.par_level, recipe.par_unit],
      function(e) {
        if (e) return res.status(500).json({ error: e.message });
        const newId = this.lastID;
        db.all(`SELECT * FROM recipe_ingredients WHERE recipe_id=?`, [req.params.id], (e2, ings) => {
          if (ings && ings.length) {
            const stmt = db.prepare(`INSERT INTO recipe_ingredients (recipe_id, stock_id, sub_recipe_id, quantity, unit, notes, sort_order) VALUES (?,?,?,?,?,?,?)`);
            ings.forEach(ing => stmt.run([newId, ing.stock_id, ing.sub_recipe_id, ing.quantity, ing.unit, ing.notes, ing.sort_order]));
            stmt.finalize();
          }
          db.get(`SELECT * FROM recipes WHERE id=?`, [newId], (e3, r) => res.status(201).json(r));
        });
      }
    );
  });
});

// Recipe image upload
const recipeUploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, 'uploads', 'recipes');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => cb(null, `recipe-${req.params.id}-${Date.now()}${path.extname(file.originalname)}`),
});
const recipeUpload = multer({ storage: recipeUploadStorage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (req, file, cb) => {
  const ok = /jpeg|jpg|png|webp/.test(path.extname(file.originalname).toLowerCase());
  cb(ok ? null : new Error('Only JPEG, PNG, WebP allowed'), ok);
}});

app.post('/api/recipes/:id/image', authenticateToken, requirePermission('inventory.manage'), recipeUpload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided' });
  const imageUrl = `/uploads/recipes/${req.file.filename}`;
  db.run(`UPDATE recipes SET image_url=? WHERE id=? AND tenant_id=?`, [imageUrl, req.params.id, req.tenantId], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ image_url: imageUrl });
  });
});

// ==================== WASTE LOG API ====================

app.post('/api/waste-log', authenticateToken, (req, res) => {
  const { stock_id, recipe_id, kitchen_item_id, quantity, unit, reason, station_id, notes, shift_date } = req.body;
  if (!quantity || !reason) return res.status(400).json({ error: 'quantity and reason are required' });

  // Determine the kitchen_item_id (may come directly or via stock_id/recipe_id)
  const kiId = kitchen_item_id || stock_id || (recipe_id ? recipe_id + 100000 : null);

  // Calculate cost from unified kitchen_items first, fall back to legacy
  const costQuery = kiId
    ? `SELECT cost_per_unit, computed_cost_per_unit FROM kitchen_items WHERE id=?`
    : (stock_id ? `SELECT cost_per_unit FROM stock WHERE id=?` : `SELECT cost_per_yield as cost_per_unit FROM recipes WHERE id=?`);
  const costParam = kiId || stock_id || recipe_id;

  db.get(costQuery, [costParam], (e, item) => {
    const costPerUnit = item ? (item.computed_cost_per_unit || item.cost_per_unit || 0) : 0;
    const costAmount = quantity * costPerUnit;
    db.run(
      `INSERT INTO waste_log (tenant_id, stock_id, recipe_id, kitchen_item_id, quantity, unit, cost_amount, reason, station_id, logged_by, notes, shift_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.tenantId, stock_id || null, recipe_id || null, kiId || null, quantity, unit || null, costAmount, reason, station_id || null, req.user.id, notes || null, shift_date || new Date().toISOString().slice(0, 10)],
      function(err2) {
        if (err2) return res.status(500).json({ error: err2.message });
        const wasteId = this.lastID;

        // Deduct from unified kitchen_items
        if (kiId) {
          db.get(`SELECT id, quantity_on_hand FROM kitchen_items WHERE id=?`, [kiId], (e2, ki) => {
            if (ki) {
              const qBefore = ki.quantity_on_hand || 0;
              const qAfter = Math.max(0, qBefore - quantity);
              db.run(`UPDATE kitchen_items SET quantity_on_hand=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [qAfter, ki.id]);
              db.run(`INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reason_code, notes, user_id, tenant_id) VALUES (?,?,?,?,?,?,?,?,?)`,
                [ki.id, -quantity, qBefore, qAfter, 'waste', reason, notes || `Waste: ${reason}`, req.user.id, req.tenantId]);
            }
          });
        }

        // Also sync legacy stock table
        if (stock_id) {
          db.run(`UPDATE stock SET quantity = MAX(0, quantity - ?) WHERE id=? AND tenant_id=?`, [quantity, stock_id, req.tenantId]);
          db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, transaction_type, reason_code, notes, user_id) VALUES (?,?,?,?,?,?)`,
            [stock_id, -quantity, 'waste', reason, notes || `Waste: ${reason}`, req.user.id]);
        }

        db.get(`SELECT * FROM waste_log WHERE id=?`, [wasteId], (e3, row) => res.status(201).json(row));
      }
    );
  });
});

app.get('/api/waste-log', authenticateToken, (req, res) => {
  const { startDate, endDate, station_id, reason } = req.query;
  let q = `SELECT w.*, s.name as stock_name, r.name as recipe_name, u.username as logged_by_name, ks.name as station_name
    FROM waste_log w LEFT JOIN stock s ON s.id=w.stock_id LEFT JOIN recipes r ON r.id=w.recipe_id
    LEFT JOIN users u ON u.id=w.logged_by LEFT JOIN kitchen_stations ks ON ks.id=w.station_id
    WHERE w.tenant_id=?`;
  const params = [req.tenantId];
  if (startDate) { q += ' AND w.shift_date >= ?'; params.push(startDate); }
  if (endDate) { q += ' AND w.shift_date <= ?'; params.push(endDate); }
  if (station_id) { q += ' AND w.station_id = ?'; params.push(station_id); }
  if (reason) { q += ' AND w.reason = ?'; params.push(reason); }
  q += ' ORDER BY w.logged_at DESC';
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.get('/api/waste-log/summary', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  let dateFilter = '';
  const params = [req.tenantId];
  if (startDate) { dateFilter += ' AND w.shift_date >= ?'; params.push(startDate); }
  if (endDate) { dateFilter += ' AND w.shift_date <= ?'; params.push(endDate); }
  db.all(`SELECT w.reason, COUNT(*) as count, SUM(w.quantity) as total_qty, SUM(w.cost_amount) as total_cost
    FROM waste_log w WHERE w.tenant_id=? ${dateFilter} GROUP BY w.reason ORDER BY total_cost DESC`, params, (err, byReason) => {
    if (err) return res.status(500).json({ error: err.message });
    db.all(`SELECT ks.name as station, COUNT(*) as count, SUM(w.cost_amount) as total_cost
      FROM waste_log w LEFT JOIN kitchen_stations ks ON ks.id=w.station_id WHERE w.tenant_id=? ${dateFilter} GROUP BY w.station_id`, params, (e2, byStation) => {
      const totalCost = (byReason || []).reduce((s, r) => s + (r.total_cost || 0), 0);
      res.json({ total_cost: totalCost, by_reason: byReason || [], by_station: byStation || [] });
    });
  });
});

// ==================== PREP COUNTS API ====================

app.post('/api/prep-counts', authenticateToken, (req, res) => {
  const { recipe_id, quantity_on_hand, unit, count_date } = req.body;
  if (!recipe_id || quantity_on_hand === undefined) return res.status(400).json({ error: 'recipe_id and quantity_on_hand required' });
  db.run(`INSERT INTO prep_counts (tenant_id, recipe_id, count_date, quantity_on_hand, unit, counted_by) VALUES (?,?,?,?,?,?)`,
    [req.tenantId, recipe_id, count_date || new Date().toISOString().slice(0, 10), quantity_on_hand, unit || null, req.user.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID });
    });
});

app.get('/api/prep-counts', authenticateToken, (req, res) => {
  // Returns latest count per recipe
  db.all(
    `SELECT pc.*, r.name as recipe_name FROM prep_counts pc
     JOIN recipes r ON r.id = pc.recipe_id
     WHERE pc.tenant_id = ? AND pc.id IN (
       SELECT MAX(id) FROM prep_counts WHERE tenant_id = ? GROUP BY recipe_id
     ) ORDER BY r.name`,
    [req.tenantId, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// ==================== FOOD COST VARIANCE API ====================

app.get('/api/reports/food-cost-variance', authenticateToken, requirePermission('reports.access'), (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  // Theoretical usage: what SHOULD have been used based on orders
  db.all(
    `SELECT ri.stock_id, s.name as stock_name, s.unit, s.cost_per_unit,
       SUM(oi.quantity * COALESCE(mir.quantity, 1) * ri.quantity) as theoretical_qty
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN menu_item_recipes mir ON mir.menu_item_id = oi.menu_item_id
     JOIN recipe_ingredients ri ON ri.recipe_id = mir.recipe_id
     JOIN stock s ON s.id = ri.stock_id
     WHERE o.tenant_id = ? AND DATE(o.created_at) BETWEEN ? AND ? AND o.status = 'completed'
     GROUP BY ri.stock_id`,
    [req.tenantId, startDate, endDate],
    (err, theoretical) => {
      if (err) return res.status(500).json({ error: err.message });

      // Actual usage: stock transactions
      db.all(
        `SELECT st.stock_id, SUM(ABS(st.quantity_change)) as actual_qty
         FROM stock_transactions st
         WHERE st.stock_id IN (SELECT id FROM stock WHERE tenant_id = ?)
         AND st.transaction_type IN ('prep_usage', 'adjustment', 'waste')
         AND DATE(st.created_at) BETWEEN ? AND ?
         GROUP BY st.stock_id`,
        [req.tenantId, startDate, endDate],
        (e2, actual) => {
          // Waste logged
          db.all(
            `SELECT w.stock_id, SUM(w.quantity) as waste_qty, SUM(w.cost_amount) as waste_cost
             FROM waste_log w WHERE w.tenant_id = ? AND w.shift_date BETWEEN ? AND ? AND w.stock_id IS NOT NULL
             GROUP BY w.stock_id`,
            [req.tenantId, startDate, endDate],
            (e3, waste) => {
              const actualMap = {};
              (actual || []).forEach(a => { actualMap[a.stock_id] = a.actual_qty; });
              const wasteMap = {};
              (waste || []).forEach(w => { wasteMap[w.stock_id] = { qty: w.waste_qty, cost: w.waste_cost }; });

              const result = (theoretical || []).map(t => {
                const actualQty = actualMap[t.stock_id] || 0;
                const wasteQty = wasteMap[t.stock_id]?.qty || 0;
                const variance = actualQty - t.theoretical_qty;
                const variancePct = t.theoretical_qty ? Math.round((variance / t.theoretical_qty) * 1000) / 10 : 0;
                return {
                  stock_id: t.stock_id, stock_name: t.stock_name, unit: t.unit, cost_per_unit: t.cost_per_unit,
                  theoretical_usage: Math.round(t.theoretical_qty * 100) / 100,
                  actual_usage: Math.round(actualQty * 100) / 100,
                  waste_logged: Math.round(wasteQty * 100) / 100,
                  variance: Math.round(variance * 100) / 100,
                  variance_pct: variancePct,
                  cost_impact: Math.round(variance * (t.cost_per_unit || 0) * 100) / 100,
                };
              });
              const totalTheoreticalCost = result.reduce((s, r) => s + r.theoretical_usage * r.cost_per_unit, 0);
              const totalActualCost = result.reduce((s, r) => s + r.actual_usage * r.cost_per_unit, 0);
              const totalVarianceCost = result.reduce((s, r) => s + r.cost_impact, 0);
              res.json({ items: result, summary: { theoretical_cost: Math.round(totalTheoreticalCost * 100) / 100, actual_cost: Math.round(totalActualCost * 100) / 100, variance_cost: Math.round(totalVarianceCost * 100) / 100 } });
            }
          );
        }
      );
    }
  );
});

// ==================== PREP LISTS API ====================

// List prep lists
app.get('/api/prep-lists', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { startDate, endDate } = req.query;
  let q = `SELECT pl.*, u.username as created_by_name,
    (SELECT COUNT(*) FROM prep_list_items WHERE prep_list_id=pl.id) as item_count
    FROM prep_lists pl LEFT JOIN users u ON u.id=pl.created_by WHERE pl.tenant_id=?`;
  const params = [req.tenantId];
  if (startDate) { q += ' AND pl.prep_date >= ?'; params.push(startDate); }
  if (endDate) { q += ' AND pl.prep_date <= ?'; params.push(endDate); }
  q += ' ORDER BY pl.prep_date DESC';
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Smart prep list generation with forecast methods, par levels, on-hand, station assignment
app.post('/api/prep-lists/generate', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
  const { prep_date, sales_date, forecast_method, buffer_pct } = req.body;
  if (!prep_date) return res.status(400).json({ error: 'prep_date is required' });
  const buffer = (buffer_pct || 10) / 100;
  const method = forecast_method || 'smart';

  // ─── NEW: Smart forecast using day-of-week patterns + dynamic par levels ───
  if (method === 'smart') {
    try {
      const parLevelService = require('./services/parLevelService');
      const forecast = await parLevelService.generateSmartForecast(db, req.tenantId, prep_date, buffer_pct || 10);

      const prepItems = forecast.items.filter(item => item.quantity_required > 0);
      const usedSalesDate = `Smart: ${forecast.dayName}${forecast.occasions.length > 0 ? ' + ' + forecast.occasions.map(o => o.name).join(', ') : ''}`;

      return _createPrepList(db, req, res, prep_date, 'smart', buffer_pct, [prep_date], prepItems.map((item, i) => ({
        kitchen_item_id: item.kitchen_item_id, recipe_id: null,
        item_name: item.item_name, station_id: item.station_id,
        station_name: item.station_name, station_color: item.station_color,
        par_level: item.effective_par, current_on_hand: item.current_on_hand,
        forecast_qty: item.pattern_forecast, quantity_required: item.quantity_required,
        unit: item.unit, priority: item.priority, prep_time_mins: item.prep_time_mins,
        sort_order: i,
      })));
    } catch (err) {
      console.error('[Prep] Smart forecast failed, falling back:', err.message);
      // Fall through to legacy methods below
    }
  }

  // Determine sales date(s) for forecast
  let salesQuery, salesParams;
  if (method === 'last_same_day') {
    // Same day of week, last week
    const forecastDate = sales_date || (() => { const d = new Date(prep_date + 'T00:00:00'); d.setDate(d.getDate() - 7); return d.toISOString().slice(0, 10); })();
    salesQuery = `DATE(o.created_at) = ?`;
    salesParams = [forecastDate];
  } else if (method === 'last_7_avg') {
    const end = sales_date || (() => { const d = new Date(prep_date + 'T00:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); })();
    const start = (() => { const d = new Date(end + 'T00:00:00'); d.setDate(d.getDate() - 6); return d.toISOString().slice(0, 10); })();
    salesQuery = `DATE(o.created_at) BETWEEN ? AND ?`;
    salesParams = [start, end];
  } else {
    salesQuery = `1=0`; // manual: no sales-based forecast
    salesParams = [];
  }

  // Step 1: Get produced kitchen_items forecast from sales (unified model)
  // Uses menu_item_components → kitchen_items (produced) instead of menu_item_recipes → recipes
  const divisor = method === 'last_7_avg' ? 7.0 : 1.0;
  const unifiedForecastSql = `
    SELECT mc.kitchen_item_id, ki.name as item_name, ki.yield_quantity, ki.yield_unit, ki.station_id,
       ki.par_level, ki.unit as par_unit, ki.prep_time_mins, ks.name as station_name, ks.color as station_color,
       GROUP_CONCAT(DISTINCT mi.name) as menu_item_names,
       SUM(oi.quantity * mc.quantity) / ${divisor} as forecast_yields
    FROM order_items oi JOIN orders o ON o.id=oi.order_id
    JOIN menu_item_components mc ON mc.menu_item_id=oi.menu_item_id
    JOIN menu_items mi ON mi.id = mc.menu_item_id
    JOIN kitchen_items ki ON ki.id=mc.kitchen_item_id AND ki.item_type='produced'
    LEFT JOIN kitchen_stations ks ON ks.id=ki.station_id
    WHERE o.tenant_id=? AND ${salesQuery} AND o.status='completed'
    GROUP BY mc.kitchen_item_id`;

  db.all(unifiedForecastSql, [req.tenantId, ...salesParams], (err, forecastItems) => {
    if (err) {
      // Fall back to legacy if kitchen_items table doesn't exist yet
      forecastItems = [];
    }

    // Also include produced items with par levels but no forecast (manual pars)
    db.all(`SELECT ki.id as kitchen_item_id, ki.name as item_name, ki.yield_quantity, ki.yield_unit, ki.station_id,
      ki.par_level, ki.unit as par_unit, ki.prep_time_mins, ks.name as station_name, ks.color as station_color,
      GROUP_CONCAT(DISTINCT mi.name) as menu_item_names
      FROM kitchen_items ki LEFT JOIN kitchen_stations ks ON ks.id=ki.station_id
      LEFT JOIN menu_item_components mc ON mc.kitchen_item_id = ki.id
      LEFT JOIN menu_items mi ON mi.id = mc.menu_item_id
      WHERE ki.tenant_id=? AND ki.is_active=1 AND ki.item_type='produced' AND ki.par_level IS NOT NULL AND ki.par_level > 0
      GROUP BY ki.id`, [req.tenantId],
      (e2, parItems) => {
        // Merge: forecast items + par-only items
        const itemMap = {};
        (forecastItems || []).forEach(f => { itemMap[f.kitchen_item_id] = { ...f, forecast: Math.ceil(f.forecast_yields * (1 + buffer) * 100) / 100 }; });
        (parItems || []).forEach(p => {
          if (!itemMap[p.kitchen_item_id]) itemMap[p.kitchen_item_id] = { ...p, forecast: 0, forecast_yields: 0 };
        });

        // If no unified data, fall back to legacy recipes path
        if (Object.keys(itemMap).length === 0) {
          return _legacyPrepListGenerate(db, req, res, salesQuery, salesParams, method, buffer, buffer_pct, prep_date);
        }

        // Step 2: Get on-hand from kitchen_items.quantity_on_hand (no separate prep_counts needed)
        // Step 3: Calculate required quantities
        const prepItems = Object.values(itemMap).map((r, i) => {
          const par = r.par_level || 0;
          const forecast = r.forecast || 0;
          const target = Math.max(par, forecast);
          // kitchen_items.quantity_on_hand is the on-hand count for produced items
          const onHand = r.quantity_on_hand || 0;
          const needed = Math.max(0, target - onHand);
          const priority = par > 0 && onHand / par < 0.3 ? 1 : 0;
          return {
            kitchen_item_id: r.kitchen_item_id, recipe_id: null,
            item_name: r.menu_item_names || r.item_name, recipe_name: r.item_name, station_id: r.station_id || null,
            station_name: r.station_name, station_color: r.station_color,
            par_level: par, current_on_hand: onHand, forecast_qty: forecast,
            quantity_required: Math.ceil(needed * 100) / 100,
            unit: r.par_unit || r.yield_unit || 'portion',
            priority, prep_time_mins: r.prep_time_mins || 0, sort_order: i,
          };
        }).filter(item => item.quantity_required > 0);

        // Also get on-hand for produced items
        const kiIds = prepItems.map(p => p.kitchen_item_id);
        if (kiIds.length > 0) {
          db.all(`SELECT id, quantity_on_hand FROM kitchen_items WHERE id IN (${kiIds.map(() => '?').join(',')})`, kiIds, (e3, onHandRows) => {
            const ohMap = {};
            (onHandRows || []).forEach(r => { ohMap[r.id] = r.quantity_on_hand || 0; });
            prepItems.forEach(pi => {
              if (ohMap[pi.kitchen_item_id] !== undefined) {
                pi.current_on_hand = ohMap[pi.kitchen_item_id];
                const target = Math.max(pi.par_level, pi.forecast_qty);
                pi.quantity_required = Math.max(0, Math.ceil((target - pi.current_on_hand) * 100) / 100);
                pi.priority = pi.par_level > 0 && pi.current_on_hand / pi.par_level < 0.3 ? 1 : 0;
              }
            });
            const filteredItems = prepItems.filter(item => item.quantity_required > 0);
            _createPrepList(db, req, res, prep_date, method, buffer_pct, salesParams, filteredItems);
          });
        } else {
          _createPrepList(db, req, res, prep_date, method, buffer_pct, salesParams, prepItems);
        }
      }
    );
  });
});

// Helper: create the actual prep list record and items
function _createPrepList(db, req, res, prep_date, method, buffer_pct, salesParams, prepItems) {
  const usedSalesDate = method === 'last_same_day' ? salesParams[0] : (method === 'last_7_avg' ? `${salesParams[0]} to ${salesParams[1]}` : 'manual');
  db.run(`INSERT INTO prep_lists (tenant_id, prep_date, sales_date, status, created_by, notes) VALUES (?,?,?,'draft',?,?)`,
    [req.tenantId, prep_date, usedSalesDate, req.user.id, `Forecast: ${method}, buffer: ${buffer_pct || 10}%`],
    function(err4) {
      if (err4) return res.status(500).json({ error: err4.message });
      const prepListId = this.lastID;
      if (!prepItems.length) {
        return db.get(`SELECT * FROM prep_lists WHERE id=?`, [prepListId], (e, row) => res.status(201).json({ ...row, items: [] }));
      }
      const stmt = db.prepare(
        `INSERT INTO prep_list_items (prep_list_id, recipe_id, kitchen_item_id, item_name, quantity_required, unit, station_id, par_level, current_on_hand, priority, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      );
      prepItems.forEach(item => stmt.run([prepListId, item.recipe_id || null, item.kitchen_item_id || null, item.item_name, item.quantity_required, item.unit, item.station_id, item.par_level, item.current_on_hand, item.priority, item.sort_order]));
      stmt.finalize(() => {
        db.get(`SELECT * FROM prep_lists WHERE id=?`, [prepListId], (e, row) => {
          db.all(`SELECT pli.*, ks.name as station_name, ks.color as station_color FROM prep_list_items pli LEFT JOIN kitchen_stations ks ON ks.id=pli.station_id WHERE pli.prep_list_id=? ORDER BY pli.station_id, pli.priority DESC, pli.sort_order`, [prepListId], (e5, pItems) => {
            const totalPrepTime = prepItems.reduce((s, i) => s + (i.prep_time_mins || 0), 0);
            res.status(201).json({ ...row, items: pItems || [], summary: { total_items: prepItems.length, total_prep_time_mins: totalPrepTime, stations: [...new Set(prepItems.map(i => i.station_name).filter(Boolean))].length } });
          });
        });
      });
    }
  );
}

// Legacy fallback for prep list generation (uses recipes + menu_item_recipes)
function _legacyPrepListGenerate(db, req, res, salesQuery, salesParams, method, buffer, buffer_pct, prep_date) {
  const divisor = method === 'last_7_avg' ? 7.0 : 1.0;
  const forecastSql = `SELECT mir.recipe_id, r.name as recipe_name, r.yield_quantity, r.yield_unit, r.station_id,
       r.par_level, r.par_unit, r.prep_time_mins, ks.name as station_name, ks.color as station_color,
       GROUP_CONCAT(DISTINCT mi.name) as menu_item_names,
       SUM(oi.quantity * mir.quantity) / ${divisor} as forecast_yields
     FROM order_items oi JOIN orders o ON o.id=oi.order_id
     JOIN menu_item_recipes mir ON mir.menu_item_id=oi.menu_item_id
     JOIN menu_items mi ON mi.id = mir.menu_item_id
     JOIN recipes r ON r.id=mir.recipe_id
     LEFT JOIN kitchen_stations ks ON ks.id=r.station_id
     WHERE o.tenant_id=? AND ${salesQuery} AND o.status='completed'
     GROUP BY mir.recipe_id`;

  db.all(forecastSql, [req.tenantId, ...salesParams], (err, forecastItems) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT r.id as recipe_id, r.name as recipe_name, r.yield_quantity, r.yield_unit, r.station_id,
      r.par_level, r.par_unit, r.prep_time_mins, ks.name as station_name, ks.color as station_color,
      GROUP_CONCAT(DISTINCT mi.name) as menu_item_names
      FROM recipes r LEFT JOIN kitchen_stations ks ON ks.id=r.station_id
      LEFT JOIN menu_item_recipes mir ON mir.recipe_id = r.id
      LEFT JOIN menu_items mi ON mi.id = mir.menu_item_id
      WHERE r.tenant_id=? AND r.is_active=1 AND r.par_level IS NOT NULL AND r.par_level > 0
      GROUP BY r.id`, [req.tenantId],
      (e2, parRecipes) => {
        const recipeMap = {};
        (forecastItems || []).forEach(f => { recipeMap[f.recipe_id] = { ...f, forecast: Math.ceil(f.forecast_yields * (1 + buffer) * 100) / 100 }; });
        (parRecipes || []).forEach(p => {
          if (!recipeMap[p.recipe_id]) recipeMap[p.recipe_id] = { ...p, forecast: 0, forecast_yields: 0 };
        });

        db.all(`SELECT recipe_id, quantity_on_hand FROM prep_counts WHERE tenant_id=? AND id IN (SELECT MAX(id) FROM prep_counts WHERE tenant_id=? GROUP BY recipe_id)`,
          [req.tenantId, req.tenantId], (e3, counts) => {
            const onHandMap = {};
            (counts || []).forEach(c => { onHandMap[c.recipe_id] = c.quantity_on_hand; });

            const prepItems = Object.values(recipeMap).map((r, i) => {
              const par = r.par_level || 0;
              const forecast = r.forecast || 0;
              const target = Math.max(par, forecast);
              const onHand = onHandMap[r.recipe_id] || 0;
              const needed = Math.max(0, target - onHand);
              const priority = par > 0 && onHand / par < 0.3 ? 1 : 0;
              return {
                recipe_id: r.recipe_id, kitchen_item_id: null,
                item_name: r.menu_item_names || r.recipe_name, recipe_name: r.recipe_name, station_id: r.station_id || null,
                station_name: r.station_name, station_color: r.station_color,
                par_level: par, current_on_hand: onHand, forecast_qty: forecast,
                quantity_required: Math.ceil(needed * 100) / 100,
                unit: r.par_unit || r.yield_unit || 'portion',
                priority, prep_time_mins: r.prep_time_mins || 0, sort_order: i,
              };
            }).filter(item => item.quantity_required > 0);

            _createPrepList(db, req, res, prep_date, method, buffer_pct, salesParams, prepItems);
          }
        );
      }
    );
  });
}

// Create manual prep list
app.post('/api/prep-lists', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { prep_date, notes, items } = req.body;
  if (!prep_date) return res.status(400).json({ error: 'prep_date is required' });
  db.run(
    `INSERT INTO prep_lists (tenant_id, prep_date, status, created_by, notes) VALUES (?, ?, 'draft', ?, ?)`,
    [req.tenantId, prep_date, req.user.id, notes || null],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const prepListId = this.lastID;
      if (!items || !items.length) {
        return db.get(`SELECT * FROM prep_lists WHERE id=?`, [prepListId], (e, row) => res.status(201).json({ ...row, items: [] }));
      }
      const stmt = db.prepare(
        `INSERT INTO prep_list_items (prep_list_id, recipe_id, stock_id, item_name, quantity_required, unit, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      items.forEach((item, i) => stmt.run([prepListId, item.recipe_id || null, item.stock_id || null, item.item_name, item.quantity_required, item.unit || null, i]));
      stmt.finalize(() => {
        db.get(`SELECT * FROM prep_lists WHERE id=?`, [prepListId], (e, row) => {
          db.all(`SELECT * FROM prep_list_items WHERE prep_list_id=? ORDER BY sort_order`, [prepListId], (e2, pItems) => {
            res.status(201).json({ ...row, items: pItems || [] });
          });
        });
      });
    }
  );
});

// Get single prep list with items
app.get('/api/prep-lists/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.get(`SELECT pl.*, u.username as created_by_name FROM prep_lists pl LEFT JOIN users u ON u.id=pl.created_by WHERE pl.id=? AND pl.tenant_id=?`,
    [req.params.id, req.tenantId], (err, list) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!list) return res.status(404).json({ error: 'Prep list not found' });
    db.all(
      `SELECT pli.*, u2.username as assigned_to_name, ks.name as station_name, ks.color as station_color,
       r.name as recipe_name, GROUP_CONCAT(DISTINCT mi.name) as menu_item_names
       FROM prep_list_items pli
       LEFT JOIN users u2 ON u2.id=pli.assigned_to
       LEFT JOIN kitchen_stations ks ON ks.id=pli.station_id
       LEFT JOIN recipes r ON r.id=pli.recipe_id
       LEFT JOIN menu_item_recipes mir ON mir.recipe_id=pli.recipe_id
       LEFT JOIN menu_items mi ON mi.id=mir.menu_item_id
       WHERE pli.prep_list_id=?
       GROUP BY pli.id
       ORDER BY pli.sort_order`,
      [req.params.id], (e, items) => res.json({ ...list, items: items || [] })
    );
  });
});

// Update prep list status/notes
app.put('/api/prep-lists/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { status, notes } = req.body;
  db.run(`UPDATE prep_lists SET status=COALESCE(?,status), notes=COALESCE(?,notes) WHERE id=? AND tenant_id=?`,
    [status || null, notes || null, req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Prep list not found' });
    db.get(`SELECT * FROM prep_lists WHERE id=?`, [req.params.id], (e, row) => res.json(row));
  });
});

// Update prep list item
app.put('/api/prep-lists/:id/items/:iid', authenticateToken, (req, res) => {
  const { quantity_prepped, status, assigned_to, notes } = req.body;
  db.run(
    `UPDATE prep_list_items SET
      quantity_prepped=COALESCE(?,quantity_prepped),
      status=COALESCE(?,status),
      assigned_to=COALESCE(?,assigned_to),
      notes=COALESCE(?,notes),
      completed_at=CASE WHEN ?='done' THEN CURRENT_TIMESTAMP ELSE completed_at END,
      completed_by=CASE WHEN ?='done' THEN ? ELSE completed_by END
     WHERE id=? AND prep_list_id IN (SELECT id FROM prep_lists WHERE tenant_id=?)`,
    [quantity_prepped ?? null, status || null, assigned_to || null, notes || null,
     status || null, status || null, req.user.id, req.params.iid, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT * FROM prep_list_items WHERE id=?`, [req.params.iid], (e, row) => res.json(row));
    }
  );
});

// Complete prep item — marks done, deducts raw materials via BOM, adds to prep inventory
app.post('/api/prep-lists/:id/complete-item', authenticateToken, (req, res) => {
  const { item_id, quantity_prepped } = req.body;
  if (!item_id) return res.status(400).json({ error: 'item_id is required' });

  db.get(`SELECT pli.*, pl.tenant_id FROM prep_list_items pli JOIN prep_lists pl ON pl.id=pli.prep_list_id WHERE pli.id=? AND pl.id=? AND pl.tenant_id=?`,
    [item_id, req.params.id, req.tenantId], (err, item) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!item) return res.status(404).json({ error: 'Prep item not found' });

    const prepped = quantity_prepped !== undefined ? quantity_prepped : item.quantity_required;

    // Mark item as done
    db.run(`UPDATE prep_list_items SET status='done', quantity_prepped=?, completed_at=CURRENT_TIMESTAMP, completed_by=? WHERE id=?`,
      [prepped, req.user.id, item_id], (e2) => {
      if (e2) return res.status(500).json({ error: e2.message });

      // Use unified BOM service if kitchen_item_id is set, otherwise fall back to legacy
      const bomService = require('./services/bomService');
      const kitchenItemId = item.kitchen_item_id;

      if (kitchenItemId) {
        // Unified path: deduct raw materials via BOM, add to produced item on-hand
        bomService.completePrepProduction(db, kitchenItemId, prepped, req.tenantId, req.user.id)
          .then(result => {
            // Also sync legacy stock for backward compat
            result.consumed.forEach(c => {
              db.run(`UPDATE stock SET quantity = MAX(0, quantity - ?), updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
                [c.quantity, c.kitchenItemId, req.tenantId], () => {});
            });
            res.json({ success: true, item_id, status: 'done', quantity_prepped: prepped, ingredients_deducted: result.consumed.length, produced: result.produced });
          })
          .catch(err => res.status(500).json({ error: err.message }));
      } else if (item.recipe_id) {
        // Legacy path: deduct recipe ingredients from stock
        db.get(`SELECT yield_quantity FROM recipes WHERE id=?`, [item.recipe_id], (e3, recipe) => {
          const yieldQty = recipe?.yield_quantity || 1;
          const multiplier = prepped / yieldQty;

          db.all(`SELECT ri.stock_id, ri.quantity, s.quantity as current_stock FROM recipe_ingredients ri JOIN stock s ON s.id=ri.stock_id WHERE ri.recipe_id=?`, [item.recipe_id], (e4, ingredients) => {
            (ingredients || []).forEach(ing => {
              const deduction = ing.quantity * multiplier;
              db.run(`UPDATE stock SET quantity = MAX(0, quantity - ?), updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
                [deduction, ing.stock_id, req.tenantId]);
              db.run(`INSERT INTO stock_transactions (stock_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, notes, user_id) VALUES (?,?,?,?,?,?,?,?)`,
                [ing.stock_id, -deduction, ing.current_stock, Math.max(0, ing.current_stock - deduction), 'prep_usage', item_id, `Prep: ${item.item_name}`, req.user.id]);
            });
            res.json({ success: true, item_id, status: 'done', quantity_prepped: prepped, ingredients_deducted: (ingredients || []).length });
          });
        });
      } else {
        res.json({ success: true, item_id, status: 'done', quantity_prepped: prepped });
      }
    });
  });
});

// ==================== CHECKLISTS API ====================

// ── Helper: generate checklists for a single date ──────────────────────────
function generateChecklistsForDate(db, tenantId, targetDate, opts = {}) {
  const { userId, autoGenerated, triggerType, includeOnce } = opts;
  return new Promise((resolve, reject) => {
    db.all(`SELECT * FROM checklist_templates WHERE tenant_id=? AND is_active=1`, [tenantId], (err, templates) => {
      if (err) return reject(err);

      // Filter by frequency
      const dow = new Date(targetDate + 'T00:00:00').getDay(); // 0=Sun
      const dom = parseInt(targetDate.split('-')[2]);
      const filtered = templates.filter(t => {
        const freq = t.frequency || 'daily';
        if (freq === 'daily') return true;
        if (freq === 'weekly') {
          const cfg = t.recurrence_config ? JSON.parse(t.recurrence_config) : {};
          return (cfg.days || []).includes(dow);
        }
        if (freq === 'monthly') {
          const cfg = t.recurrence_config ? JSON.parse(t.recurrence_config) : {};
          const d = cfg.day || 1;
          const y = parseInt(targetDate.slice(0, 4)), m = parseInt(targetDate.slice(5, 7));
          const lastDay = new Date(y, m, 0).getDate();
          return dom === d || (d > lastDay && dom === lastDay);
        }
        if (freq === 'once') return !!includeOnce;
        return true;
      });

      db.all(
        `SELECT s.*, u.username, u.role FROM schedules s JOIN users u ON u.id=s.user_id
         WHERE s.tenant_id=? AND s.shift_date=?`,
        [tenantId, targetDate],
        (err2, shifts) => {
          if (err2) return reject(err2);

          const created = [];
          let pending = 0;
          const done = () => { if (--pending <= 0) finish(); };

          const finish = () => {
            // Log generation
            if (created.length > 0 && triggerType) {
              db.run(`INSERT INTO checklist_generation_log (tenant_id, generated_by, trigger_type, date_range_start, date_range_end, instances_created) VALUES (?,?,?,?,?,?)`,
                [tenantId, userId || null, triggerType, targetDate, targetDate, created.length], () => {});
            }
            resolve({ created: created.length, instances: created });
          };

          filtered.forEach(template => {
            const roles = template.role_assignments ? JSON.parse(template.role_assignments) : [];
            const matchedStaff = roles.length
              ? shifts.filter(s => roles.includes(s.role))
              : shifts;
            const assignMode = template.assign_mode || 'all_staff';

            // Fetch template items for this template
            db.all(`SELECT * FROM checklist_template_items WHERE template_id=? ORDER BY sort_order`, [template.id], (e3, items) => {
              if (!items) items = [];

              const createInstance = (staffUserId, instanceItems) => {
                pending++;
                db.get(
                  `SELECT id FROM checklist_instances WHERE tenant_id=? AND template_id=? AND instance_date=? AND assigned_to IS ?`,
                  [tenantId, template.id, targetDate, staffUserId || null],
                  (e, existing) => {
                    if (existing) return done();
                    db.run(
                      `INSERT INTO checklist_instances (tenant_id, template_id, instance_date, type, assigned_to, auto_generated) VALUES (?,?,?,?,?,?)`,
                      [tenantId, template.id, targetDate, template.type, staffUserId || null, autoGenerated ? 1 : 0],
                      function(e2) {
                        if (e2) return done();
                        const instanceId = this.lastID;
                        if (!instanceItems.length) { created.push(instanceId); return done(); }
                        const stmt = db.prepare(`INSERT INTO checklist_instance_items (instance_id, template_item_id, label, category, is_critical, sort_order) VALUES (?,?,?,?,?,?)`);
                        instanceItems.forEach(item => stmt.run([instanceId, item.id || null, item.label, item.category, item.is_critical, item.sort_order]));
                        stmt.finalize(() => { created.push(instanceId); done(); });
                      }
                    );
                  }
                );
              };

              if (assignMode === 'divide_equally' && matchedStaff.length > 1) {
                // Divide items round-robin among matched staff
                matchedStaff.forEach((staff, si) => {
                  const myItems = items.filter((_, idx) => idx % matchedStaff.length === si);
                  createInstance(staff.user_id, myItems);
                });
              } else if (assignMode === 'single_assignee') {
                // One instance to first matched staff (or unassigned)
                const target = matchedStaff.length > 0 ? matchedStaff[0].user_id : null;
                createInstance(target, items);
              } else {
                // 'all_staff' — one instance per staff with all items
                const targets = matchedStaff.length ? matchedStaff : [{ user_id: null }];
                targets.forEach(shift => createInstance(shift.user_id, items));
              }
            });
          });

          if (pending === 0) finish();
        }
      );
    });
  });
}

// List checklist templates
app.get('/api/checklist-templates', authenticateToken, (req, res) => {
  db.all(
    `SELECT ct.*, (SELECT COUNT(*) FROM checklist_template_items WHERE template_id=ct.id) as item_count
     FROM checklist_templates ct WHERE ct.tenant_id=? ORDER BY ct.type, ct.name`,
    [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows.map(r => ({
      ...r,
      role_assignments: r.role_assignments ? JSON.parse(r.role_assignments) : [],
      recurrence_config: r.recurrence_config ? JSON.parse(r.recurrence_config) : null,
    })));
  });
});

// Create checklist template
app.post('/api/checklist-templates', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const { name, type, role_assignments, description, frequency, recurrence_config, assign_mode, items } = req.body;
  if (!name || !type) return res.status(400).json({ error: 'name and type are required' });
  db.run(
    `INSERT INTO checklist_templates (tenant_id, name, type, role_assignments, description, frequency, recurrence_config, assign_mode) VALUES (?,?,?,?,?,?,?,?)`,
    [req.tenantId, name, type, JSON.stringify(role_assignments || []), description || null,
     frequency || 'daily', recurrence_config ? JSON.stringify(recurrence_config) : null, assign_mode || 'all_staff'],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const templateId = this.lastID;
      if (!items || !items.length) {
        return db.get(`SELECT * FROM checklist_templates WHERE id=?`, [templateId], (e, r) => res.status(201).json(r));
      }
      const stmt = db.prepare(`INSERT INTO checklist_template_items (template_id, label, description, category, is_critical, sort_order) VALUES (?,?,?,?,?,?)`);
      items.forEach((item, i) => stmt.run([templateId, item.label, item.description || null, item.category || null, item.is_critical ? 1 : 0, i]));
      stmt.finalize(() => db.get(`SELECT * FROM checklist_templates WHERE id=?`, [templateId], (e, r) => res.status(201).json(r)));
    }
  );
});

// Get checklist template with items
app.get('/api/checklist-templates/:id', authenticateToken, (req, res) => {
  db.get(`SELECT * FROM checklist_templates WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (err, template) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!template) return res.status(404).json({ error: 'Template not found' });
    db.all(`SELECT * FROM checklist_template_items WHERE template_id=? ORDER BY sort_order`, [req.params.id], (e, items) => {
      res.json({
        ...template,
        role_assignments: template.role_assignments ? JSON.parse(template.role_assignments) : [],
        recurrence_config: template.recurrence_config ? JSON.parse(template.recurrence_config) : null,
        items: items || [],
      });
    });
  });
});

// Update checklist template
app.put('/api/checklist-templates/:id', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const { name, type, role_assignments, description, is_active, frequency, recurrence_config, assign_mode, items } = req.body;
  db.run(
    `UPDATE checklist_templates SET name=?, type=?, role_assignments=?, description=?, is_active=?, frequency=?, recurrence_config=?, assign_mode=? WHERE id=? AND tenant_id=?`,
    [name, type, JSON.stringify(role_assignments || []), description || null, is_active !== undefined ? is_active : 1,
     frequency || 'daily', recurrence_config ? JSON.stringify(recurrence_config) : null, assign_mode || 'all_staff',
     req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Template not found' });
      if (items !== undefined) {
        db.run(`DELETE FROM checklist_template_items WHERE template_id=?`, [req.params.id], () => {
          if (!items.length) return db.get(`SELECT * FROM checklist_templates WHERE id=?`, [req.params.id], (e, r) => res.json(r));
          const stmt = db.prepare(`INSERT INTO checklist_template_items (template_id, label, description, category, is_critical, sort_order) VALUES (?,?,?,?,?,?)`);
          items.forEach((item, i) => stmt.run([req.params.id, item.label, item.description || null, item.category || null, item.is_critical ? 1 : 0, i]));
          stmt.finalize(() => db.get(`SELECT * FROM checklist_templates WHERE id=?`, [req.params.id], (e, r) => res.json(r)));
        });
      } else {
        db.get(`SELECT * FROM checklist_templates WHERE id=?`, [req.params.id], (e, r) => res.json(r));
      }
    }
  );
});

// Delete checklist template (soft)
app.delete('/api/checklist-templates/:id', authenticateToken, requirePermission('settings.access'), (req, res) => {
  db.run(`UPDATE checklist_templates SET is_active=0 WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Template not found' });
    res.json({ success: true });
  });
});

// Generate checklists — supports single date, range, or convenience shortcuts
app.post('/api/checklists/generate', authenticateToken, requirePermission('inventory.manage'), async (req, res) => {
  const { date, startDate, endDate, range, includeOnce } = req.body;
  const today = new Date().toISOString().slice(0, 10);

  let dates = [];
  if (startDate && endDate) {
    const s = new Date(startDate + 'T00:00:00'), e = new Date(endDate + 'T00:00:00');
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) dates.push(d.toISOString().slice(0, 10));
  } else if (range === 'week') {
    const base = date || today;
    for (let i = 0; i < 7; i++) { const d = new Date(base + 'T00:00:00'); d.setDate(d.getDate() + i); dates.push(d.toISOString().slice(0, 10)); }
  } else if (range === 'month') {
    const base = date || today;
    const y = parseInt(base.slice(0, 4)), m = parseInt(base.slice(5, 7));
    const lastDay = new Date(y, m, 0).getDate();
    for (let i = 1; i <= lastDay; i++) dates.push(`${y}-${String(m).padStart(2, '0')}-${String(i).padStart(2, '0')}`);
  } else {
    dates = [date || today];
  }

  try {
    let totalCreated = 0;
    const allInstances = [];
    for (const d of dates) {
      const result = await generateChecklistsForDate(db, req.tenantId, d, {
        userId: req.user.id, autoGenerated: false, triggerType: 'manual', includeOnce: !!includeOnce,
      });
      totalCreated += result.created;
      allInstances.push(...result.instances);
    }
    // Log the batch
    if (dates.length > 1 && totalCreated > 0) {
      db.run(`INSERT INTO checklist_generation_log (tenant_id, generated_by, trigger_type, date_range_start, date_range_end, instances_created) VALUES (?,?,?,?,?,?)`,
        [req.tenantId, req.user.id, 'manual', dates[0], dates[dates.length - 1], totalCreated], () => {});
    }
    res.status(201).json({ created: totalCreated, instances: allInstances, dates_processed: dates.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Redistribute no-show staff's checklist items
app.post('/api/checklists/redistribute', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { instance_id, user_id, date } = req.body;

  // Find instances to redistribute
  let q, params;
  if (instance_id) {
    q = `SELECT ci.*, ct.role_assignments FROM checklist_instances ci JOIN checklist_templates ct ON ct.id=ci.template_id WHERE ci.id=? AND ci.tenant_id=? AND ci.status IN ('pending','in_progress')`;
    params = [instance_id, req.tenantId];
  } else if (user_id && date) {
    q = `SELECT ci.*, ct.role_assignments FROM checklist_instances ci JOIN checklist_templates ct ON ct.id=ci.template_id WHERE ci.assigned_to=? AND ci.instance_date=? AND ci.tenant_id=? AND ci.status IN ('pending','in_progress')`;
    params = [user_id, date, req.tenantId];
  } else {
    return res.status(400).json({ error: 'Provide instance_id or user_id+date' });
  }

  db.all(q, params, (err, instances) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!instances.length) return res.json({ redistributed: 0, message: 'No eligible instances found' });

    const targetDate = instances[0].instance_date;
    const sourceUserId = instances[0].assigned_to;

    // Find remaining staff on shift for same date
    db.all(
      `SELECT s.user_id, u.username, u.role FROM schedules s JOIN users u ON u.id=s.user_id
       WHERE s.tenant_id=? AND s.shift_date=? AND s.user_id != ?`,
      [req.tenantId, targetDate, sourceUserId || 0],
      (err2, otherStaff) => {
        if (err2) return res.status(500).json({ error: err2.message });
        if (!otherStaff.length) return res.status(400).json({ error: 'No other staff on shift to redistribute to' });

        let totalRedistributed = 0;
        let pendingInstances = instances.length;

        instances.forEach(inst => {
          const roles = inst.role_assignments ? JSON.parse(inst.role_assignments) : [];
          const eligible = roles.length ? otherStaff.filter(s => roles.includes(s.role)) : otherStaff;
          if (!eligible.length) { if (--pendingInstances === 0) respond(); return; }

          // Get uncompleted items
          db.all(`SELECT * FROM checklist_instance_items WHERE instance_id=? AND completed=0 ORDER BY sort_order`, [inst.id], (e3, items) => {
            if (!items || !items.length) {
              db.run(`UPDATE checklist_instances SET status='redistributed' WHERE id=?`, [inst.id]);
              if (--pendingInstances === 0) respond();
              return;
            }

            // Distribute items round-robin to eligible staff's existing instances or create new
            let itemIdx = 0;
            let staffPending = eligible.length;
            eligible.forEach((staff, si) => {
              const staffItems = items.filter((_, idx) => idx % eligible.length === si);
              if (!staffItems.length) { if (--staffPending === 0) finalizeInstance(); return; }

              // Find or create instance for this staff
              db.get(
                `SELECT id FROM checklist_instances WHERE tenant_id=? AND template_id=? AND instance_date=? AND assigned_to=? AND status NOT IN ('approved','redistributed')`,
                [req.tenantId, inst.template_id, targetDate, staff.user_id],
                (e4, existingInst) => {
                  const insertItems = (targetInstanceId) => {
                    const stmt = db.prepare(`INSERT INTO checklist_instance_items (instance_id, template_item_id, label, category, is_critical, sort_order) VALUES (?,?,?,?,?,?)`);
                    staffItems.forEach(item => {
                      stmt.run([targetInstanceId, item.template_item_id, item.label, item.category, item.is_critical, 9000 + item.sort_order]);
                      totalRedistributed++;
                    });
                    stmt.finalize(() => { if (--staffPending === 0) finalizeInstance(); });
                  };

                  if (existingInst) {
                    insertItems(existingInst.id);
                  } else {
                    db.run(
                      `INSERT INTO checklist_instances (tenant_id, template_id, instance_date, type, assigned_to, auto_generated) VALUES (?,?,?,?,?,1)`,
                      [req.tenantId, inst.template_id, targetDate, inst.type, staff.user_id],
                      function(e5) {
                        if (e5) { if (--staffPending === 0) finalizeInstance(); return; }
                        insertItems(this.lastID);
                      }
                    );
                  }
                }
              );
            });

            function finalizeInstance() {
              db.run(`UPDATE checklist_instances SET status='redistributed' WHERE id=?`, [inst.id]);
              if (--pendingInstances === 0) respond();
            }
          });
        });

        function respond() {
          db.run(`INSERT INTO checklist_generation_log (tenant_id, generated_by, trigger_type, date_range_start, date_range_end, instances_created) VALUES (?,?,?,?,?,?)`,
            [req.tenantId, req.user.id, 'redistribute', targetDate, targetDate, totalRedistributed], () => {});
          res.json({ redistributed: totalRedistributed, source_instances: instances.length });
        }

        if (pendingInstances === 0) respond();
      }
    );
  });
});

// Generation log
app.get('/api/checklists/generation-log', authenticateToken, (req, res) => {
  const { startDate, endDate, limit: lim } = req.query;
  let q = `SELECT gl.*, u.username as generated_by_name FROM checklist_generation_log gl LEFT JOIN users u ON u.id=gl.generated_by WHERE gl.tenant_id=?`;
  const params = [req.tenantId];
  if (startDate) { q += ' AND gl.date_range_start >= ?'; params.push(startDate); }
  if (endDate) { q += ' AND gl.date_range_end <= ?'; params.push(endDate); }
  q += ' ORDER BY gl.created_at DESC LIMIT ?';
  params.push(parseInt(lim) || 20);
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// List checklist instances
app.get('/api/checklists', authenticateToken, (req, res) => {
  const { date, status, assigned_to, type } = req.query;
  let q = `SELECT ci.*, ct.name as template_name, ct.frequency, ct.assign_mode, u.username as assigned_to_name,
    (SELECT COUNT(*) FROM checklist_instance_items WHERE instance_id=ci.id) as total_items,
    (SELECT COUNT(*) FROM checklist_instance_items WHERE instance_id=ci.id AND completed=1) as completed_items
    FROM checklist_instances ci
    JOIN checklist_templates ct ON ct.id=ci.template_id
    LEFT JOIN users u ON u.id=ci.assigned_to
    WHERE ci.tenant_id=?`;
  const params = [req.tenantId];
  if (date) { q += ' AND ci.instance_date=?'; params.push(date); }
  if (status) { q += ' AND ci.status=?'; params.push(status); }
  if (assigned_to) { q += ' AND ci.assigned_to=?'; params.push(assigned_to); }
  if (type) { q += ' AND ci.type=?'; params.push(type); }
  q += ' ORDER BY ci.instance_date DESC, ct.type';
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Get checklist instance with items
app.get('/api/checklists/:id', authenticateToken, (req, res) => {
  db.get(
    `SELECT ci.*, ct.name as template_name, ct.frequency, ct.assign_mode, u.username as assigned_to_name, u2.username as approved_by_name
     FROM checklist_instances ci
     JOIN checklist_templates ct ON ct.id=ci.template_id
     LEFT JOIN users u ON u.id=ci.assigned_to
     LEFT JOIN users u2 ON u2.id=ci.approved_by
     WHERE ci.id=? AND ci.tenant_id=?`,
    [req.params.id, req.tenantId], (err, instance) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!instance) return res.status(404).json({ error: 'Checklist not found' });
    db.all(
      `SELECT cii.*, u3.username as completed_by_name FROM checklist_instance_items cii
       LEFT JOIN users u3 ON u3.id=cii.completed_by WHERE cii.instance_id=? ORDER BY cii.sort_order`,
      [req.params.id], (e, items) => res.json({ ...instance, items: items || [] })
    );
  });
});

// Mark checklist item complete/incomplete
app.put('/api/checklists/:id/items/:iid', authenticateToken, (req, res) => {
  const { completed, notes } = req.body;
  const completedVal = completed ? 1 : 0;
  db.run(
    `UPDATE checklist_instance_items SET completed=?, completed_by=?, completed_at=?, notes=?
     WHERE id=? AND instance_id IN (SELECT id FROM checklist_instances WHERE tenant_id=?)`,
    [completedVal, completed ? req.user.id : null, completed ? new Date().toISOString() : null, notes || null, req.params.iid, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT instance_id FROM checklist_instance_items WHERE id=?`, [req.params.iid], (e, row) => {
        if (!row) return res.json({ success: true });
        const iid = row.instance_id;
        db.get(`SELECT COUNT(*) as total, SUM(completed) as done FROM checklist_instance_items WHERE instance_id=?`, [iid], (e2, counts) => {
          const newStatus = counts.done > 0 ? (counts.done >= counts.total ? 'completed' : 'in_progress') : 'pending';
          db.run(`UPDATE checklist_instances SET status=?, completed_at=? WHERE id=? AND status NOT IN ('approved','redistributed')`,
            [newStatus, newStatus === 'completed' ? new Date().toISOString() : null, iid], () => {
              db.get(`SELECT * FROM checklist_instance_items WHERE id=?`, [req.params.iid], (e3, item) => res.json(item));
            });
        });
      });
    }
  );
});

// Approve checklist (supervisor/manager)
app.post('/api/checklists/:id/approve', authenticateToken, (req, res) => {
  const { notes } = req.body;
  const userRole = req.user.role;
  if (!['admin', 'manager'].includes(userRole)) return res.status(403).json({ error: 'Manager or admin required' });

  db.get(`SELECT * FROM checklist_instances WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (err, instance) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!instance) return res.status(404).json({ error: 'Checklist not found' });

    db.get(`SELECT COUNT(*) as cnt FROM checklist_instance_items WHERE instance_id=? AND is_critical=1 AND completed=0`, [req.params.id], (e, row) => {
      if (row.cnt > 0 && !instance.critical_acknowledged) {
        return res.status(400).json({ error: 'Critical items must be acknowledged before approval', pending_critical: row.cnt });
      }
      db.run(
        `UPDATE checklist_instances SET status='approved', approved_by=?, approved_at=CURRENT_TIMESTAMP, notes=COALESCE(?,notes) WHERE id=?`,
        [req.user.id, notes || null, req.params.id],
        (e2) => {
          if (e2) return res.status(500).json({ error: e2.message });
          db.get(`SELECT * FROM checklist_instances WHERE id=?`, [req.params.id], (e3, row2) => res.json(row2));
        }
      );
    });
  });
});

// Acknowledge critical incomplete items
app.post('/api/checklists/:id/acknowledge-critical', authenticateToken, (req, res) => {
  const userRole = req.user.role;
  if (!['admin', 'manager'].includes(userRole)) return res.status(403).json({ error: 'Manager or admin required' });
  db.run(`UPDATE checklist_instances SET critical_acknowledged=1 WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Checklist not found' });
    res.json({ success: true });
  });
});

// ==================== PURCHASE ORDERS API ====================

// Helper: generate PO number
function generatePoNumber(tenantId, db, cb) {
  db.get(`SELECT COUNT(*) as cnt FROM purchase_orders WHERE tenant_id=?`, [tenantId], (err, row) => {
    const num = String((row?.cnt || 0) + 1).padStart(4, '0');
    cb(`PO-${new Date().getFullYear()}-${num}`);
  });
}

// List purchase orders
app.get('/api/purchase-orders', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { status, supplier_id, startDate, endDate } = req.query;
  let q = `SELECT po.*, s.name as supplier_name,
    (SELECT COUNT(*) FROM purchase_order_items WHERE po_id=po.id) as item_count
    FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id WHERE po.tenant_id=?`;
  const params = [req.tenantId];
  if (status) { q += ' AND po.status=?'; params.push(status); }
  if (supplier_id) { q += ' AND po.supplier_id=?'; params.push(supplier_id); }
  if (startDate) { q += ' AND DATE(po.created_at) >= ?'; params.push(startDate); }
  if (endDate) { q += ' AND DATE(po.created_at) <= ?'; params.push(endDate); }
  q += ' ORDER BY po.created_at DESC';
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Suggest PO items (low stock, grouped by supplier) — does NOT create
// Uses unified kitchen_items for purchased items, falls back to stock
app.post('/api/purchase-orders/suggest', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  // Try unified model first
  db.all(
    `SELECT ki.id as stock_id, ki.id as kitchen_item_id, ki.name, ki.unit, ki.quantity_on_hand as current_stock, ki.min_threshold,
       ki.supplier_id, sup.name as supplier_name, ki.cost_per_unit,
       MAX(0, ki.min_threshold * 2 - ki.quantity_on_hand) as suggested_qty
     FROM kitchen_items ki
     LEFT JOIN suppliers sup ON sup.id = ki.supplier_id
     WHERE ki.tenant_id=? AND ki.item_type='purchased' AND ki.is_active=1
       AND ki.quantity_on_hand <= ki.min_threshold AND ki.supplier_id IS NOT NULL
     ORDER BY sup.name, ki.name`,
    [req.tenantId], (err, rows) => {
      if (err || !rows || rows.length === 0) {
        // Fallback to legacy stock
        return db.all(
          `SELECT s.id as stock_id, s.name, s.unit, s.quantity as current_stock, s.min_threshold,
             s.supplier_id, sup.name as supplier_name,
             MAX(0, s.min_threshold * 2 - s.quantity) as suggested_qty
           FROM stock s LEFT JOIN suppliers sup ON sup.id = s.supplier_id
           WHERE s.tenant_id=? AND s.quantity <= s.min_threshold AND s.supplier_id IS NOT NULL
           ORDER BY sup.name, s.name`,
          [req.tenantId], (err2, rows2) => {
            if (err2) return res.status(500).json({ error: err2.message });
            const grouped = {};
            (rows2 || []).forEach(r => {
              if (!grouped[r.supplier_id]) grouped[r.supplier_id] = { supplier_id: r.supplier_id, supplier_name: r.supplier_name, items: [] };
              grouped[r.supplier_id].items.push(r);
            });
            res.json(Object.values(grouped));
          }
        );
      }
      const grouped = {};
      rows.forEach(r => {
        if (!grouped[r.supplier_id]) grouped[r.supplier_id] = { supplier_id: r.supplier_id, supplier_name: r.supplier_name, items: [] };
        grouped[r.supplier_id].items.push(r);
      });
      res.json(Object.values(grouped));
    }
  );
});

// Auto-draft POs from low stock (creates draft POs grouped by supplier)
// Uses unified kitchen_items model
app.post('/api/purchase-orders/auto-draft', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.all(
    `SELECT ki.id as stock_id, ki.id as kitchen_item_id, ki.name, ki.unit, ki.quantity_on_hand as current_stock, ki.min_threshold,
       ki.cost_per_unit, ki.supplier_id, sup.name as supplier_name,
       MAX(0, ki.min_threshold * 2 - ki.quantity_on_hand) as suggested_qty
     FROM kitchen_items ki
     LEFT JOIN suppliers sup ON sup.id = ki.supplier_id
     WHERE ki.tenant_id=? AND ki.item_type='purchased' AND ki.is_active=1
       AND ki.quantity_on_hand <= ki.min_threshold AND ki.supplier_id IS NOT NULL
     ORDER BY ki.supplier_id`,
    [req.tenantId], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });

      const bySupplier = {};
      (rows || []).forEach(r => {
        if (!bySupplier[r.supplier_id]) bySupplier[r.supplier_id] = { supplier_id: r.supplier_id, supplier_name: r.supplier_name, items: [] };
        bySupplier[r.supplier_id].items.push(r);
      });

      const supplierGroups = Object.values(bySupplier);
      if (!supplierGroups.length) return res.json({ created: 0, purchase_orders: [] });

      const createdPOs = [];
      let pending = supplierGroups.length;

      supplierGroups.forEach(group => {
        generatePoNumber(req.tenantId, db, poNum => {
          const total = group.items.reduce((s, i) => s + (i.suggested_qty * (i.cost_per_unit || 0)), 0);
          db.run(
            `INSERT INTO purchase_orders (tenant_id, supplier_id, po_number, status, auto_generated, created_by, total_amount) VALUES (?, ?, ?, 'draft', 1, ?, ?)`,
            [req.tenantId, group.supplier_id, poNum, req.user.id, total],
            function(e) {
              if (e) { if (--pending === 0) res.json({ created: createdPOs.length, purchase_orders: createdPOs }); return; }
              const poId = this.lastID;
              const stmt = db.prepare(`INSERT INTO purchase_order_items (po_id, stock_id, kitchen_item_id, quantity_ordered, unit_price) VALUES (?, ?, ?, ?, ?)`);
              group.items.forEach(item => stmt.run([poId, item.stock_id, item.kitchen_item_id, item.suggested_qty, item.cost_per_unit || 0]));
              stmt.finalize(() => {
                createdPOs.push({ id: poId, po_number: poNum, supplier_name: group.supplier_name });
                if (--pending === 0) res.status(201).json({ created: createdPOs.length, purchase_orders: createdPOs });
              });
            }
          );
        });
      });
    }
  );
});

// Create manual purchase order
app.post('/api/purchase-orders', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { supplier_id, notes, expected_delivery, items } = req.body;
  if (!supplier_id) return res.status(400).json({ error: 'supplier_id is required' });
  if (!items || !items.length) return res.status(400).json({ error: 'At least one item is required' });
  generatePoNumber(req.tenantId, db, poNum => {
    const total = items.reduce((s, i) => s + ((i.quantity_ordered || 0) * (i.unit_price || 0)), 0);
    db.run(
      `INSERT INTO purchase_orders (tenant_id, supplier_id, po_number, status, created_by, total_amount, notes, expected_delivery) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)`,
      [req.tenantId, supplier_id, poNum, req.user.id, total, notes || null, expected_delivery || null],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        const poId = this.lastID;
        const stmt = db.prepare(`INSERT INTO purchase_order_items (po_id, stock_id, kitchen_item_id, quantity_ordered, unit_price, notes) VALUES (?, ?, ?, ?, ?, ?)`);
        items.forEach(item => stmt.run([poId, item.stock_id || item.kitchen_item_id, item.kitchen_item_id || null, item.quantity_ordered, item.unit_price || 0, item.notes || null]));
        stmt.finalize(() => db.get(`SELECT * FROM purchase_orders WHERE id=?`, [poId], (e, row) => res.status(201).json(row)));
      }
    );
  });
});

// Get purchase order with items
app.get('/api/purchase-orders/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  db.get(
    `SELECT po.*, s.name as supplier_name, s.email as supplier_email, s.phone as supplier_phone FROM purchase_orders po
     JOIN suppliers s ON s.id=po.supplier_id WHERE po.id=? AND po.tenant_id=?`,
    [req.params.id, req.tenantId], (err, po) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    db.all(
      `SELECT poi.*, COALESCE(ki.name, st.name) as stock_name, COALESCE(ki.name, st.name) as name, COALESCE(ki.unit, st.unit) as unit
       FROM purchase_order_items poi
       LEFT JOIN kitchen_items ki ON ki.id = poi.kitchen_item_id
       LEFT JOIN stock st ON st.id = poi.stock_id
       WHERE poi.po_id=?`,
      [req.params.id], (e, items) => res.json({ ...po, items: items || [] })
    );
  });
});

// Update purchase order (draft only)
app.put('/api/purchase-orders/:id', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { notes, expected_delivery, items } = req.body;
  db.get(`SELECT * FROM purchase_orders WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (err, po) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (po.status !== 'draft') return res.status(400).json({ error: 'Only draft POs can be edited' });

    const total = items ? items.reduce((s, i) => s + ((i.quantity_ordered || 0) * (i.unit_price || 0)), 0) : po.total_amount;
    db.run(
      `UPDATE purchase_orders SET notes=COALESCE(?,notes), expected_delivery=COALESCE(?,expected_delivery), total_amount=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
      [notes || null, expected_delivery || null, total, req.params.id],
      (e) => {
        if (e) return res.status(500).json({ error: e.message });
        if (!items) return db.get(`SELECT * FROM purchase_orders WHERE id=?`, [req.params.id], (e2, r) => res.json(r));
        db.run(`DELETE FROM purchase_order_items WHERE po_id=?`, [req.params.id], () => {
          const stmt = db.prepare(`INSERT INTO purchase_order_items (po_id, stock_id, kitchen_item_id, quantity_ordered, unit_price, notes) VALUES (?, ?, ?, ?, ?, ?)`);
          items.forEach(item => stmt.run([req.params.id, item.stock_id || item.kitchen_item_id, item.kitchen_item_id || null, item.quantity_ordered, item.unit_price || 0, item.notes || null]));
          stmt.finalize(() => db.get(`SELECT * FROM purchase_orders WHERE id=?`, [req.params.id], (e2, r) => res.json(r)));
        });
      }
    );
  });
});

// Update PO status (approve / send / cancel)
app.put('/api/purchase-orders/:id/status', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { status } = req.body;
  const allowed = ['pending_approval', 'approved', 'sent', 'cancelled'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  db.run(
    `UPDATE purchase_orders SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [status, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Purchase order not found' });
      db.get(`SELECT * FROM purchase_orders WHERE id=?`, [req.params.id], (e, r) => res.json(r));
    }
  );
});

// Receive purchase order — updates stock levels
app.post('/api/purchase-orders/:id/receive', authenticateToken, requirePermission('inventory.manage'), (req, res) => {
  const { items } = req.body; // [{ po_item_id, quantity_received, actual_unit_price?, substitution_notes? }]
  if (!items || !items.length) return res.status(400).json({ error: 'items required' });

  db.get(`SELECT * FROM purchase_orders WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (err, po) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });

    let pending = items.length;
    let allReceived = true;
    let totalActual = 0;
    const errors = [];

    items.forEach(item => {
      db.get(`SELECT * FROM purchase_order_items WHERE id=? AND po_id=?`, [item.po_item_id, req.params.id], (e, poItem) => {
        if (e || !poItem) { errors.push(item.po_item_id); if (--pending === 0) finish(); return; }
        const qty = parseFloat(item.quantity_received) || 0;
        const actualPrice = item.actual_unit_price !== undefined ? parseFloat(item.actual_unit_price) : poItem.unit_price;
        const qtyShort = Math.max(0, poItem.quantity_ordered - qty);
        const variance = (actualPrice - (poItem.unit_price || 0)) * qty;
        totalActual += qty * actualPrice;
        if (qty < poItem.quantity_ordered) allReceived = false;

        db.run(`UPDATE purchase_order_items SET quantity_received=?, actual_unit_price=?, quantity_short=?, substitution_notes=?, variance_amount=? WHERE id=?`,
          [qty, actualPrice, qtyShort, item.substitution_notes || null, variance, item.po_item_id], () => {
          // Update legacy stock
          if (poItem.stock_id) {
            db.run(`UPDATE stock SET quantity=quantity+?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
              [qty, poItem.stock_id, req.tenantId], () => {
              db.run(
                `INSERT INTO stock_transactions (stock_id, transaction_type, quantity_change, reference_id, notes, user_id)
                 VALUES (?, 'purchase', ?, ?, ?, ?)`,
                [poItem.stock_id, qty, po.id, `PO ${po.po_number}`, req.user.id]);
            });
          }

          // Update unified kitchen_items
          const kiId = poItem.kitchen_item_id || poItem.stock_id;
          db.get(`SELECT id, quantity_on_hand, cost_per_unit FROM kitchen_items WHERE id=?`, [kiId], (e2, ki) => {
            if (!ki) { if (--pending === 0) finish(); return; }
            const qBefore = ki.quantity_on_hand || 0;
            const qAfter = qBefore + qty;
            db.run(`UPDATE kitchen_items SET quantity_on_hand=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
              [qAfter, ki.id]);

            // Update cost if actual price differs (weighted average)
            if (actualPrice && actualPrice !== ki.cost_per_unit && qAfter > 0) {
              const newCost = ((qBefore * (ki.cost_per_unit || 0)) + (qty * actualPrice)) / qAfter;
              db.run(`UPDATE kitchen_items SET cost_per_unit=?, computed_cost_per_unit=? WHERE id=?`,
                [Math.round(newCost * 100) / 100, Math.round(newCost * 100) / 100, ki.id]);
            }

            db.run(
              `INSERT INTO inventory_transactions (kitchen_item_id, quantity_change, quantity_before, quantity_after, transaction_type, reference_id, reference_type, cost_at_transaction, notes, user_id, tenant_id)
               VALUES (?, ?, ?, ?, 'purchase', ?, 'purchase_order', ?, ?, ?, ?)`,
              [ki.id, qty, qBefore, qAfter, po.id, actualPrice || 0, `PO ${po.po_number}`, req.user.id, req.tenantId],
              () => { if (--pending === 0) finish(); }
            );
          });
        });
      });
    });

    function finish() {
      const newStatus = allReceived ? 'received' : 'partially_received';
      db.run(`UPDATE purchase_orders SET status=?, received_at=CURRENT_TIMESTAMP, actual_total_amount=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        [newStatus, totalActual, req.params.id], () => {
        db.get(`SELECT * FROM purchase_orders WHERE id=?`, [req.params.id], (e, row) => res.json({ ...row, status: newStatus, errors }));
      });
    }
  });
});

// ==================== REPORTING API (Extracted to routes/reports.js) ====================
const __SKIP_REPORTS_1 = true; if (!__SKIP_REPORTS_1) {

// Generate sales report
app.get('/api/reports/sales', (req, res) => {
  const { startDate, endDate, format } = req.query;

  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }

  db.all(`SELECT 
    o.*,
    COUNT(oi.id) as item_count,
    GROUP_CONCAT(mi.name, ', ') as items
    FROM orders o
    LEFT JOIN order_items oi ON o.id = oi.order_id
    LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
    WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.tenant_id = ?
    GROUP BY o.id
    ORDER BY o.created_at DESC`,
    [startDate, endDate, req.tenantId],
    (err, orders) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const summary = {
        total_orders: orders.length,
        total_revenue: orders.reduce((sum, o) => sum + parseFloat(o.total_amount || 0), 0),
        completed_orders: orders.filter(o => o.status === 'completed').length,
        cancelled_orders: orders.filter(o => o.status === 'cancelled').length
      };

      if (format === 'csv') {
        const csv = [
          ['Order Number', 'Date', 'Customer', 'Status', 'Total Amount', 'Items'].join(','),
          ...orders.map(o => [
            o.order_number,
            o.created_at,
            o.customer_name || o.customer_phone || 'Walk-in',
            o.status,
            o.total_amount,
            o.items || ''
          ].join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=sales-report-${startDate}-to-${endDate}.csv`);
        return res.send(csv);
      }

      res.json({ summary, orders });
    }
  );
});

// Generate inventory report
app.get('/api/reports/inventory', (req, res) => {
  const { format } = req.query;

  db.all(`SELECT 
    s.*,
    COUNT(DISTINCT mii.menu_item_id) as used_in_items
    FROM stock s
    LEFT JOIN menu_item_ingredients mii ON s.id = mii.stock_id
    WHERE s.tenant_id = ?
    GROUP BY s.id
    ORDER BY s.name`,
    [req.tenantId],
    (err, inventory) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const summary = {
        total_items: inventory.length,
        low_stock_count: inventory.filter(i => i.quantity <= i.min_threshold).length,
        total_value: inventory.reduce((sum, i) => sum + (parseFloat(i.quantity) * parseFloat(i.cost_per_unit || 0)), 0)
      };

      if (format === 'csv') {
        const csv = [
          ['Item Name', 'Quantity', 'Unit', 'Min Threshold', 'Cost Per Unit', 'Total Value', 'Status'].join(','),
          ...inventory.map(i => [
            i.name,
            i.quantity,
            i.unit,
            i.min_threshold,
            i.cost_per_unit || 0,
            (parseFloat(i.quantity) * parseFloat(i.cost_per_unit || 0)).toFixed(2),
            i.quantity <= i.min_threshold ? 'Low' : 'Good'
          ].join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=inventory-report.csv');
        return res.send(csv);
      }

      res.json({ summary, inventory });
    }
  );
});

// Generate customer report
app.get('/api/reports/customers', (req, res) => {
  const { format } = req.query;

  db.all(`SELECT 
    c.*,
    lp.points_balance,
    lp.tier,
    COUNT(DISTINCT o.id) as order_count,
    MAX(o.created_at) as last_order_date
    FROM customers c
    LEFT JOIN loyalty_points lp ON c.id = lp.customer_id
    LEFT JOIN orders o ON c.id = o.customer_id
    WHERE c.tenant_id = ?
    GROUP BY c.id
    ORDER BY c.total_spent DESC`,
    [req.tenantId],
    (err, customers) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      const summary = {
        total_customers: customers.length,
        active_customers: customers.filter(c => c.order_count > 0).length,
        total_loyalty_points: customers.reduce((sum, c) => sum + (parseInt(c.points_balance || 0)), 0)
      };

      if (format === 'csv') {
        const csv = [
          ['Name', 'Phone', 'Email', 'Total Orders', 'Total Spent', 'Loyalty Points', 'Tier', 'Last Order'].join(','),
          ...customers.map(c => [
            c.name,
            c.phone || '',
            c.email || '',
            c.order_count || 0,
            c.total_spent || 0,
            c.points_balance || 0,
            c.tier || 'Bronze',
            c.last_order_date || ''
          ].join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=customer-report.csv');
        return res.send(csv);
      }

      res.json({ summary, customers });
    }
  );
});

// Generate payment report
app.get('/api/reports/payments', (req, res) => {
  const { startDate, endDate, format } = req.query;

  let query = `SELECT 
    p.*,
    o.order_number,
    o.total_amount as order_total
    FROM payments p
    INNER JOIN orders o ON p.order_id = o.id
    WHERE p.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate && endDate) {
    query += ` AND DATE(p.created_at) BETWEEN ? AND ?`;
    params.push(startDate, endDate);
  }

  query += ` ORDER BY p.created_at DESC`;

  db.all(query, params, (err, payments) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const summary = {
      total_payments: payments.length,
      total_amount: payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0),
      by_method: {}
    };

    payments.forEach(p => {
      summary.by_method[p.payment_method] = (summary.by_method[p.payment_method] || 0) + parseFloat(p.amount || 0);
    });

    if (format === 'csv') {
      const csv = [
        ['Date', 'Order Number', 'Payment Method', 'Amount', 'Change', 'Status'].join(','),
        ...payments.map(p => [
          p.created_at,
          p.order_number,
          p.payment_method,
          p.amount,
          p.change_amount || 0,
          p.status
        ].join(','))
      ].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=payment-report-${startDate || 'all'}-${endDate || 'all'}.csv`);
      return res.send(csv);
    }

    res.json({ summary, payments });
  });
});

// ==================== DATA EXPORT & BACKUP API ====================

// Export all data as JSON
app.get('/api/export/all', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const exportData = {};

  const tables = ['menu_items', 'modifiers', 'stock', 'orders', 'order_items', 'customers', 'payments', 'loyalty_points', 'users'];

  const exportTable = (tableName) => {
    return new Promise((resolve, reject) => {
      db.all(`SELECT * FROM ${tableName}`, (err, rows) => {
        if (err) reject(err);
        else resolve({ [tableName]: rows });
      });
    });
  };

  Promise.all(tables.map(exportTable))
    .then(results => {
      results.forEach(result => {
        Object.assign(exportData, result);
      });

      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename=backup-${new Date().toISOString().split('T')[0]}.json`);
      res.json(exportData);
    })
    .catch(err => {
      res.status(500).json({ error: err.message });
    });
});

// Create database backup
app.post('/api/backup/create', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const backupDir = path.join(__dirname, 'backups');
  
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const backupFileName = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  const backupPath = path.join(backupDir, backupFileName);
  const dbPath = path.join(__dirname, 'database.sqlite');

  fs.copyFile(dbPath, backupPath, (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    res.json({
      message: 'Backup created successfully',
      filename: backupFileName,
      path: backupPath,
      size: fs.statSync(backupPath).size
    });
  });
});

// List all backups
app.get('/api/backup/list', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const backupDir = path.join(__dirname, 'backups');
  
  if (!fs.existsSync(backupDir)) {
    return res.json([]);
  }

  fs.readdir(backupDir, (err, files) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const backups = files
      .filter(f => f.endsWith('.db'))
      .map(f => {
        const filePath = path.join(backupDir, f);
        const stats = fs.statSync(filePath);
        return {
          filename: f,
          size: stats.size,
          created_at: stats.birthtime
        };
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json(backups);
  });
});

// Restore from backup
app.post('/api/backup/restore', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const { filename } = req.body;

  if (!filename) {
    return res.status(400).json({ error: 'Backup filename is required' });
  }

  const backupPath = path.join(__dirname, 'backups', filename);
  const dbPath = path.join(__dirname, 'database.sqlite');

  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: 'Backup file not found' });
  }

  const backupDir = path.join(__dirname, 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const currentBackup = `restore-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  const currentBackupPath = path.join(backupDir, currentBackup);
  
  fs.copyFile(dbPath, currentBackupPath, (err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to backup current database: ' + err.message });
    }

    fs.copyFile(backupPath, dbPath, (err) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to restore backup: ' + err.message });
      }

      res.json({
        message: 'Database restored successfully. Please restart the server.',
        restored_from: filename,
        current_backup: currentBackup
      });
    });
  });
});

// Download backup file
app.get('/api/backup/download/:filename', authenticateToken, requirePermission('backup.manage'), (req, res) => {
  const filename = req.params.filename;
  const backupPath = path.join(__dirname, 'backups', filename);

  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: 'Backup file not found' });
  }

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
  res.sendFile(path.resolve(backupPath));
});

} // end __SKIP_REPORTS_1

// ==================== ORDERS API ====================
const orderRoutes = require('./routes/orders')(db, { authenticateToken, requirePermission, emitUpdate, generateOrderNumber, calculateOrderTotals, orderLockService, notificationService, terminalContext, routeAndPrint });
app.use('/', orderRoutes);

// ==================== DASHBOARD API ====================
const dashboardRoutes = require('./routes/dashboard')(db, { authenticateToken });
app.use('/', dashboardRoutes);

const menuRoutes = require('./routes/menu')(db, { authenticateToken, requirePermission, emitUpdate, routeAndPrint });
app.use('/', menuRoutes);

const reportRoutes = require('./routes/reports')(db, { authenticateToken, requirePermission });
app.use('/', reportRoutes);

const publicRoutes = require('./routes/public')(db, { authenticateToken, emitUpdate, notificationService });
app.use('/', publicRoutes);

const tableRoutes = require('./routes/tables')(db, { authenticateToken, requirePermission, emitUpdate });
app.use('/', tableRoutes);

// ==================== MENU CATEGORIES API (Extracted to routes/menu.js) ====================
const __SKIP_MENU_2 = true; if (!__SKIP_MENU_2) {

// Get all menu categories (with hierarchy)
app.get('/api/menu-categories', (req, res) => {
  const { active_only, time } = req.query;
  let query = `SELECT mc.*, ps.name as station_name FROM menu_categories mc LEFT JOIN print_stations ps ON mc.print_station_id = ps.id`;
  const conditions = [];
  if (active_only === 'true') conditions.push('mc.is_active = 1');
  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY mc.display_order, mc.name';

  db.all(query, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });

    // If time filter, filter by availability
    let filtered = rows;
    if (time) {
      const now = new Date();
      const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const currentDay = days[now.getDay()];
      filtered = rows.filter(cat => {
        if (cat.available_from && cat.available_until) {
          if (currentTime < cat.available_from || currentTime > cat.available_until) return false;
        }
        if (cat.available_days) {
          const availDays = cat.available_days.split(',').map(d => d.trim());
          if (!availDays.includes(currentDay)) return false;
        }
        return true;
      });
    }

    // Build tree structure
    const buildTree = (items, parentId = null) => {
      return items
        .filter(item => item.parent_id === parentId)
        .map(item => ({
          ...item,
          children: buildTree(items, item.id)
        }));
    };
    const tree = buildTree(filtered);
    res.json({ categories: filtered, tree });
  });
});

// Get single menu category
app.get('/api/menu-categories/:id', (req, res) => {
  db.get(`SELECT mc.*, ps.name as station_name FROM menu_categories mc LEFT JOIN print_stations ps ON mc.print_station_id = ps.id WHERE mc.id = ? AND mc.tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Category not found' });
    res.json(row);
  });
});

// Create menu category
app.post('/api/menu-categories', (req, res) => {
  const { name, description, parent_id, display_order, icon, color, is_active, available_from, available_until, available_days, print_station_id } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO menu_categories (name, description, parent_id, display_order, icon, color, is_active, available_from, available_until, available_days, print_station_id, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description, parent_id || null, display_order || 0, icon, color, is_active !== undefined ? is_active : 1, available_from, available_until, available_days, print_station_id || null, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      emitUpdate('menu-categories:updated', null);
      res.status(201).json({ id: this.lastID, message: 'Category created' });
    }
  );
});

// Update menu category
app.put('/api/menu-categories/:id', (req, res) => {
  const { name, description, parent_id, display_order, icon, color, is_active, available_from, available_until, available_days, print_station_id } = req.body;

  db.run(`UPDATE menu_categories SET name=?, description=?, parent_id=?, display_order=?, icon=?, color=?, is_active=?, available_from=?, available_until=?, available_days=?, print_station_id=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [name, description, parent_id || null, display_order || 0, icon, color, is_active !== undefined ? is_active : 1, available_from, available_until, available_days, print_station_id || null, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Category not found' });
      emitUpdate('menu-categories:updated', null);
      res.json({ message: 'Category updated' });
    }
  );
});

// Delete menu category
app.delete('/api/menu-categories/:id', (req, res) => {
  // Set children to no parent, unlink items
  db.run(`UPDATE menu_categories SET parent_id = NULL WHERE parent_id = ? AND tenant_id = ?`, [req.params.id, req.tenantId]);
  db.run(`UPDATE menu_items SET category_id = NULL WHERE category_id = ? AND tenant_id = ?`, [req.params.id, req.tenantId]);
  db.run(`DELETE FROM menu_categories WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Category not found' });
    emitUpdate('menu-categories:updated', null);
    res.json({ message: 'Category deleted' });
  });
});

// Reorder categories
app.put('/api/menu-categories/reorder', (req, res) => {
  const { orders } = req.body; // [{id, display_order}]
  if (!orders || !Array.isArray(orders)) return res.status(400).json({ error: 'Orders array required' });
  
  const stmt = db.prepare(`UPDATE menu_categories SET display_order = ? WHERE id = ? AND tenant_id = ?`);
  orders.forEach(o => stmt.run([o.display_order, o.id, req.tenantId]));
  stmt.finalize();
  emitUpdate('menu-categories:updated', null);
  res.json({ message: 'Reordered' });
});

// ==================== DIETARY TAGS API ====================

// Get all dietary tags
app.get('/api/dietary-tags', (req, res) => {
  db.all(`SELECT * FROM dietary_tags WHERE tenant_id = ? ORDER BY type, name`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Create dietary tag
app.post('/api/dietary-tags', (req, res) => {
  const { name, type, icon, color } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO dietary_tags (name, type, icon, color, tenant_id) VALUES (?, ?, ?, ?, ?)`,
    [name, type || 'dietary', icon, color, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Tag created' });
    }
  );
});

// Delete dietary tag
app.delete('/api/dietary-tags/:id', (req, res) => {
  db.run(`DELETE FROM menu_item_tags WHERE tag_id = ?`, [req.params.id]);
  db.run(`DELETE FROM dietary_tags WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Tag not found' });
    res.json({ message: 'Tag deleted' });
  });
});

// Get tags for a menu item
app.get('/api/menu-items/:id/tags', (req, res) => {
  db.all(`SELECT dt.* FROM dietary_tags dt INNER JOIN menu_item_tags mit ON dt.id = mit.tag_id WHERE mit.menu_item_id = ? AND dt.tenant_id = ?`, [req.params.id, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Set tags for a menu item
app.post('/api/menu-items/:id/tags', (req, res) => {
  const { tag_ids } = req.body;
  const itemId = req.params.id;

  db.run(`DELETE FROM menu_item_tags WHERE menu_item_id = ?`, [itemId], () => {
    if (tag_ids && tag_ids.length > 0) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_tags (menu_item_id, tag_id) VALUES (?, ?)`);
      tag_ids.forEach(tagId => stmt.run([itemId, tagId]));
      stmt.finalize();
    }
    res.json({ message: 'Tags updated' });
  });
});

// ==================== MENU ITEM RECOMMENDATIONS CRUD ====================

const VALID_REC_TYPES = ['frequently_ordered', 'goes_well_with', 'upsell', 'addon', 'wine_pairing', 'food_pairing'];

// List recommendations for a menu item
app.get('/api/menu-items/:id/recommendations', authenticateToken, (req, res) => {
  db.all(
    `SELECT mir.*, mi.name, mi.price, mi.image_url, mi.description
     FROM menu_item_recommendations mir
     INNER JOIN menu_items mi ON mir.recommended_item_id = mi.id
     WHERE mir.menu_item_id = ? AND mir.tenant_id = ?
     ORDER BY mir.recommendation_type, mir.priority DESC`,
    [req.params.id, req.tenantId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// Create a recommendation
app.post('/api/menu-items/:id/recommendations', authenticateToken, (req, res) => {
  const { recommended_item_id, recommendation_type, priority } = req.body;
  if (!recommended_item_id) return res.status(400).json({ error: 'recommended_item_id is required' });
  if (recommendation_type && !VALID_REC_TYPES.includes(recommendation_type)) {
    return res.status(400).json({ error: `Invalid type. Must be one of: ${VALID_REC_TYPES.join(', ')}` });
  }

  db.run(
    `INSERT INTO menu_item_recommendations (menu_item_id, recommended_item_id, recommendation_type, priority, tenant_id)
     VALUES (?, ?, ?, ?, ?)`,
    [req.params.id, recommended_item_id, recommendation_type || 'frequently_ordered', parseInt(priority) || 0, req.tenantId],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, menu_item_id: parseInt(req.params.id), recommended_item_id, recommendation_type: recommendation_type || 'frequently_ordered', priority: parseInt(priority) || 0 });
    }
  );
});

// Update a recommendation
app.put('/api/menu-items/:id/recommendations/:recId', authenticateToken, (req, res) => {
  const { recommendation_type, priority } = req.body;
  if (recommendation_type && !VALID_REC_TYPES.includes(recommendation_type)) {
    return res.status(400).json({ error: `Invalid type. Must be one of: ${VALID_REC_TYPES.join(', ')}` });
  }

  const updates = [];
  const params = [];
  if (recommendation_type) { updates.push('recommendation_type = ?'); params.push(recommendation_type); }
  if (priority !== undefined) { updates.push('priority = ?'); params.push(parseInt(priority) || 0); }
  if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

  params.push(req.params.recId, req.params.id, req.tenantId);
  db.run(`UPDATE menu_item_recommendations SET ${updates.join(', ')} WHERE id = ? AND menu_item_id = ? AND tenant_id = ?`, params, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Recommendation not found' });
    res.json({ success: true });
  });
});

// Delete a recommendation
app.delete('/api/menu-items/:id/recommendations/:recId', authenticateToken, (req, res) => {
  db.run(
    `DELETE FROM menu_item_recommendations WHERE id = ? AND menu_item_id = ? AND tenant_id = ?`,
    [req.params.recId, req.params.id, req.tenantId],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Recommendation not found' });
      res.json({ success: true });
    }
  );
});

// ==================== MODIFIER GROUPS API ====================

// Get all modifier groups with their modifiers
app.get('/api/modifier-groups', (req, res) => {
  db.all(`SELECT * FROM modifier_groups WHERE tenant_id = ? ORDER BY display_order, name`, [req.tenantId], (err, groups) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT * FROM modifiers WHERE tenant_id = ? ORDER BY display_order, name`, [req.tenantId], (err, modifiers) => {
      if (err) return res.status(500).json({ error: err.message });

      const groupsWithModifiers = groups.map(g => ({
        ...g,
        modifiers: (modifiers || []).filter(m => m.group_id === g.id)
      }));
      res.json(groupsWithModifiers);
    });
  });
});

// Create modifier group
app.post('/api/modifier-groups', (req, res) => {
  const { name, display_order, is_required, min_selections, max_selections } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO modifier_groups (name, display_order, is_required, min_selections, max_selections, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
    [name, display_order || 0, is_required ? 1 : 0, min_selections || 0, max_selections || 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      emitUpdate('modifier-groups:updated', null);
      res.status(201).json({ id: this.lastID, message: 'Modifier group created' });
    }
  );
});

// Update modifier group
app.put('/api/modifier-groups/:id', (req, res) => {
  const { name, display_order, is_required, min_selections, max_selections } = req.body;

  db.run(`UPDATE modifier_groups SET name=?, display_order=?, is_required=?, min_selections=?, max_selections=? WHERE id=?`,
    [name, display_order || 0, is_required ? 1 : 0, min_selections || 0, max_selections || 0, req.params.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Modifier group not found' });
      emitUpdate('modifier-groups:updated', null);
      res.json({ message: 'Modifier group updated' });
    }
  );
});

// Delete modifier group
app.delete('/api/modifier-groups/:id', (req, res) => {
  db.run(`UPDATE modifiers SET group_id = NULL WHERE group_id = ?`, [req.params.id]);
  db.run(`DELETE FROM modifier_groups WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Modifier group not found' });
    emitUpdate('modifier-groups:updated', null);
    res.json({ message: 'Modifier group deleted' });
  });
});

// Get modifier groups for a menu item
app.get('/api/menu-items/:id/modifier-groups', (req, res) => {
  db.all(`SELECT mg.* FROM modifier_groups mg 
    INNER JOIN menu_item_modifier_groups mimg ON mg.id = mimg.modifier_group_id 
    WHERE mimg.menu_item_id = ? AND mg.tenant_id = ?
    ORDER BY mg.display_order`, [req.params.id, req.tenantId], (err, groups) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT * FROM modifiers WHERE group_id IN (${groups.map(() => '?').join(',') || '0'}) AND tenant_id = ?`, 
      [...groups.map(g => g.id), req.tenantId], (err, modifiers) => {
      if (err) return res.status(500).json({ error: err.message });
      const result = groups.map(g => ({
        ...g,
        modifiers: (modifiers || []).filter(m => m.group_id === g.id)
      }));
      res.json(result);
    });
  });
});

// Set modifier groups for a menu item
app.post('/api/menu-items/:id/modifier-groups', (req, res) => {
  const { group_ids } = req.body;
  const itemId = req.params.id;

  db.run(`DELETE FROM menu_item_modifier_groups WHERE menu_item_id = ?`, [itemId], () => {
    if (group_ids && group_ids.length > 0) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO menu_item_modifier_groups (menu_item_id, modifier_group_id) VALUES (?, ?)`);
      group_ids.forEach(gid => stmt.run([itemId, gid]));
      stmt.finalize();
    }
    res.json({ message: 'Modifier groups updated' });
  });
});

// ==================== COMBO MEALS API ====================

// Get all combo meals
app.get('/api/combo-meals', (req, res) => {
  db.all(`SELECT cm.*, mc.name as category_name FROM combo_meals cm LEFT JOIN menu_categories mc ON cm.category_id = mc.id WHERE cm.tenant_id = ? ORDER BY cm.name`, [req.tenantId], (err, combos) => {
    if (err) return res.status(500).json({ error: err.message });

    if (!combos || combos.length === 0) return res.json([]);

    const comboIds = combos.map(c => c.id);
    db.all(`SELECT cmi.*, mi.name as item_name, mi.price as item_price FROM combo_meal_items cmi
      INNER JOIN menu_items mi ON cmi.menu_item_id = mi.id
      WHERE cmi.combo_id IN (${comboIds.map(() => '?').join(',')})`, comboIds, (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = combos.map(c => ({
        ...c,
        items: (items || []).filter(i => i.combo_id === c.id)
      }));
      res.json(result);
    });
  });
});

// Get single combo meal
app.get('/api/combo-meals/:id', (req, res) => {
  db.get(`SELECT cm.*, mc.name as category_name FROM combo_meals cm LEFT JOIN menu_categories mc ON cm.category_id = mc.id WHERE cm.id = ? AND cm.tenant_id = ?`, [req.params.id, req.tenantId], (err, combo) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!combo) return res.status(404).json({ error: 'Combo meal not found' });

    db.all(`SELECT cmi.*, mi.name as item_name, mi.price as item_price FROM combo_meal_items cmi
      INNER JOIN menu_items mi ON cmi.menu_item_id = mi.id WHERE cmi.combo_id = ?`, [combo.id], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...combo, items: items || [] });
    });
  });
});

// Create combo meal
app.post('/api/combo-meals', (req, res) => {
  const { name, description, price, discount_type, discount_value, is_active, category_id, image_url, items } = req.body;
  if (!name || !price) return res.status(400).json({ error: 'Name and price are required' });

  db.run(`INSERT INTO combo_meals (name, description, price, discount_type, discount_value, is_active, category_id, image_url, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, description, price, discount_type || 'fixed', discount_value || 0, is_active !== undefined ? is_active : 1, category_id, image_url, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      const comboId = this.lastID;

      if (items && items.length > 0) {
        const stmt = db.prepare(`INSERT INTO combo_meal_items (combo_id, menu_item_id, is_required, group_name) VALUES (?, ?, ?, ?)`);
        items.forEach(item => stmt.run([comboId, item.menu_item_id, item.is_required !== undefined ? item.is_required : 1, item.group_name || null]));
        stmt.finalize();
      }
      emitUpdate('combo-meals:updated', null);
      res.status(201).json({ id: comboId, message: 'Combo meal created' });
    }
  );
});

// Update combo meal
app.put('/api/combo-meals/:id', (req, res) => {
  const { name, description, price, discount_type, discount_value, is_active, category_id, image_url, items } = req.body;

  db.run(`UPDATE combo_meals SET name=?, description=?, price=?, discount_type=?, discount_value=?, is_active=?, category_id=?, image_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [name, description, price, discount_type || 'fixed', discount_value || 0, is_active !== undefined ? is_active : 1, category_id, image_url, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Combo meal not found' });

      if (items !== undefined) {
        db.run(`DELETE FROM combo_meal_items WHERE combo_id = ?`, [req.params.id], () => {
          if (items.length > 0) {
            const stmt = db.prepare(`INSERT INTO combo_meal_items (combo_id, menu_item_id, is_required, group_name) VALUES (?, ?, ?, ?)`);
            items.forEach(item => stmt.run([req.params.id, item.menu_item_id, item.is_required !== undefined ? item.is_required : 1, item.group_name || null]));
            stmt.finalize();
          }
        });
      }
      emitUpdate('combo-meals:updated', null);
      res.json({ message: 'Combo meal updated' });
    }
  );
});

// Delete combo meal
app.delete('/api/combo-meals/:id', (req, res) => {
  db.run(`DELETE FROM combo_meals WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Combo meal not found' });
    emitUpdate('combo-meals:updated', null);
    res.json({ message: 'Combo meal deleted' });
  });
});

// ==================== COURSES API ====================

// Get all courses
app.get('/api/courses', (req, res) => {
  db.all(`SELECT * FROM courses WHERE tenant_id = ? ORDER BY display_order`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Create course
app.post('/api/courses', (req, res) => {
  const { name, display_order, default_fire_delay_minutes } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO courses (name, display_order, default_fire_delay_minutes, tenant_id) VALUES (?, ?, ?, ?)`,
    [name, display_order || 0, default_fire_delay_minutes || 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Course created' });
    }
  );
});

// Update course
app.put('/api/courses/:id', (req, res) => {
  const { name, display_order, default_fire_delay_minutes, is_active } = req.body;

  db.run(`UPDATE courses SET name=?, display_order=?, default_fire_delay_minutes=?, is_active=? WHERE id=? AND tenant_id=?`,
    [name, display_order || 0, default_fire_delay_minutes || 0, is_active !== undefined ? is_active : 1, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Course not found' });
      res.json({ message: 'Course updated' });
    }
  );
});

// Delete course
app.delete('/api/courses/:id', (req, res) => {
  db.run(`DELETE FROM courses WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Course not found' });
    res.json({ message: 'Course deleted' });
  });
});

// Get courses for an order
app.get('/api/orders/:id/courses', (req, res) => {
  db.all(`SELECT oc.*, c.name as course_name, c.display_order as course_display_order
    FROM order_courses oc
    INNER JOIN courses c ON oc.course_id = c.id
    WHERE oc.order_id = ? AND oc.tenant_id = ?
    ORDER BY c.display_order`, [req.params.id, req.tenantId], (err, courses) => {
    if (err) return res.status(500).json({ error: err.message });

    // Get items for each course
    db.all(`SELECT oi.*, mi.name as menu_item_name, c.name as course_name 
      FROM order_items oi
      INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
      LEFT JOIN courses c ON oi.course_id = c.id
      WHERE oi.order_id = ? AND oi.tenant_id = ?`, [req.params.id, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = (courses || []).map(oc => ({
        ...oc,
        items: (items || []).filter(i => i.course_id === oc.course_id)
      }));
      res.json(result);
    });
  });
});

// Fire a course
app.post('/api/orders/:id/courses/:courseId/fire', (req, res) => {
  const { id, courseId } = req.params;
  const { call_type } = req.body || {};
  
  const callTypeStr = call_type || null;
  db.run(`UPDATE order_courses SET status = 'fired', fired_at = CURRENT_TIMESTAMP, call_type = ? WHERE order_id = ? AND course_id = ? AND tenant_id = ?`,
    [callTypeStr, id, courseId, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Course not found for this order' });
      
      // Trigger docket routing for this course
      routeAndPrint(parseInt(id), parseInt(courseId));
      
      // Get course name and table info for KDS
      db.get(`SELECT c.name as course_name, o.table_id, o.order_number, rt.table_number
              FROM order_courses oc
              INNER JOIN courses c ON oc.course_id = c.id
              INNER JOIN orders o ON oc.order_id = o.id
              LEFT JOIN restaurant_tables rt ON o.table_id = rt.id
              WHERE oc.order_id = ? AND oc.course_id = ?`, [id, courseId], (err, info) => {
        const fireData = {
          order_id: parseInt(id),
          course_id: parseInt(courseId),
          status: 'fired',
          call_type: callTypeStr,
          course_name: info?.course_name,
          table_number: info?.table_number,
          order_number: info?.order_number
        };
        emitUpdate('order-courses:updated', fireData);
        emitUpdate('course:fired', fireData);
        emitUpdate('orders:updated', null);
      });
      
      res.json({ message: 'Course fired', call_type: callTypeStr });
    }
  );
});

// Update course status
app.put('/api/orders/:id/courses/:courseId/status', (req, res) => {
  const { id, courseId } = req.params;
  const { status } = req.body;
  const validStatuses = ['waiting', 'fired', 'preparing', 'ready', 'served'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });

  let extraFields = '';
  if (status === 'fired') extraFields = ', fired_at = CURRENT_TIMESTAMP';
  if (status === 'ready') extraFields = ', ready_at = CURRENT_TIMESTAMP';
  if (status === 'served') extraFields = ', served_at = CURRENT_TIMESTAMP';

  db.run(`UPDATE order_courses SET status = ?${extraFields} WHERE order_id = ? AND course_id = ? AND tenant_id = ?`,
    [status, id, courseId, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      
      emitUpdate('order-courses:updated', { order_id: parseInt(id), course_id: parseInt(courseId), status });
      emitUpdate('orders:updated', null);

      // Auto-fire next course if current is served
      if (status === 'served') {
        autoFireNextCourse(parseInt(id), parseInt(courseId));
      }

      res.json({ message: 'Course status updated' });
    }
  );
});

// Auto-fire next course after delay
function autoFireNextCourse(orderId, completedCourseId) {
  // Get all courses for this order, find the next waiting one
  db.all(`SELECT oc.*, c.display_order, c.default_fire_delay_minutes 
    FROM order_courses oc 
    INNER JOIN courses c ON oc.course_id = c.id 
    WHERE oc.order_id = ? 
    ORDER BY c.display_order`, [orderId], (err, courses) => {
    if (err || !courses) return;

    const completedIdx = courses.findIndex(c => c.course_id === completedCourseId);
    if (completedIdx === -1) return;

    // Find next waiting course
    const nextCourse = courses.find((c, idx) => idx > completedIdx && c.status === 'waiting');
    if (!nextCourse) return;

    const delay = (nextCourse.auto_fire_delay_minutes || nextCourse.default_fire_delay_minutes || 0) * 60 * 1000;

    if (delay <= 0) {
      // Fire immediately
      db.run(`UPDATE order_courses SET status = 'fired', fired_at = CURRENT_TIMESTAMP WHERE order_id = ? AND course_id = ?`,
        [orderId, nextCourse.course_id], (err) => {
        if (!err) {
          routeAndPrint(orderId, nextCourse.course_id);
          emitUpdate('order-courses:updated', { order_id: orderId, course_id: nextCourse.course_id, status: 'fired' });
          emitUpdate('orders:updated', null);
        }
      });
    } else {
      // Schedule auto-fire
      setTimeout(() => {
        // Check if still waiting (user may have manually fired)
        db.get(`SELECT status FROM order_courses WHERE order_id = ? AND course_id = ?`, [orderId, nextCourse.course_id], (err, row) => {
          if (!err && row && row.status === 'waiting') {
            db.run(`UPDATE order_courses SET status = 'fired', fired_at = CURRENT_TIMESTAMP WHERE order_id = ? AND course_id = ?`,
              [orderId, nextCourse.course_id], (err) => {
              if (!err) {
                routeAndPrint(orderId, nextCourse.course_id);
                emitUpdate('order-courses:updated', { order_id: orderId, course_id: nextCourse.course_id, status: 'fired' });
                emitUpdate('orders:updated', null);
              }
            });
          }
        });
      }, delay);
    }
  });
}

} // end __SKIP_MENU_2

// ==================== PRINT STATIONS API ====================

// Get all print stations
app.get('/api/print-stations', (req, res) => {
  db.all(`SELECT * FROM print_stations WHERE tenant_id = ? ORDER BY display_order, name`, [req.tenantId], (err, stations) => {
    if (err) return res.status(500).json({ error: err.message });

    // Get category mappings for each station
    db.all(`SELECT psc.*, mc.name as category_name FROM print_station_categories psc
      INNER JOIN menu_categories mc ON psc.category_id = mc.id
      INNER JOIN print_stations ps ON psc.station_id = ps.id
      WHERE ps.tenant_id = ?`, [req.tenantId], (err, mappings) => {
      if (err) return res.status(500).json({ error: err.message });

      const result = (stations || []).map(s => ({
        ...s,
        categories: (mappings || []).filter(m => m.station_id === s.id)
      }));
      res.json(result);
    });
  });
});

// Create print station
app.post('/api/print-stations', (req, res) => {
  const { name, station_type, printer_type, printer_ip, printer_port, is_active, print_header, display_order } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  db.run(`INSERT INTO print_stations (name, station_type, printer_type, printer_ip, printer_port, is_active, print_header, display_order, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [name, station_type || 'kitchen', printer_type || 'screen', printer_ip, printer_port || 9100, is_active !== undefined ? is_active : 1, print_header, display_order || 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Print station created' });
    }
  );
});

// Update print station
app.put('/api/print-stations/:id', (req, res) => {
  const { name, station_type, printer_type, printer_ip, printer_port, is_active, print_header, display_order } = req.body;

  db.run(`UPDATE print_stations SET name=?, station_type=?, printer_type=?, printer_ip=?, printer_port=?, is_active=?, print_header=?, display_order=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?`,
    [name, station_type || 'kitchen', printer_type || 'screen', printer_ip, printer_port || 9100, is_active !== undefined ? is_active : 1, print_header, display_order || 0, req.params.id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Print station not found' });
      res.json({ message: 'Print station updated' });
    }
  );
});

// Delete print station
app.delete('/api/print-stations/:id', (req, res) => {
  db.run(`DELETE FROM print_stations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Print station not found' });
    res.json({ message: 'Print station deleted' });
  });
});

// Get categories for a station
app.get('/api/print-stations/:id/categories', (req, res) => {
  db.all(`SELECT psc.*, mc.name as category_name FROM print_station_categories psc
    INNER JOIN menu_categories mc ON psc.category_id = mc.id
    WHERE psc.station_id = ?`, [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Update categories for a station
app.put('/api/print-stations/:id/categories', (req, res) => {
  const { category_ids } = req.body;
  const stationId = req.params.id;

  db.run(`DELETE FROM print_station_categories WHERE station_id = ?`, [stationId], () => {
    if (category_ids && category_ids.length > 0) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO print_station_categories (station_id, category_id) VALUES (?, ?)`);
      category_ids.forEach(cid => stmt.run([stationId, cid]));
      stmt.finalize();
    }
    res.json({ message: 'Station categories updated' });
  });
});

// Test print
app.post('/api/print-stations/:id/test', (req, res) => {
  db.get(`SELECT * FROM print_stations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, station) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!station) return res.status(404).json({ error: 'Station not found' });

    const docketContent = `=== TEST PRINT ===\nStation: ${station.name}\nType: ${station.station_type}\nTime: ${new Date().toLocaleString()}\n=== END TEST ===`;

    if (station.printer_type === 'thermal' || station.printer_type === 'both') {
      // For thermal printer, attempt TCP connection
      if (station.printer_ip) {
        const net = require('net');
        const client = new net.Socket();
        client.connect(station.printer_port || 9100, station.printer_ip, () => {
          // ESC/POS: Initialize + text + cut
          const escInit = Buffer.from([0x1B, 0x40]); // Initialize
          const escCut = Buffer.from([0x1D, 0x56, 0x00]); // Cut paper
          client.write(Buffer.concat([escInit, Buffer.from(docketContent + '\n\n\n'), escCut]));
          client.end();
        });
        client.on('error', (connectErr) => {
          console.log(`Printer connection error for ${station.name}:`, connectErr.message);
        });
      }
    }
    
    if (station.printer_type === 'screen' || station.printer_type === 'both') {
      emitUpdate('station:test-print', { station_id: station.id, content: docketContent });
    }

    // Log the print job
    db.run(`INSERT INTO print_jobs (order_id, station_id, status, docket_content, tenant_id) VALUES (0, ?, 'printed', ?, ?)`,
      [station.id, docketContent, req.tenantId]);

    res.json({ message: 'Test print sent', content: docketContent });
  });
});

// Get print jobs
app.get('/api/print-jobs', (req, res) => {
  const { station_id, status, limit: queryLimit } = req.query;
  let query = `SELECT pj.*, ps.name as station_name, o.order_number 
    FROM print_jobs pj 
    LEFT JOIN print_stations ps ON pj.station_id = ps.id
    LEFT JOIN orders o ON pj.order_id = o.id WHERE pj.tenant_id = ?`;
  const params = [req.tenantId];

  if (station_id) { query += ` AND pj.station_id = ?`; params.push(station_id); }
  if (status) { query += ` AND pj.status = ?`; params.push(status); }
  query += ` ORDER BY pj.created_at DESC LIMIT ?`;
  params.push(queryLimit || 100);

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Retry print job
app.post('/api/print-jobs/:id/retry', (req, res) => {
  db.get(`SELECT pj.*, ps.* FROM print_jobs pj INNER JOIN print_stations ps ON pj.station_id = ps.id WHERE pj.id = ? AND pj.tenant_id = ?`, [req.params.id, req.tenantId], (err, job) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!job) return res.status(404).json({ error: 'Print job not found' });

    // Re-send to station
    if (job.printer_type === 'screen' || job.printer_type === 'both') {
      emitUpdate(`station:${job.station_id}:docket`, { content: job.docket_content, order_id: job.order_id });
    }
    if ((job.printer_type === 'thermal' || job.printer_type === 'both') && job.printer_ip) {
      const net = require('net');
      const client = new net.Socket();
      client.connect(job.printer_port || 9100, job.printer_ip, () => {
        const escInit = Buffer.from([0x1B, 0x40]);
        const escCut = Buffer.from([0x1D, 0x56, 0x00]);
        client.write(Buffer.concat([escInit, Buffer.from(job.docket_content + '\n\n\n'), escCut]));
        client.end();
      });
      client.on('error', () => {});
    }

    db.run(`UPDATE print_jobs SET status = 'sent', retry_count = retry_count + 1 WHERE id = ?`, [req.params.id]);
    res.json({ message: 'Print job retried' });
  });
});

// Docket routing function
function routeAndPrint(orderId, courseId) {
  // Get items for this order and course, with their station routing
  db.all(`SELECT oi.*, mi.name as menu_item_name, mi.category_id, mi.print_station_id as item_station_id,
    mc.print_station_id as category_station_id, mc.name as category_name,
    o.order_number, o.customer_name
    FROM order_items oi
    INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
    INNER JOIN orders o ON oi.order_id = o.id
    LEFT JOIN menu_categories mc ON mi.category_id = mc.id
    WHERE oi.order_id = ? AND (oi.course_id = ? OR ? IS NULL)`,
    [orderId, courseId, courseId], (err, items) => {
    if (err || !items || items.length === 0) return;

    // Get all active stations
    db.all(`SELECT ps.*, psc.category_id FROM print_stations ps
      LEFT JOIN print_station_categories psc ON ps.id = psc.station_id
      WHERE ps.is_active = 1`, (err, stationData) => {
      if (err || !stationData) return;

      // Build station lookup: category_id -> station_id
      const categoryToStation = {};
      stationData.forEach(sd => {
        if (sd.category_id) categoryToStation[sd.category_id] = sd.id;
      });

      // Get unique stations
      const stations = {};
      stationData.forEach(sd => {
        if (!stations[sd.id]) stations[sd.id] = { ...sd, categories: [] };
      });

      // Find expo station
      const expoStation = Object.values(stations).find(s => s.station_type === 'expo');

      // Route items to stations
      const stationItems = {};
      items.forEach(item => {
        let stationId = item.item_station_id || categoryToStation[item.category_id] || (expoStation ? expoStation.id : null);
        if (!stationId) return;

        if (!stationItems[stationId]) stationItems[stationId] = [];
        stationItems[stationId].push(item);
      });

      // Always send full ticket to expo
      if (expoStation && !stationItems[expoStation.id]) {
        stationItems[expoStation.id] = items;
      } else if (expoStation) {
        stationItems[expoStation.id] = items; // Full ticket
      }

      // Get course name
      db.get(`SELECT name FROM courses WHERE id = ?`, [courseId], (err, course) => {
        const courseName = course ? course.name : 'All Items';

        // Generate and send dockets
        Object.keys(stationItems).forEach(sid => {
          const stationId = parseInt(sid);
          const station = stations[stationId];
          if (!station) return;

          const docketItems = stationItems[stationId];
          const orderNum = docketItems[0]?.order_number || `#${orderId}`;
          const customerName = docketItems[0]?.customer_name || 'Walk-in';

          let docket = '';
          if (station.print_header) docket += station.print_header + '\n';
          docket += `================================\n`;
          docket += `Order: ${orderNum}\n`;
          docket += `Customer: ${customerName}\n`;
          docket += `Station: ${station.name}\n`;
          docket += `Course: ${courseName}\n`;
          docket += `Time: ${new Date().toLocaleTimeString()}\n`;
          docket += `================================\n`;
          docketItems.forEach(item => {
            docket += `${item.quantity}x ${item.menu_item_name}\n`;
            if (item.special_instructions) docket += `   ** ${item.special_instructions}\n`;
          });
          docket += `================================\n`;

          // Save print job
          db.run(`INSERT INTO print_jobs (order_id, station_id, course_id, status, docket_content) VALUES (?, ?, ?, 'sent', ?)`,
            [orderId, stationId, courseId, docket]);

          // Send to screen
          if (station.printer_type === 'screen' || station.printer_type === 'both') {
            emitUpdate(`station:${stationId}:docket`, { content: docket, order_id: orderId, course_id: courseId });
            emitUpdate('station:docket', { station_id: stationId, content: docket, order_id: orderId, course_id: courseId });
          }

          // Send to thermal printer
          if ((station.printer_type === 'thermal' || station.printer_type === 'both') && station.printer_ip) {
            try {
              const net = require('net');
              const client = new net.Socket();
              client.connect(station.printer_port || 9100, station.printer_ip, () => {
                const escInit = Buffer.from([0x1B, 0x40]);
                const escCut = Buffer.from([0x1D, 0x56, 0x00]);
                client.write(Buffer.concat([escInit, Buffer.from(docket + '\n\n\n'), escCut]));
                client.end();
                db.run(`UPDATE print_jobs SET status = 'printed', printed_at = CURRENT_TIMESTAMP WHERE order_id = ? AND station_id = ? AND course_id = ?`,
                  [orderId, stationId, courseId]);
              });
              client.on('error', (err) => {
                console.error(`Print error for station ${station.name}:`, err.message);
                db.run(`UPDATE print_jobs SET status = 'failed' WHERE order_id = ? AND station_id = ? AND course_id = ?`,
                  [orderId, stationId, courseId]);
              });
            } catch (e) {
              console.error('Print error:', e);
            }
          }
        });
      });
    });
  });
}

// Get station-specific orders (for kitchen station displays)
app.get('/api/stations/:stationId/orders', (req, res) => {
  const stationId = req.params.stationId;

  db.all(`SELECT DISTINCT o.id, o.order_number, o.customer_name, o.status, o.created_at, o.total_amount,
    oc.course_id, oc.status as course_status, oc.fired_at, c.name as course_name
    FROM orders o
    INNER JOIN order_items oi ON o.id = oi.order_id
    INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
    LEFT JOIN order_courses oc ON o.id = oc.order_id AND oi.course_id = oc.course_id
    LEFT JOIN courses c ON oc.course_id = c.id
    WHERE o.status IN ('pending', 'preparing', 'ready')
    AND o.tenant_id = ?
    AND (
      mi.print_station_id = ?
      OR mi.category_id IN (SELECT category_id FROM print_station_categories WHERE station_id = ?)
    )
    AND (oc.status = 'fired' OR oc.status = 'preparing' OR oc.status = 'ready' OR oc.status IS NULL)
    ORDER BY o.created_at ASC`, [req.tenantId, stationId, stationId], (err, orders) => {
    if (err) return res.status(500).json({ error: err.message });

    if (!orders || orders.length === 0) return res.json([]);

    const orderIds = [...new Set(orders.map(o => o.id))];
    db.all(`SELECT oi.*, mi.name as menu_item_name, mi.preparation_time, mi.print_station_id as item_station_id,
      mi.category_id, oi.special_instructions,
      c.name as course_name
      FROM order_items oi
      INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
      LEFT JOIN courses c ON oi.course_id = c.id
      WHERE oi.order_id IN (${orderIds.map(() => '?').join(',')})
      AND (
        mi.print_station_id = ?
        OR mi.category_id IN (SELECT category_id FROM print_station_categories WHERE station_id = ?)
      )`, [...orderIds, stationId, stationId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      // Get tags for allergen display
      const itemMenuIds = [...new Set((items || []).map(i => i.menu_item_id))];
      if (itemMenuIds.length === 0) return res.json([]);

      db.all(`SELECT mit.menu_item_id, dt.* FROM menu_item_tags mit
        INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
        WHERE dt.type = 'allergen' AND mit.menu_item_id IN (${itemMenuIds.map(() => '?').join(',')})`, 
        itemMenuIds, (err, allergens) => {
        if (err) return res.status(500).json({ error: err.message });

        const uniqueOrders = [];
        const seen = new Set();
        orders.forEach(o => {
          if (!seen.has(o.id)) {
            seen.add(o.id);
            uniqueOrders.push({
              ...o,
              items: (items || []).filter(i => i.order_id === o.id).map(item => ({
                ...item,
                allergens: (allergens || []).filter(a => a.menu_item_id === item.menu_item_id)
              }))
            });
          }
        });
        res.json(uniqueOrders);
      });
    });
  });
});

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('join-tenant', (tenantId) => {
    if (tenantId) {
      socket.join(`tenant:${tenantId}`);
    }
  });
  
  // Allow station displays to join station-specific rooms
  socket.on('join-station', (stationId) => {
    socket.join(`station-${stationId}`);
    console.log(`Client ${socket.id} joined station-${stationId}`);
  });

  // Order-specific rooms for real-time tracking
  socket.on('join:order', (orderNumber) => {
    if (orderNumber) {
      socket.join(`order:${orderNumber}`);
    }
  });

  socket.on('leave:order', (orderNumber) => {
    if (orderNumber) {
      socket.leave(`order:${orderNumber}`);
    }
  });

  // ── Multi-terminal: terminal joins its own room ──────────────────────────
  socket.on('terminal:join', ({ terminalId, terminalCode }) => {
    if (!terminalId || !terminalCode) return;
    socket._terminalId   = terminalId;
    socket._terminalCode = terminalCode;
    socket.join(`terminal:${terminalCode}`);

    // Notify peers in the same tenant room that this terminal is now online
    const tenantRoom = [...socket.rooms].find(r => r.startsWith('tenant:'));
    if (tenantRoom) {
      socket.to(tenantRoom).emit('terminal:peer-joined', { terminalCode });
    }
  });

  // ── WebRTC signaling relay ────────────────────────────────────────────────
  socket.on('terminal:peer-signal', ({ to, signal }) => {
    if (!to || !signal) return;
    io.to(`terminal:${to}`).emit('terminal:peer-signal', {
      from:   socket._terminalCode,
      signal,
    });
  });

  // ── Leader election: relay election messages to tenant room ──────────────
  socket.on('terminal:election-msg', (msg) => {
    const tenantRoom = [...socket.rooms].find(r => r.startsWith('tenant:'));
    if (tenantRoom) {
      socket.to(tenantRoom).emit('terminal:election-msg', msg);
    }
  });

  // ── Leader claim: update DB + broadcast to tenant ─────────────────────────
  socket.on('terminal:leader-claim', ({ terminalId, terminalCode }) => {
    if (!terminalId) return;

    // Extract tenant from room membership
    const tenantRoom = [...socket.rooms].find(r => r.startsWith('tenant:'));
    const tenantId   = tenantRoom ? parseInt(tenantRoom.split(':')[1]) : null;

    if (tenantId) {
      // Clear previous leader, set new one
      db.run(`UPDATE terminals SET is_leader = 0, leader_since = NULL WHERE tenant_id = ?`, [tenantId]);
      db.run(
        `UPDATE terminals SET is_leader = 1, leader_since = CURRENT_TIMESTAMP WHERE id = ?`,
        [terminalId]
      );

      // Broadcast to all terminals in the tenant
      io.to(tenantRoom).emit('terminal:leader-elected', { leaderId: terminalId, leaderCode: terminalCode });
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);

    // If the disconnected socket was a terminal, notify peers and trigger re-election if it was leader
    if (socket._terminalCode) {
      const tenantRoom = [...socket.rooms].find(r => r.startsWith('tenant:'));
      if (tenantRoom) {
        socket.to(tenantRoom).emit('terminal:peer-left', { terminalCode: socket._terminalCode });

        // Check if this terminal was the leader
        if (socket._terminalId) {
          db.get(
            `SELECT is_leader FROM terminals WHERE id = ?`,
            [socket._terminalId],
            (err, row) => {
              if (!err && row?.is_leader) {
                // Clear leadership and ask remaining terminals to elect a new leader
                db.run(`UPDATE terminals SET is_leader = 0, leader_since = NULL WHERE id = ?`, [socket._terminalId]);
                io.to(tenantRoom).emit('terminal:start-election');
              }
            }
          );
        }
      }
    }
  });
});

// Helper function to emit real-time updates
// ==================== ORDER SPLITS API (Extracted to routes/orders.js) ====================
const __SKIP_ORDERS_2 = true; if (!__SKIP_ORDERS_2) {

// Create splits from order
app.post('/api/orders/:id/split', authenticateToken, (req, res) => {
  const orderId = req.params.id;
  const { splits } = req.body; // Array of { split_number, seat_number, items: [{ order_item_id, quantity }] }

  if (!splits || splits.length === 0) {
    return res.status(400).json({ error: 'Splits are required' });
  }

  // Get order
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Get all order items
    db.all(`SELECT * FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, orderItems) => {
      if (err) return res.status(500).json({ error: err.message });

      // Calculate totals for each split
      const splitPromises = splits.map(split => {
        return new Promise((resolve, reject) => {
          let splitSubtotal = 0;
          const splitItems = [];

          split.items.forEach(splitItem => {
            const orderItem = orderItems.find(oi => oi.id === splitItem.order_item_id);
            if (orderItem) {
              const qty = Math.min(splitItem.quantity || orderItem.quantity, orderItem.quantity);
              splitSubtotal += orderItem.price * qty;
              splitItems.push({ order_item_id: orderItem.id, quantity: qty });
            }
          });

          // Calculate tax, discount proportionally
          const proportion = order.subtotal > 0 ? (splitSubtotal / order.subtotal) : 0;
          const splitTax = (order.tax_amount || 0) * proportion;
          const splitDiscount = (order.discount_amount || 0) * proportion;
          const splitServiceCharge = (order.service_charge || 0) * proportion;
          const splitTip = (order.tip_amount || 0) * proportion;
          const splitTotal = splitSubtotal - splitDiscount + (order.tax_inclusive ? 0 : splitTax) + splitServiceCharge + splitTip;

          // Create split
          db.run(`INSERT INTO order_splits (order_id, split_number, seat_number, subtotal, tax_amount, discount_amount, service_charge, tip_amount, total_amount, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [orderId, split.split_number, split.seat_number || null, splitSubtotal, splitTax, splitDiscount, splitServiceCharge, splitTip, splitTotal, req.tenantId],
            function(err) {
              if (err) return reject(err);
              const splitId = this.lastID;

              // Create split items
              const stmt = db.prepare(`INSERT INTO order_split_items (split_id, order_item_id, quantity, tenant_id) VALUES (?, ?, ?, ?)`);
              splitItems.forEach(item => stmt.run([splitId, item.order_item_id, item.quantity, req.tenantId]));
              stmt.finalize();

              resolve({ split_id: splitId, ...split, total_amount: splitTotal });
            }
          );
        });
      });

      Promise.all(splitPromises).then(results => {
        emitUpdate('orders:updated', null);
        res.json({ message: 'Order split successfully', splits: results });
      }).catch(err => res.status(500).json({ error: err.message }));
    });
  });
});

// Get splits for order
app.get('/api/orders/:id/splits', authenticateToken, (req, res) => {
  const orderId = req.params.id;

  db.all(`SELECT * FROM order_splits WHERE order_id = ? AND tenant_id = ? ORDER BY split_number`, [orderId, req.tenantId], (err, splits) => {
    if (err) return res.status(500).json({ error: err.message });

    const splitPromises = splits.map(split => {
      return new Promise((resolve) => {
        db.all(`SELECT osi.*, oi.menu_item_id, mi.name as menu_item_name
                FROM order_split_items osi
                INNER JOIN order_items oi ON osi.order_item_id = oi.id
                INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
                WHERE osi.split_id = ? AND osi.tenant_id = ?`, [split.id, req.tenantId], (err, items) => {
          resolve({ ...split, items: items || [] });
        });
      });
    });

    Promise.all(splitPromises).then(splitsWithItems => {
      res.json(splitsWithItems);
    });
  });
});

// Process payment for specific split
app.post('/api/orders/:id/splits/:splitId/payment', authenticateToken, (req, res) => {
  const { id: orderId, splitId } = req.params;
  const { payments } = req.body;

  db.get(`SELECT * FROM order_splits WHERE id = ? AND order_id = ? AND tenant_id = ?`, [splitId, orderId, req.tenantId], (err, split) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!split) return res.status(404).json({ error: 'Split not found' });
    if (split.status === 'paid') return res.status(400).json({ error: 'Split already paid' });

    const totalPaid = payments.reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
    if (totalPaid < split.total_amount) {
      return res.status(400).json({ error: 'Insufficient payment amount' });
    }

    // Create payment records for this split
    const paymentPromises = payments.map(payment => {
      return new Promise((resolve, reject) => {
        db.run(`INSERT INTO payments (order_id, payment_method, amount, status, change_amount, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          [orderId, payment.payment_method, payment.amount, 'completed', totalPaid - split.total_amount, req.tenantId],
          function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
          }
        );
      });
    });

    Promise.all(paymentPromises).then(() => {
      // Mark split as paid
      db.run(`UPDATE order_splits SET status = 'paid' WHERE id = ? AND tenant_id = ?`, [splitId, req.tenantId], (err) => {
        if (err) return res.status(500).json({ error: err.message });

        // Check if all splits are paid
        db.all(`SELECT status FROM order_splits WHERE order_id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, allSplits) => {
          if (!err && allSplits.every(s => s.status === 'paid')) {
            db.run(`UPDATE orders SET status = 'completed' WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId]);
          }

          emitUpdate('orders:updated', null);
          res.json({ message: 'Split payment processed successfully', change_amount: totalPaid - split.total_amount });
        });
      });
    }).catch(err => res.status(500).json({ error: err.message }));
  });
});
} // end __SKIP_ORDERS_2

// ==================== TABLE TRANSFER API (Extracted to routes/tables.js) ====================
const __SKIP_TABLES_1 = true; if (!__SKIP_TABLES_1) {

// Transfer order to different table
app.post('/api/orders/:id/transfer', authenticateToken, requirePermission('tables.transfer'), (req, res) => {
  const orderId = req.params.id;
  const { to_table_id, reason } = req.body;
  const userId = req.user?.id;

  if (!to_table_id) {
    return res.status(400).json({ error: 'Target table ID is required' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!order.table_id) return res.status(400).json({ error: 'Order is not a dine-in order' });

    db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [to_table_id, req.tenantId], (err, targetTable) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!targetTable) return res.status(404).json({ error: 'Target table not found' });
      if (targetTable.status === 'occupied' && targetTable.current_order_id !== orderId) {
        return res.status(400).json({ error: 'Target table is already occupied' });
      }

      const fromTableId = order.table_id;

      // Update order
      db.run(`UPDATE orders SET table_id = ?, transferred_from_table_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
        [to_table_id, fromTableId, orderId, req.tenantId], (err) => {
          if (err) return res.status(500).json({ error: err.message });

          // Update table sessions
          db.run(`UPDATE table_sessions SET table_id = ? WHERE order_id = ? AND closed_at IS NULL AND tenant_id = ?`, [to_table_id, orderId, req.tenantId]);

          // Update table statuses
          db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0 WHERE id = ? AND tenant_id = ?`, [fromTableId, req.tenantId]);
          db.run(`UPDATE restaurant_tables SET status = 'occupied', current_order_id = ? WHERE id = ? AND tenant_id = ?`, [orderId, to_table_id, req.tenantId]);

          // Log transfer
          db.run(`INSERT INTO table_transfers (order_id, from_table_id, to_table_id, transferred_by, reason, tenant_id)
                  VALUES (?, ?, ?, ?, ?, ?)`,
            [orderId, fromTableId, to_table_id, userId, reason || null, req.tenantId]);

          emitUpdate('tables:updated', null);
          emitUpdate('orders:updated', null);
          res.json({ message: 'Order transferred successfully' });
        }
      );
    });
  });
});

// Merge two orders
app.post('/api/orders/:id/merge', authenticateToken, requirePermission('tables.transfer'), (req, res) => {
  const primaryOrderId = req.params.id;
  const { source_order_id } = req.body;
  const userId = req.user?.id;

  if (!source_order_id) {
    return res.status(400).json({ error: 'Source order ID is required' });
  }

  if (primaryOrderId === source_order_id) {
    return res.status(400).json({ error: 'Cannot merge order with itself' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [primaryOrderId, req.tenantId], (err, primaryOrder) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!primaryOrder) return res.status(404).json({ error: 'Primary order not found' });

    db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [source_order_id, req.tenantId], (err, sourceOrder) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!sourceOrder) return res.status(404).json({ error: 'Source order not found' });
      if (sourceOrder.status === 'completed' || sourceOrder.status === 'cancelled') {
        return res.status(400).json({ error: 'Cannot merge completed or cancelled orders' });
      }

      // Get source order items
      db.all(`SELECT * FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [source_order_id, req.tenantId], (err, sourceItems) => {
        if (err) return res.status(500).json({ error: err.message });

        // Move items to primary order
        db.run(`UPDATE order_items SET order_id = ? WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [primaryOrderId, source_order_id, req.tenantId], (err) => {
          if (err) return res.status(500).json({ error: err.message });

          // Recalculate primary order totals
          db.get(`SELECT SUM(price * quantity) as total FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [primaryOrderId, req.tenantId], (err, row) => {
            if (err) return res.status(500).json({ error: err.message });

            // Update primary order with merged totals (simplified - should use calculateOrderTotals)
            const newTotal = (parseFloat(primaryOrder.total_amount) || 0) + (parseFloat(sourceOrder.total_amount) || 0);
            db.run(`UPDATE orders SET 
                    total_amount = ?,
                    subtotal = COALESCE(subtotal, 0) + COALESCE((SELECT subtotal FROM orders WHERE id = ? AND tenant_id = ?), 0),
                    merged_with_order_id = ?,
                    updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND tenant_id = ?`,
              [newTotal, source_order_id, req.tenantId, source_order_id, primaryOrderId, req.tenantId], (err) => {
                if (err) return res.status(500).json({ error: err.message });

                // Close source order
                db.run(`UPDATE orders SET status = 'cancelled', cancel_reason = 'Merged into order ' || ?, cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ? WHERE id = ? AND tenant_id = ?`,
                  [primaryOrder.order_number, userId, source_order_id, req.tenantId], (err) => {
                    if (err) return res.status(500).json({ error: err.message });

                    emitUpdate('orders:updated', null);
                    res.json({ message: 'Orders merged successfully' });
                  }
                );
              }
            );
          });
        });
      });
    });
  });
});

} // end __SKIP_TABLES_1

// ==================== STAFF PERFORMANCE API ====================

// Get staff performance metrics
app.get('/api/staff/performance', authenticateToken, requirePermission('reports.access'), (req, res) => {
  const { startDate, endDate } = req.query;

  let query = `SELECT 
    u.id, u.username, u.position,
    COUNT(DISTINCT o.id) as total_orders,
    COALESCE(SUM(o.total_amount), 0) as total_sales,
    COALESCE(AVG(o.total_amount), 0) as avg_order_value,
    COUNT(DISTINCT CASE WHEN o.order_type = 'dine_in' THEN o.id END) as dine_in_orders
    FROM users u
    LEFT JOIN orders o ON u.id = o.waiter_id
    WHERE u.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(o.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(o.created_at) <= ?`;
    params.push(endDate);
  }

  query += ` GROUP BY u.id, u.username, u.position ORDER BY total_sales DESC`;

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Get individual staff stats
app.get('/api/staff/:id/stats', authenticateToken, (req, res) => {
  const userId = req.params.id;
  const { startDate, endDate } = req.query;

  let query = `SELECT 
    COUNT(DISTINCT o.id) as total_orders,
    COALESCE(SUM(o.total_amount), 0) as total_sales,
    COALESCE(AVG(o.total_amount), 0) as avg_order_value
    FROM orders o
    WHERE o.waiter_id = ? AND o.tenant_id = ?`;
  const params = [userId, req.tenantId];

  if (startDate) {
    query += ` AND DATE(o.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(o.created_at) <= ?`;
    params.push(endDate);
  }

  db.get(query, params, (err, stats) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(stats || {});
  });
});

// ==================== REFIRE & REPRINT API (Extracted to routes/orders.js) ====================
const __SKIP_ORDERS_3 = true; if (!__SKIP_ORDERS_3) {

// Refire single item
app.post('/api/orders/:id/items/:itemId/refire', authenticateToken, (req, res) => {
  const { id: orderId, itemId } = req.params;
  const { reason } = req.body || {};

  db.get(`SELECT oi.*, o.order_number, mi.name as menu_item_name 
          FROM order_items oi
          INNER JOIN orders o ON oi.order_id = o.id
          INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
          WHERE oi.id = ? AND oi.order_id = ? AND oi.tenant_id = ?`, [itemId, orderId, req.tenantId], (err, item) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!item) return res.status(404).json({ error: 'Order item not found' });

    // Create new KDS ticket (trigger print routing)
    const courseId = item.course_id;
    if (courseId) {
      routeAndPrint(parseInt(orderId), parseInt(courseId));
    }

    // Log activity
    db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
      [req.user?.id, 'item_refired', `Refired item: ${item.menu_item_name} from order ${item.order_number}. Reason: ${reason || 'No reason'}`, req.tenantId]);

    emitUpdate('order:item-refired', { order_id: parseInt(orderId), item_id: parseInt(itemId) });
    res.json({ message: 'Item refired successfully' });
  });
});

// Reprint order docket
app.post('/api/orders/:id/reprint', authenticateToken, (req, res) => {
  const { id: orderId } = req.params;
  const { station_id } = req.body;

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Get all courses for this order
    db.all(`SELECT DISTINCT course_id FROM order_items WHERE order_id = ? AND course_id IS NOT NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, courses) => {
      if (err) return res.status(500).json({ error: err.message });

      if (courses.length === 0) {
        // No courses, print full order
        routeAndPrint(parseInt(orderId), null);
      } else {
        // Reprint each course
        courses.forEach(c => {
          if (station_id) {
            // Print to specific station
            routeAndPrint(parseInt(orderId), c.course_id);
          } else {
            routeAndPrint(parseInt(orderId), c.course_id);
          }
        });
      }

      // Log activity
      db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
        [req.user?.id, 'order_reprinted', `Reprinted order ${order.order_number}`, req.tenantId]);

      res.json({ message: 'Order reprinted successfully' });
    });
  });
});
} // end __SKIP_ORDERS_3

// ==================== 86D ITEMS API ====================

// Mark item as 86'd
app.post('/api/menu-items/:id/86', authenticateToken, requirePermission('menu.86_item'), (req, res) => {
  const itemId = req.params.id;
  const userId = req.user?.id;

  db.run(`UPDATE menu_items SET is_86d = 1, "86d_at" = CURRENT_TIMESTAMP, "86d_by" = ? WHERE id = ? AND tenant_id = ?`,
    [userId, itemId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Menu item not found' });

      db.get(`SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?`, [itemId, req.tenantId], (err, item) => {
        if (err) return res.status(500).json({ error: err.message });
        emitUpdate('menu-item:86d', item);
        emitUpdate('menu-items:updated', null);
        // Push 86'd status to marketplace (fire-and-forget)
        const marketplaceSync = require('./services/marketplaceSync');
        marketplaceSync.syncItemAvailability(req.tenantId, parseInt(itemId), false).catch(() => {});
        res.json({ message: 'Item marked as 86\'d', item });
      });
    }
  );
});

// Restore 86'd item
app.post('/api/menu-items/:id/un86', authenticateToken, requirePermission('menu.86_item'), (req, res) => {
  const itemId = req.params.id;

  db.run(`UPDATE menu_items SET is_86d = 0, "86d_at" = NULL, "86d_by" = NULL WHERE id = ? AND tenant_id = ?`,
    [itemId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Menu item not found' });

      db.get(`SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?`, [itemId, req.tenantId], (err, item) => {
        if (err) return res.status(500).json({ error: err.message });
        emitUpdate('menu-item:restored', item);
        emitUpdate('menu-items:updated', null);
        // Push un-86'd status to marketplace (fire-and-forget)
        const marketplaceSync = require('./services/marketplaceSync');
        marketplaceSync.syncItemAvailability(req.tenantId, parseInt(itemId), true).catch(() => {});
        res.json({ message: 'Item restored', item });
      });
    }
  );
});

// ==================== AUDIT LOGS API ====================

// Get audit logs
app.get('/api/audit-logs', authenticateToken, requirePermission('reports.access'), (req, res) => {
  const { startDate, endDate, user_id, action, order_id } = req.query;
  let query = `SELECT ua.*, u.username as user_name 
               FROM user_activity ua
               LEFT JOIN users u ON ua.user_id = u.id
               WHERE ua.tenant_id = ?`;
  const params = [req.tenantId];

  if (startDate) {
    query += ` AND DATE(ua.created_at) >= ?`;
    params.push(startDate);
  }
  if (endDate) {
    query += ` AND DATE(ua.created_at) <= ?`;
    params.push(endDate);
  }
  if (user_id) {
    query += ` AND ua.user_id = ?`;
    params.push(user_id);
  }
  if (action) {
    query += ` AND ua.action LIKE ?`;
    params.push(`%${action}%`);
  }
  if (order_id) {
    query += ` AND ua.details LIKE ?`;
    params.push(`%order ${order_id}%`);
  }

  query += ` ORDER BY ua.created_at DESC LIMIT 500`;

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// ==================== DELIVERY API ====================

// Create delivery
app.post('/api/orders/:id/delivery', authenticateToken, (req, res) => {
  const orderId = req.params.id;
  const { delivery_address, delivery_fee, estimated_time } = req.body;

  if (!delivery_address) {
    return res.status(400).json({ error: 'Delivery address is required' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.order_type !== 'delivery') {
      return res.status(400).json({ error: 'Order is not a delivery order' });
    }

    db.run(`INSERT INTO deliveries (order_id, delivery_address, delivery_fee, estimated_time, status, tenant_id)
            VALUES (?, ?, ?, ?, 'pending', ?)`,
      [orderId, delivery_address, delivery_fee || 0, estimated_time || null, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID, message: 'Delivery created successfully' });
      }
    );
  });
});

// Update delivery status
app.put('/api/deliveries/:id/status', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { status, driver_id, driver_name } = req.body;

  const validStatuses = ['pending', 'assigned', 'picked_up', 'delivered', 'failed'];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Valid status is required' });
  }

  const updates = { status };
  if (status === 'assigned' && driver_id) {
    updates.assigned_at = new Date().toISOString();
    updates.driver_id = driver_id;
    updates.driver_name = driver_name;
  }
  if (status === 'picked_up') {
    updates.picked_up_at = new Date().toISOString();
  }
  if (status === 'delivered') {
    updates.delivered_at = new Date().toISOString();
  }

  const setClause = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  const values = Object.values(updates);
  values.push(id);

  values.push(req.tenantId);
  db.run(`UPDATE deliveries SET ${setClause} WHERE id = ? AND tenant_id = ?`, values, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Delivery not found' });
    res.json({ message: 'Delivery status updated' });
  });
});

// Get deliveries
app.get('/api/deliveries', authenticateToken, (req, res) => {
  const { status, driver_id } = req.query;
  
  const deliveriesTableSql =
    db._driver === 'pg'
      ? `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename = $1`
      : `SELECT name FROM sqlite_master WHERE type='table' AND name=?`;
  db.get(deliveriesTableSql, ['deliveries'], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.json([]); // Table doesn't exist, return empty array
    
    let query = `SELECT d.*, o.order_number, u.username as driver_username
                 FROM deliveries d
                 LEFT JOIN orders o ON d.order_id = o.id
                 LEFT JOIN users u ON d.driver_id = u.id
                 WHERE d.tenant_id = ?`;
    const params = [req.tenantId];

    if (status && status.trim() !== '') {
      query += ` AND d.status = ?`;
      params.push(status);
    }
    if (driver_id && driver_id.toString().trim() !== '') {
      query += ` AND d.driver_id = ?`;
      params.push(driver_id);
    }

    // Order by id DESC (always exists) - newest deliveries first
    query += ` ORDER BY d.id DESC`;

    db.all(query, params, (err, rows) => {
      if (err) {
        console.error('Deliveries query error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.json(rows || []);
    });
  });
});

// ==================== GIFT CARDS API ====================

// Issue gift card
// Get all gift cards
app.get('/api/gift-cards', authenticateToken, (req, res) => {
  const { is_active } = req.query;
  let query = `SELECT gc.*, 
    (SELECT COUNT(*) FROM gift_card_transactions WHERE gift_card_id = gc.id) as transaction_count
    FROM gift_cards gc WHERE gc.tenant_id = ?`;
  const params = [req.tenantId];
  if (is_active !== undefined) {
    query += ` AND gc.is_active = ?`;
    params.push(is_active);
  }
  query += ` ORDER BY gc.issued_at DESC`;

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Issue gift card
app.post('/api/gift-cards', authenticateToken, requirePermission('pos.apply_discount'), (req, res) => {
  const { initial_amount, issued_to, expires_at } = req.body;

  if (!initial_amount || initial_amount <= 0) {
    return res.status(400).json({ error: 'Initial amount is required and must be > 0' });
  }

  // Generate card number
  const cardNumber = `GC-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  db.run(`INSERT INTO gift_cards (card_number, initial_amount, balance, issued_to, expires_at, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?)`,
    [cardNumber, initial_amount, initial_amount, issued_to || null, expires_at || null, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });

      const cardId = this.lastID;
      db.run(`INSERT INTO gift_card_transactions (gift_card_id, transaction_type, amount, notes, tenant_id)
              VALUES (?, 'issued', ?, ?, ?)`,
        [cardId, initial_amount, `Gift card issued to ${issued_to || 'Customer'}`, req.tenantId]);

      res.status(201).json({ id: cardId, card_number: cardNumber, balance: initial_amount });
    }
  );
});

// Redeem gift card
app.post('/api/gift-cards/:id/redeem', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { amount, order_id } = req.body;

  if (!amount || amount <= 0) {
    return res.status(400).json({ error: 'Redemption amount is required and must be > 0' });
  }

  db.get(`SELECT * FROM gift_cards WHERE id = ? AND is_active = 1 AND tenant_id = ?`, [id, req.tenantId], (err, card) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!card) return res.status(404).json({ error: 'Gift card not found or inactive' });
    if (card.balance < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    const newBalance = card.balance - amount;
    db.run(`UPDATE gift_cards SET balance = ? WHERE id = ? AND tenant_id = ?`, [newBalance, id, req.tenantId], (err) => {
      if (err) return res.status(500).json({ error: err.message });

      db.run(`INSERT INTO gift_card_transactions (gift_card_id, transaction_type, amount, order_id, notes, tenant_id)
              VALUES (?, 'redeemed', ?, ?, ?, ?)`,
        [id, amount, order_id || null, `Redeemed $${amount.toFixed(2)}`, req.tenantId]);

      res.json({ message: 'Gift card redeemed', new_balance: newBalance });
    });
  });
});

// Check gift card balance
app.get('/api/gift-cards/:cardNumber', authenticateToken, (req, res) => {
  const { cardNumber } = req.params;

  db.get(`SELECT * FROM gift_cards WHERE card_number = ? AND is_active = 1 AND tenant_id = ?`, [cardNumber, req.tenantId], (err, card) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!card) return res.status(404).json({ error: 'Gift card not found' });
    res.json({ card_number: card.card_number, balance: card.balance, expires_at: card.expires_at });
  });
});

// ==================== WAITLIST API (Extracted to routes/tables.js) ====================
const __SKIP_TABLES_2 = true; if (!__SKIP_TABLES_2) {

// Add to waitlist
app.post('/api/waitlist', authenticateToken, (req, res) => {
  const { customer_name, customer_phone, party_size, notes } = req.body;

  if (!customer_name || !party_size) {
    return res.status(400).json({ error: 'Customer name and party size are required' });
  }

  // Calculate estimated wait (simplified - count available tables)
  db.all(`SELECT COUNT(*) as available_count FROM restaurant_tables WHERE status = 'available' AND tenant_id = ?`, [req.tenantId], (err, result) => {
    const availableTables = result[0]?.available_count || 0;
    const estimatedWait = availableTables > 0 ? 0 : 30; // 30 min if no tables available

    db.run(`INSERT INTO waitlist (customer_name, customer_phone, party_size, estimated_wait, notes, tenant_id)
            VALUES (?, ?, ?, ?, ?, ?)`,
      [customer_name, customer_phone || null, party_size, estimatedWait, notes || null, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID, estimated_wait: estimatedWait });
      }
    );
  });
});

// Get waitlist
app.get('/api/waitlist', authenticateToken, (req, res) => {
  const { status } = req.query;
  let query = `SELECT * FROM waitlist WHERE tenant_id = ?`;
  const params = [req.tenantId];

  if (status) {
    query += ` AND status = ?`;
    params.push(status);
  } else {
    query += ` AND status = 'waiting'`;
  }

  query += ` ORDER BY added_at ASC`;

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Mark as seated
app.put('/api/waitlist/:id/seat', authenticateToken, (req, res) => {
  db.run(`UPDATE waitlist SET status = 'seated', seated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Waitlist entry not found' });
      res.json({ message: 'Marked as seated' });
    }
  );
});

} // end __SKIP_TABLES_2

// ==================== HELD ORDERS + OPEN ITEMS API (Extracted to routes/orders.js) ====================
const __SKIP_ORDERS_4 = true; if (!__SKIP_ORDERS_4) {

// Save held order
app.post('/api/held-orders', authenticateToken, (req, res) => {
  const { items, customer_info, order_type, table_id, covers } = req.body;
  const userId = req.user?.id;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Items are required' });
  }

  db.run(`INSERT INTO held_orders (user_id, items, customer_info, order_type, table_id, covers, tenant_id)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, JSON.stringify(items), customer_info ? JSON.stringify(customer_info) : null, order_type || null, table_id || null, covers || null, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Order held successfully' });
    }
  );
});

// Get user's held orders
app.get('/api/held-orders', authenticateToken, (req, res) => {
  const userId = req.user?.id;

  db.all(`SELECT * FROM held_orders WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC`, [userId, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const heldOrders = (rows || []).map(row => ({
      ...row,
      items: JSON.parse(row.items),
      customer_info: row.customer_info ? JSON.parse(row.customer_info) : null
    }));
    res.json(heldOrders);
  });
});

// Delete held order
app.delete('/api/held-orders/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;

  db.run(`DELETE FROM held_orders WHERE id = ? AND user_id = ? AND tenant_id = ?`, [id, userId, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Held order not found' });
    res.json({ message: 'Held order deleted' });
  });
});

// ==================== OPEN ITEMS API ====================

// Add open item (custom pricing)
app.post('/api/orders/:id/open-item', authenticateToken, requirePermission('pos.open_price'), (req, res) => {
  const orderId = req.params.id;
  const { name, price, quantity } = req.body;
  const userId = req.user?.id;

  if (!name || price === undefined || price < 0) {
    return res.status(400).json({ error: 'Name and price are required, price must be >= 0' });
  }

  // Verify order exists
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status === 'completed' || order.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot add items to completed or cancelled orders' });
    }

    // Create temporary menu item entry (or use a special "open_item" menu item)
    // For simplicity, we'll insert directly as order_item with manual price
    const qty = quantity || 1;
    db.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, tenant_id)
            VALUES (?, NULL, ?, ?, ?)`,
      [orderId, qty, price, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Log activity
        db.run(`INSERT INTO user_activity (user_id, action, details, tenant_id) VALUES (?, ?, ?, ?)`,
          [userId, 'open_item_added', `Added open item "${name}" for $${price.toFixed(2)} to order ${order.order_number}`, req.tenantId]);

        // Recalculate order totals (simplified - should use calculateOrderTotals)
        db.get(`SELECT SUM(price * quantity) as total FROM order_items WHERE order_id = ? AND voided_at IS NULL AND tenant_id = ?`, [orderId, req.tenantId], (err, row) => {
          if (!err && row) {
            db.run(`UPDATE orders SET total_amount = ?, subtotal = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
              [row.total || 0, row.total || 0, orderId, req.tenantId]);
          }
        });

        emitUpdate('orders:updated', null);
        res.status(201).json({ id: this.lastID, message: 'Open item added successfully' });
      }
    );
  });
});
} // end __SKIP_ORDERS_4

// ==================== IMAGE UPLOAD API ====================

// Upload menu item image
app.post('/api/menu-items/:id/image', authenticateToken, requirePermission('menu.edit'), upload.single('image'), (req, res) => {
  const itemId = req.params.id;
  
  if (!req.file) {
    return res.status(400).json({ error: 'Image file is required' });
  }

  const imageUrl = `/uploads/menu-items/${req.file.filename}`;

  db.run(`UPDATE menu_items SET image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [imageUrl, itemId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Menu item not found' });

      emitUpdate('menu-item:updated', { id: itemId, image_url: imageUrl });
      res.json({ message: 'Image uploaded successfully', image_url: imageUrl });
    }
  );
});

// ==================== TABLE MANAGEMENT API (Extracted to routes/tables.js) ====================
const __SKIP_TABLES_3 = true; if (!__SKIP_TABLES_3) {

// --- Areas CRUD ---
app.get('/api/areas', (req, res) => {
  db.all(`SELECT ra.*, (SELECT COUNT(*) FROM restaurant_tables WHERE area_id = ra.id AND tenant_id = ?) as table_count
    FROM restaurant_areas ra WHERE ra.tenant_id = ? ORDER BY ra.display_order`, [req.tenantId, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/areas', (req, res) => {
  const { name, display_order, is_active } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  db.run(`INSERT INTO restaurant_areas (name, display_order, is_active, tenant_id) VALUES (?, ?, ?, ?)`,
    [name, display_order || 0, is_active !== undefined ? is_active : 1, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.status(201).json({ id: this.lastID, message: 'Area created' });
  });
});

app.put('/api/areas/:id', (req, res) => {
  const { name, display_order, is_active } = req.body;
  db.run(`UPDATE restaurant_areas SET name = ?, display_order = ?, is_active = ? WHERE id = ? AND tenant_id = ?`,
    [name, display_order, is_active, req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Area updated' });
  });
});

app.delete('/api/areas/:id', (req, res) => {
  db.run(`DELETE FROM restaurant_areas WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Area deleted' });
  });
});

// --- Tables CRUD ---
app.get('/api/tables', (req, res) => {
  const { area_id, status } = req.query;
  let query = `SELECT rt.*, ra.name as area_name, o.order_number, o.total_amount as order_total, o.created_at as order_created_at,
    (SELECT COUNT(*) FROM order_items WHERE order_id = rt.current_order_id AND voided_at IS NULL) as order_item_count,
    ts.seated_at, ts.opened_at as session_opened_at
    FROM restaurant_tables rt
    LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
    LEFT JOIN orders o ON rt.current_order_id = o.id
    LEFT JOIN (
      SELECT ts1.*
      FROM table_sessions ts1
      INNER JOIN (
        SELECT table_id, MAX(id) AS max_sess_id
        FROM table_sessions
        WHERE closed_at IS NULL
        GROUP BY table_id
      ) open_one ON open_one.max_sess_id = ts1.id
    ) ts ON ts.table_id = rt.id
    WHERE rt.tenant_id = ?`;
  const params = [req.tenantId];
  if (area_id) { query += ` AND rt.area_id = ?`; params.push(area_id); }
  if (status) { query += ` AND rt.status = ?`; params.push(status); }
  query += ` ORDER BY ra.display_order, rt.table_number`;
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });

    // For occupied tables, fetch course progress
    const occupiedTables = (rows || []).filter(r => r.status === 'occupied' && r.current_order_id);
    if (occupiedTables.length === 0) return res.json(rows || []);

    let processed = 0;
    occupiedTables.forEach(table => {
      db.all(`SELECT oc.status, c.name as course_name, oc.fired_at, oc.ready_at, oc.served_at
              FROM order_courses oc
              INNER JOIN courses c ON oc.course_id = c.id
              WHERE oc.order_id = ?
              ORDER BY c.display_order`, [table.current_order_id], (err, courses) => {
        table.courses = courses || [];
        processed++;
        if (processed === occupiedTables.length) {
          res.json(rows || []);
        }
      });
    });
  });
});

app.get('/api/tables/:id', (req, res) => {
  db.get(`SELECT rt.*, ra.name as area_name, o.order_number, o.total_amount as order_total, o.status as order_status, o.created_at as order_created_at
    FROM restaurant_tables rt
    LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
    LEFT JOIN orders o ON rt.current_order_id = o.id
    WHERE rt.id = ? AND rt.tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Table not found' });
    res.json(row);
  });
});

app.post('/api/tables', (req, res) => {
  const { area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active } = req.body;
  if (!table_number) return res.status(400).json({ error: 'Table number is required' });
  db.run(`INSERT INTO restaurant_tables (area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [area_id, table_number, capacity || 4, shape || 'square', pos_x || 0, pos_y || 0, width || 80, height || 80, is_active !== undefined ? is_active : 1, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.status(201).json({ id: this.lastID, message: 'Table created' });
  });
});

app.put('/api/tables/:id', (req, res) => {
  const { area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active } = req.body;
  db.run(`UPDATE restaurant_tables SET area_id = ?, table_number = ?, capacity = ?, shape = ?, pos_x = ?, pos_y = ?, width = ?, height = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [area_id, table_number, capacity, shape, pos_x, pos_y, width, height, is_active, req.params.id, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Table updated' });
  });
});

app.delete('/api/tables/:id', (req, res) => {
  db.run(`DELETE FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    res.json({ message: 'Table deleted' });
  });
});

// Update table status
app.put('/api/tables/:id/status', (req, res) => {
  const { status } = req.body;
  const validStatuses = ['available', 'occupied', 'reserved', 'cleaning', 'blocked'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });

  const updates = { status };
  if (status === 'available') {
    updates.current_order_id = null;
    updates.current_covers = 0;
  }

  db.run(`UPDATE restaurant_tables SET status = ?, current_order_id = CASE WHEN ? = 'available' THEN NULL ELSE current_order_id END, current_covers = CASE WHEN ? = 'available' THEN 0 ELSE current_covers END, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
    [status, status, status, req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('tables:updated', null);
    emitUpdate('table:status-changed', { id: parseInt(req.params.id), status });
    res.json({ message: 'Table status updated' });
  });
});

// Open table - start a session
app.post('/api/tables/:id/open', (req, res) => {
  const { covers } = req.body;
  const tableId = req.params.id;
  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });
    if (table.status === 'occupied') return res.status(400).json({ error: 'Table is already occupied' });

    db.run(`UPDATE restaurant_tables SET status = 'occupied', current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
      [covers || 0, tableId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });

      db.run(`INSERT INTO table_sessions (table_id, covers, seated_at, tenant_id) VALUES (?, ?, CURRENT_TIMESTAMP, ?)`, [tableId, covers || 0, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        emitUpdate('tables:updated', null);
        emitUpdate('table:status-changed', { id: parseInt(tableId), status: 'occupied' });
        res.json({ message: 'Table opened', session_id: this.lastID });
      });
    });
  });
});

// Close table - end session, release table
app.post('/api/tables/:id/close', (req, res) => {
  const tableId = req.params.id;
  db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND closed_at IS NULL AND tenant_id = ?`,
    [tableId, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });

    db.run(`UPDATE restaurant_tables SET status = 'cleaning', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
      [tableId, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      emitUpdate('tables:updated', null);
      emitUpdate('table:status-changed', { id: parseInt(tableId), status: 'cleaning' });
      res.json({ message: 'Table closed' });
    });
  });
});

// Transfer order from one table to another
app.post('/api/tables/:id/transfer', (req, res) => {
  const fromTableId = req.params.id;
  const { to_table_id } = req.body;
  if (!to_table_id) return res.status(400).json({ error: 'Destination table is required' });

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [fromTableId, req.tenantId], (err, fromTable) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!fromTable) return res.status(404).json({ error: 'Source table not found' });
    if (!fromTable.current_order_id) return res.status(400).json({ error: 'No active order on source table' });

    db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [to_table_id, req.tenantId], (err, toTable) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!toTable) return res.status(404).json({ error: 'Destination table not found' });
      if (toTable.status === 'occupied') return res.status(400).json({ error: 'Destination table is occupied' });

      const orderId = fromTable.current_order_id;
      const covers = fromTable.current_covers;

      // Move order to new table
      db.run(`UPDATE orders SET table_id = ? WHERE id = ? AND tenant_id = ?`, [to_table_id, orderId, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Update destination table
        db.run(`UPDATE restaurant_tables SET status = 'occupied', current_order_id = ?, current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
          [orderId, covers, to_table_id, req.tenantId], function(err) {
          if (err) return res.status(500).json({ error: err.message });

          // Release source table
          db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
            [fromTableId, req.tenantId], function(err) {
            if (err) return res.status(500).json({ error: err.message });

            // Update session
            db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND closed_at IS NULL AND tenant_id = ?`, [fromTableId, req.tenantId]);
            db.run(`INSERT INTO table_sessions (table_id, order_id, covers, tenant_id) VALUES (?, ?, ?, ?)`, [to_table_id, orderId, covers, req.tenantId]);

            emitUpdate('tables:updated', null);
            res.json({ message: 'Order transferred' });
          });
        });
      });
    });
  });
});

// Merge tables - combine orders from two tables
app.post('/api/tables/:id/merge', (req, res) => {
  const primaryTableId = req.params.id;
  const { merge_table_id } = req.body;
  if (!merge_table_id) return res.status(400).json({ error: 'Merge table is required' });

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [primaryTableId, req.tenantId], (err, primaryTable) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!primaryTable || !primaryTable.current_order_id) return res.status(400).json({ error: 'Primary table has no order' });

    db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [merge_table_id, req.tenantId], (err, mergeTable) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!mergeTable || !mergeTable.current_order_id) return res.status(400).json({ error: 'Merge table has no order' });

      const primaryOrderId = primaryTable.current_order_id;
      const mergeOrderId = mergeTable.current_order_id;

      // Move all items from merge order to primary order
      db.run(`UPDATE order_items SET order_id = ? WHERE order_id = ? AND tenant_id = ?`, [primaryOrderId, mergeOrderId, req.tenantId], function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Recalculate primary order total
        db.get(`SELECT SUM(price * quantity) as total FROM order_items WHERE order_id = ? AND tenant_id = ?`, [primaryOrderId, req.tenantId], (err, row) => {
          if (err) return res.status(500).json({ error: err.message });
          const newTotal = row?.total || 0;

          db.run(`UPDATE orders SET total_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [newTotal, primaryOrderId, req.tenantId]);

          // Cancel the merged order
          db.run(`UPDATE orders SET status = 'cancelled' WHERE id = ? AND tenant_id = ?`, [mergeOrderId, req.tenantId]);

          // Update covers
          const totalCovers = (primaryTable.current_covers || 0) + (mergeTable.current_covers || 0);
          db.run(`UPDATE restaurant_tables SET current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [totalCovers, primaryTableId, req.tenantId]);

          // Release merge table
          db.run(`UPDATE restaurant_tables SET status = 'available', current_order_id = NULL, current_covers = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [merge_table_id, req.tenantId]);
          db.run(`UPDATE table_sessions SET closed_at = CURRENT_TIMESTAMP WHERE table_id = ? AND closed_at IS NULL AND tenant_id = ?`, [merge_table_id, req.tenantId]);

          emitUpdate('tables:updated', null);
          res.json({ message: 'Tables merged', new_total: newTotal, total_covers: totalCovers });
        });
      });
    });
  });
});

} // end __SKIP_TABLES_3

// ==================== RESERVATIONS API (Extracted to routes/tables.js) ====================
const __SKIP_TABLES_4 = true; if (!__SKIP_TABLES_4) {

app.get('/api/reservations', (req, res) => {
  const { date, status, upcoming } = req.query;
  let query = `SELECT r.*, rt.table_number, ra.name as area_name
    FROM reservations r
    LEFT JOIN restaurant_tables rt ON r.table_id = rt.id
    LEFT JOIN restaurant_areas ra ON rt.area_id = ra.id
    WHERE r.tenant_id = ?`;
  const params = [req.tenantId];
  if (date) { query += ` AND r.reservation_date = ?`; params.push(date); }
  if (status) { query += ` AND r.status = ?`; params.push(status); }
  if (upcoming === 'true') {
    query += ` AND (r.reservation_date > date('now') OR (r.reservation_date = date('now') AND r.reservation_time >= time('now')))`;
    query += ` AND r.status IN ('confirmed', 'seated')`;
  }
  query += ` ORDER BY r.reservation_date, r.reservation_time`;
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/reservations', (req, res) => {
  const { table_id, customer_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes } = req.body;
  if (!customer_name || !reservation_date || !reservation_time) {
    return res.status(400).json({ error: 'Name, date, and time are required' });
  }

  db.run(`INSERT INTO reservations (table_id, customer_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [table_id || null, customer_id || null, customer_name, customer_phone, party_size || 2, reservation_date, reservation_time, duration_minutes || 90, notes, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });

    // If table assigned, mark as reserved
    if (table_id) {
      db.run(`UPDATE restaurant_tables SET status = 'reserved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'available' AND tenant_id = ?`, [table_id, req.tenantId]);
    }
    emitUpdate('reservations:updated', null);
    emitUpdate('tables:updated', null);
    res.status(201).json({ id: this.lastID, message: 'Reservation created' });
  });
});

app.put('/api/reservations/:id', (req, res) => {
  const { table_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes } = req.body;
  db.run(`UPDATE reservations SET table_id = ?, customer_name = ?, customer_phone = ?, party_size = ?, reservation_date = ?, reservation_time = ?, duration_minutes = ?, notes = ? WHERE id = ? AND tenant_id = ?`,
    [table_id, customer_name, customer_phone, party_size, reservation_date, reservation_time, duration_minutes, notes, req.params.id, req.tenantId],
    function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('reservations:updated', null);
    res.json({ message: 'Reservation updated' });
  });
});

app.delete('/api/reservations/:id', (req, res) => {
  db.get(`SELECT table_id FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`DELETE FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      // Release table if it was reserved
      if (row?.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'reserved' AND tenant_id = ?`, [row.table_id, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Reservation deleted' });
    });
  });
});

// Seat a reservation
app.post('/api/reservations/:id/seat', (req, res) => {
  db.get(`SELECT * FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, reservation) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!reservation) return res.status(404).json({ error: 'Reservation not found' });

    db.run(`UPDATE reservations SET status = 'seated' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });

      // Open the table
      if (reservation.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'occupied', current_covers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`,
          [reservation.party_size, reservation.table_id, req.tenantId]);
        db.run(`INSERT INTO table_sessions (table_id, covers, tenant_id) VALUES (?, ?, ?)`, [reservation.table_id, reservation.party_size, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Reservation seated' });
    });
  });
});

// Complete a reservation
app.post('/api/reservations/:id/complete', (req, res) => {
  db.run(`UPDATE reservations SET status = 'completed' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    emitUpdate('reservations:updated', null);
    res.json({ message: 'Reservation completed' });
  });
});

// Cancel a reservation
app.post('/api/reservations/:id/cancel', (req, res) => {
  db.get(`SELECT table_id FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`UPDATE reservations SET status = 'cancelled' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (row?.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'reserved' AND tenant_id = ?`, [row.table_id, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Reservation cancelled' });
    });
  });
});

// No-show a reservation
app.post('/api/reservations/:id/no-show', (req, res) => {
  db.get(`SELECT table_id FROM reservations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`UPDATE reservations SET status = 'no-show' WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (row?.table_id) {
        db.run(`UPDATE restaurant_tables SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'reserved' AND tenant_id = ?`, [row.table_id, req.tenantId]);
      }
      emitUpdate('reservations:updated', null);
      emitUpdate('tables:updated', null);
      res.json({ message: 'Marked as no-show' });
    });
  });
});

} // end __SKIP_TABLES_4

function emitUpdate(event, data, options = {}) {
  if (options.tenantId) {
    io.to(`tenant:${options.tenantId}`).emit(event, data);
  } else {
    io.emit(event, data);
  }
}
app.set('emitUpdate', emitUpdate);

// ==================== SYNC API (PWA/Offline) ====================

// Full sync payload for offline caching
app.get('/api/sync/menu', authenticateToken, (req, res) => {
  const result = {};
  db.all(`SELECT * FROM menu_items WHERE is_available = 1 AND tenant_id = ?`, [req.tenantId], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });
    result.menu_items = items || [];
    db.all(`SELECT * FROM menu_categories WHERE tenant_id = ? ORDER BY display_order`, [req.tenantId], (err, cats) => {
      result.categories = cats || [];
      db.all(`SELECT * FROM modifiers WHERE tenant_id = ?`, [req.tenantId], (err, mods) => {
        result.modifiers = mods || [];
        db.all(`SELECT * FROM modifier_groups WHERE tenant_id = ?`, [req.tenantId], (err, mg) => {
          result.modifier_groups = mg || [];
          db.all(`SELECT * FROM menu_item_modifiers WHERE tenant_id = ?`, [req.tenantId], (err, mim) => {
            result.menu_item_modifiers = mim || [];
            db.all(`SELECT * FROM menu_item_modifier_groups WHERE tenant_id = ?`, [req.tenantId], (err, mimg) => {
              result.menu_item_modifier_groups = mimg || [];
              db.all(`SELECT id, name, quantity, unit, reorder_level FROM stock WHERE tenant_id = ?`, [req.tenantId], (err, stock) => {
                result.stock = stock || [];
                db.all(`SELECT * FROM dietary_tags WHERE tenant_id = ?`, [req.tenantId], (err, tags) => {
                  result.dietary_tags = tags || [];
                  result.last_updated = new Date().toISOString();
                  res.json(result);
                });
              });
            });
          });
        });
      });
    });
  });
});

// Batch sync offline orders
app.post('/api/sync/orders', authenticateToken, (req, res) => {
  const { orders } = req.body;
  if (!orders || !Array.isArray(orders)) return res.status(400).json({ error: 'orders array required' });
  const results = [];
  let processed = 0;
  if (orders.length === 0) return res.json({ results: [] });

  orders.forEach((orderData, idx) => {
    const { items, order_type, customer_name, customer_phone, table_id, covers, offline_id } = orderData;
    const orderNum = `OFF-${Date.now()}-${idx}`;
    db.run(
      `INSERT INTO orders (order_number, status, total_amount, order_type, customer_name, customer_phone, table_id, covers, tenant_id)
       VALUES (?, 'pending', 0, ?, ?, ?, ?, ?, ?)`,
      [orderNum, order_type || 'takeaway', customer_name || null, customer_phone || null, table_id || null, covers || null, req.tenantId],
      function(err) {
        if (err) {
          results[idx] = { offline_id, error: err.message };
        } else {
          const orderId = this.lastID;
          let total = 0;
          if (items && items.length > 0) {
            const stmt = db.prepare(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`);
            items.forEach(item => {
              stmt.run([orderId, item.menu_item_id, item.quantity, item.price, item.special_instructions || null, req.tenantId]);
              total += (item.price || 0) * (item.quantity || 1);
            });
            stmt.finalize();
            db.run(`UPDATE orders SET total_amount = ?, subtotal = ? WHERE id = ? AND tenant_id = ?`, [total, total, orderId, req.tenantId]);
          }
          results[idx] = { offline_id, order_id: orderId, order_number: orderNum };
        }
        processed++;
        if (processed === orders.length) {
          emitUpdate('orders:updated', null);
          res.json({ results });
        }
      }
    );
  });
});

// Sync check - return server time
app.get('/api/sync/check', (req, res) => {
  res.json({ server_time: new Date().toISOString(), status: 'online' });
});

// ==================== RECEIPT DATA API ====================

// Get structured receipt data (JSON)
app.get('/api/orders/:id/receipt-data', (req, res) => {
  const orderId = req.params.id;
  db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all(`SELECT oi.*, mi.name as menu_item_name, mi.category
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      // Get restaurant settings
      db.all(`SELECT key, value FROM restaurant_settings WHERE tenant_id = ?`, [req.tenantId], (err, settingsRows) => {
        const settings = {};
        (settingsRows || []).forEach(r => { settings[r.key] = r.value; });

        // Get payments
        db.all(`SELECT * FROM payments WHERE order_id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, payments) => {
          res.json({
            order,
            items: items || [],
            payments: payments || [],
            restaurant: {
              name: settings.restaurant_name || 'TKawa Restaurant',
              address: settings.restaurant_address || '',
              phone: settings.restaurant_phone || '',
              currency_symbol: settings.currency_symbol || '$',
              tax_rate: settings.tax_rate || '15',
              tax_inclusive: settings.tax_inclusive === 'true',
              receipt_header: settings.receipt_header || '',
              receipt_footer: settings.receipt_footer || '',
            }
          });
        });
      });
    });
  });
});

// ==================== TAX & ADVANCED REPORTS (Extracted to routes/reports.js) ====================
const __SKIP_REPORTS_2 = true; if (!__SKIP_REPORTS_2) {

// Tax/GST Report
app.get('/api/reports/tax', authenticateToken, (req, res) => {
  const { startDate, endDate, period } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  // GST collected from sales
  db.all(`SELECT
    DATE(created_at) as date,
    SUM(subtotal) as total_sales,
    SUM(tax_amount) as gst_collected,
    SUM(total_amount) as total_revenue,
    COUNT(*) as order_count
    FROM orders
    WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled'
    GROUP BY DATE(created_at)
    ORDER BY date`, [startDate, endDate], (err, salesByDay) => {
    if (err) return res.status(500).json({ error: err.message });

    // GST on purchases (from invoices)
    db.all(`SELECT
      DATE(created_at) as date,
      SUM(total_amount) as total_purchases,
      SUM(total_amount * 3.0 / 23.0) as gst_on_purchases
      FROM invoices
      WHERE DATE(created_at) BETWEEN ? AND ?
      GROUP BY DATE(created_at)
      ORDER BY date`, [startDate, endDate], (err, purchasesByDay) => {

      const totalGSTCollected = (salesByDay || []).reduce((s, r) => s + (r.gst_collected || 0), 0);
      const totalSales = (salesByDay || []).reduce((s, r) => s + (r.total_sales || 0), 0);
      const totalRevenue = (salesByDay || []).reduce((s, r) => s + (r.total_revenue || 0), 0);
      const totalPurchases = (purchasesByDay || []).reduce((s, r) => s + (r.total_purchases || 0), 0);
      const totalGSTPurchases = (purchasesByDay || []).reduce((s, r) => s + (r.gst_on_purchases || 0), 0);

      res.json({
        summary: {
          total_sales: totalSales,
          total_revenue: totalRevenue,
          gst_collected: totalGSTCollected,
          total_purchases: totalPurchases,
          gst_on_purchases: totalGSTPurchases,
          net_gst_payable: totalGSTCollected - totalGSTPurchases,
          period: { startDate, endDate }
        },
        sales_by_day: salesByDay || [],
        purchases_by_day: purchasesByDay || []
      });
    });
  });
});

// Profit & Loss Report
app.get('/api/reports/profit-loss', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.get(`SELECT
    SUM(subtotal) as revenue,
    SUM(tax_amount) as tax_collected,
    SUM(discount_amount) as total_discounts,
    SUM(service_charge) as service_charges,
    SUM(tip_amount) as tips,
    COUNT(*) as total_orders
    FROM orders
    WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled'`,
    [startDate, endDate], (err, sales) => {
    if (err) return res.status(500).json({ error: err.message });

    db.get(`SELECT SUM(total_amount) as total_cogs FROM invoices WHERE DATE(created_at) BETWEEN ? AND ?`,
      [startDate, endDate], (err, cogs) => {

      db.get(`SELECT SUM(r.amount) as total_refunds FROM refunds r
              INNER JOIN orders o ON r.order_id = o.id
              WHERE DATE(o.created_at) BETWEEN ? AND ?`, [startDate, endDate], (err, refunds) => {

        const revenue = sales?.revenue || 0;
        const cogsAmt = cogs?.total_cogs || 0;
        const refundAmt = refunds?.total_refunds || 0;
        const grossProfit = revenue - cogsAmt;
        const netProfit = grossProfit - refundAmt;

        res.json({
          revenue,
          cost_of_goods: cogsAmt,
          gross_profit: grossProfit,
          refunds: refundAmt,
          discounts: sales?.total_discounts || 0,
          service_charges: sales?.service_charges || 0,
          tips: sales?.tips || 0,
          tax_collected: sales?.tax_collected || 0,
          net_profit: netProfit,
          gross_margin: revenue > 0 ? ((grossProfit / revenue) * 100).toFixed(1) : 0,
          total_orders: sales?.total_orders || 0,
          period: { startDate, endDate }
        });
      });
    });
  });
});

// Hourly Sales Report
app.get('/api/reports/hourly-sales', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT
    strftime('%w', created_at) as day_of_week,
    strftime('%H', created_at) as hour,
    COUNT(*) as order_count,
    SUM(total_amount) as revenue
    FROM orders
    WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled'
    GROUP BY day_of_week, hour
    ORDER BY day_of_week, hour`, [startDate, endDate], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// Product Mix (PMIX) Report
app.get('/api/reports/product-mix', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT
    mi.id, mi.name, mi.category, mi.price as menu_price,
    SUM(oi.quantity) as total_qty,
    SUM(oi.quantity * oi.price) as total_revenue,
    COUNT(DISTINCT oi.order_id) as order_appearances
    FROM order_items oi
    INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
    INNER JOIN orders o ON oi.order_id = o.id
    WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status != 'cancelled' AND oi.voided_at IS NULL
    GROUP BY mi.id
    ORDER BY total_revenue DESC`, [startDate, endDate], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });

    const totalRev = (items || []).reduce((s, i) => s + (i.total_revenue || 0), 0);
    const totalQty = (items || []).reduce((s, i) => s + (i.total_qty || 0), 0);
    const enriched = (items || []).map(item => ({
      ...item,
      revenue_pct: totalRev > 0 ? ((item.total_revenue / totalRev) * 100).toFixed(1) : 0,
      qty_pct: totalQty > 0 ? ((item.total_qty / totalQty) * 100).toFixed(1) : 0,
    }));

    res.json({ items: enriched, totals: { total_revenue: totalRev, total_quantity: totalQty } });
  });
});

// Void/Waste Report
app.get('/api/reports/void-waste', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT
    oi.id, oi.order_id, oi.quantity, oi.price, oi.voided_at, oi.voided_by, oi.void_reason,
    mi.name as item_name, u.username as voided_by_name,
    o.order_number
    FROM order_items oi
    INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
    INNER JOIN orders o ON oi.order_id = o.id
    LEFT JOIN users u ON oi.voided_by = u.id
    WHERE oi.voided_at IS NOT NULL AND DATE(o.created_at) BETWEEN ? AND ?
    ORDER BY oi.voided_at DESC`, [startDate, endDate], (err, voids) => {
    if (err) return res.status(500).json({ error: err.message });

    // Cancelled orders
    db.all(`SELECT o.*, u.username as cancelled_by_name
            FROM orders o
            LEFT JOIN users u ON o.cancelled_by = u.id
            WHERE o.status = 'cancelled' AND DATE(o.created_at) BETWEEN ? AND ?
            ORDER BY o.created_at DESC`, [startDate, endDate], (err, cancelled) => {

      const voidTotal = (voids || []).reduce((s, v) => s + (v.price * v.quantity), 0);
      const cancelTotal = (cancelled || []).reduce((s, c) => s + (c.total_amount || 0), 0);

      // Group by staff
      const byStaff = {};
      (voids || []).forEach(v => {
        const name = v.voided_by_name || 'Unknown';
        if (!byStaff[name]) byStaff[name] = { count: 0, total: 0 };
        byStaff[name].count++;
        byStaff[name].total += v.price * v.quantity;
      });

      res.json({
        voided_items: voids || [],
        cancelled_orders: cancelled || [],
        summary: {
          void_count: (voids || []).length,
          void_total: voidTotal,
          cancel_count: (cancelled || []).length,
          cancel_total: cancelTotal,
          total_waste: voidTotal + cancelTotal,
          by_staff: byStaff
        }
      });
    });
  });
});

// Tip endpoint
app.put('/api/orders/:id/tip', authenticateToken, (req, res) => {
  const { tip_amount } = req.body;
  const orderId = req.params.id;
  db.get(`SELECT * FROM orders WHERE id = ?`, [orderId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const newTotal = (order.subtotal || order.total_amount) + (order.tax_amount || 0) - (order.discount_amount || 0) + (order.service_charge || 0) + (tip_amount || 0);
    db.run(`UPDATE orders SET tip_amount = ?, total_amount = ? WHERE id = ?`, [tip_amount, newTotal, orderId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, total_amount: newTotal });
    });
  });
});

// ==================== ACCOUNTING EXPORT ====================

// Xero Journal Export
app.get('/api/export/xero-journal', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT key, value FROM restaurant_settings WHERE key LIKE 'accounting_%'`, (err, settRows) => {
    const acctSettings = {};
    (settRows || []).forEach(r => { acctSettings[r.key] = r.value; });
    const salesAcct = acctSettings.accounting_sales_code || '200';
    const taxAcct = acctSettings.accounting_tax_code || '820';
    const cashAcct = acctSettings.accounting_cash_code || '610';

    db.all(`SELECT DATE(created_at) as date, SUM(subtotal) as sales, SUM(tax_amount) as tax, SUM(total_amount) as total
            FROM orders WHERE DATE(created_at) BETWEEN ? AND ? AND status != 'cancelled'
            GROUP BY DATE(created_at) ORDER BY date`, [startDate, endDate], (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });

      const lines = ['*Date,*Description,*Account Code,*Debit,*Credit,Tax Rate,Tax Amount'];
      (rows || []).forEach(r => {
        lines.push(`${r.date},Daily Sales - Revenue,${salesAcct},,${(r.sales || 0).toFixed(2)},GST on Income,${(r.tax || 0).toFixed(2)}`);
        lines.push(`${r.date},Daily Sales - GST,${taxAcct},,${(r.tax || 0).toFixed(2)},,`);
        lines.push(`${r.date},Daily Sales - Cash/Card,${cashAcct},${(r.total || 0).toFixed(2)},,,`);
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=xero-journal-${startDate}-to-${endDate}.csv`);
      res.send(lines.join('\n'));
    });
  });
});

} // end __SKIP_REPORTS_2

// ==================== PUBLIC API (Extracted to routes/public.js) ====================
const __SKIP_PUBLIC = true; if (!__SKIP_PUBLIC) {

// Public menu (no auth)
app.get('/api/public/menu', (req, res) => {
  db.all(`SELECT mi.*, mc.name as category_name, mc.display_order as cat_order
          FROM menu_items mi
          LEFT JOIN menu_categories mc ON mi.category = mc.name AND mc.tenant_id = ?
          WHERE mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0 AND mi.tenant_id = ?
          ORDER BY mc.display_order, mi.name`, [req.tenantId, req.tenantId], (err, items) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(`SELECT * FROM menu_categories WHERE is_active = 1 AND tenant_id = ? ORDER BY display_order`, [req.tenantId], (err, categories) => {
      db.all(`SELECT * FROM dietary_tags WHERE tenant_id = ?`, [req.tenantId], (err, tags) => {
        db.all(`SELECT mit.menu_item_id, dt.name as tag_name, dt.icon
                FROM menu_item_tags mit
                INNER JOIN dietary_tags dt ON mit.tag_id = dt.id
                WHERE mit.tenant_id = ?`, [req.tenantId], (err, itemTags) => {
          db.all(`SELECT mg.*, mimg.menu_item_id
                  FROM modifier_groups mg
                  INNER JOIN menu_item_modifier_groups mimg ON mg.id = mimg.modifier_group_id
                  WHERE mg.tenant_id = ?`, [req.tenantId], (err, modGroups) => {
            db.all(`SELECT * FROM modifiers WHERE tenant_id = ?`, [req.tenantId], (err, modifiers) => {
              res.json({
                items: items || [],
                categories: categories || [],
                dietary_tags: tags || [],
                item_tags: itemTags || [],
                modifier_groups: modGroups || [],
                modifiers: modifiers || []
              });
            });
          });
        });
      });
    });
  });
});

// Get menu recommendations
app.get('/api/public/menu/recommendations', (req, res) => {
  const { item_id } = req.query;
  if (!item_id) return res.status(400).json({ error: 'item_id required' });

  db.all(`SELECT mir.*, mi.name, mi.price, mi.image_url, mi.description
          FROM menu_item_recommendations mir
          INNER JOIN menu_items mi ON mir.recommended_item_id = mi.id
          WHERE mir.menu_item_id = ? AND mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0 AND mir.tenant_id = ?
          ORDER BY mir.priority DESC, mir.recommendation_type
          LIMIT 5`, [item_id, req.tenantId], (err, recommendations) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ recommendations: recommendations || [] });
  });
});

// Get menu bundles
app.get('/api/public/menu/bundles', (req, res) => {
  db.all(`SELECT * FROM menu_bundles WHERE is_active = 1 AND tenant_id = ?`, [req.tenantId], (err, bundles) => {
    if (err) return res.status(500).json({ error: err.message });

    const bundlePromises = (bundles || []).map(bundle => new Promise((resolve) => {
      db.all(`SELECT mbi.*, mi.name, mi.price, mi.image_url
              FROM menu_bundle_items mbi
              INNER JOIN menu_items mi ON mbi.menu_item_id = mi.id
              WHERE mbi.bundle_id = ? AND mbi.tenant_id = ?`, [bundle.id, req.tenantId], (err, items) => {
        const totalPrice = (items || []).reduce((sum, item) => sum + (item.price * item.quantity), 0);
        resolve({
          ...bundle,
          items: items || [],
          savings: totalPrice - bundle.price,
          savings_percent: totalPrice > 0 ? Math.round(((totalPrice - bundle.price) / totalPrice) * 100) : 0
        });
      });
    }));

    Promise.all(bundlePromises).then(bundlesWithItems => {
      res.json({ bundles: bundlesWithItems });
    });
  });
});

// Get daily specials
app.get('/api/public/menu/specials', (req, res) => {
  const now = new Date();
  const currentDay = now.getDay();
  const currentTime = now.toTimeString().slice(0, 5);

  db.all(`SELECT ds.*, mi.name, mi.price, mi.image_url, mi.description
          FROM daily_specials ds
          INNER JOIN menu_items mi ON ds.menu_item_id = mi.id
          WHERE ds.is_active = 1 
            AND mi.is_available = 1 
            AND COALESCE(mi.is_86d, 0) = 0
            AND (ds.day_of_week IS NULL OR ds.day_of_week = ?)
            AND (ds.start_time IS NULL OR ds.start_time <= ?)
            AND (ds.end_time IS NULL OR ds.end_time >= ?)`, 
    [currentDay, currentTime, currentTime], (err, specials) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ specials: specials || [] });
  });
});

// Public restaurant info (no auth) - now tenant-aware
app.get('/api/public/restaurant', (req, res) => {
  // If tenant context is available, use tenant-specific settings
  if (req.tenant) {
    const tenant = req.tenant;
    const settings = tenant.settings || {};
    
    res.json({
      name: tenant.name || 'Restaurant',
      address: settings.restaurant_address || '',
      phone: settings.restaurant_phone || '',
      currency: settings.currency || 'NZD',
      currency_symbol: settings.currency_symbol || '$',
      tax_rate: parseFloat(settings.tax_rate || '15'),
      tax_inclusive: settings.tax_inclusive === 'true',
      branding: tenant.branding || {}
    });
  } else {
    // Fallback to global settings (for backward compatibility)
    db.all(`SELECT key, value FROM restaurant_settings`, (err, rows) => {
      const settings = {};
      (rows || []).forEach(r => { settings[r.key] = r.value; });
      res.json({
        name: settings.restaurant_name || 'TKawa Restaurant',
        address: settings.restaurant_address || '',
        phone: settings.restaurant_phone || '',
        currency: settings.currency || 'NZD',
        currency_symbol: settings.currency_symbol || '$',
        tax_rate: parseFloat(settings.tax_rate || '15'),
        tax_inclusive: settings.tax_inclusive === 'true',
      });
    });
  }
});

// Tenant-specific branding API
app.get('/api/public/tenant/:slug/branding', (req, res) => {
  const slug = req.params.slug;
  
  db.get(`SELECT * FROM tenants WHERE slug = ?`, [slug], (err, tenant) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    const branding = tenant.branding_json ? JSON.parse(tenant.branding_json) : {};
    const settings = tenant.settings_json ? JSON.parse(tenant.settings_json) : {};

    res.json({
      name: tenant.name,
      logo: branding.logo || null,
      primary_color: branding.primary_color || '#3B82F6',
      secondary_color: branding.secondary_color || '#1E40AF',
      font_family: branding.font_family || 'Inter',
      custom_css: branding.custom_css || null,
      favicon: branding.favicon || null,
      settings: settings
    });
  });
});

// Public order placement (no auth)
app.post('/api/public/orders', (req, res) => {
  // Token is optional for public orders - check if provided
  let customerId = null;
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded.type === 'customer') {
          customerId = decoded.id;
        }
      } catch (err) {
        // Invalid token, continue as guest
      }
    }
  }
  
  const { customer_name, customer_phone, order_type, items, delivery_address, special_instructions, split_payments, scheduled_time } = req.body;
  if (!customer_name || !items || items.length === 0) {
    return res.status(400).json({ error: 'Customer name and items are required' });
  }

  const orderNum = `ON-${Date.now()}`;
  const oType = order_type || 'takeaway';
  let total = 0;
  items.forEach(i => { total += (i.price || 0) * (i.quantity || 1); });

  // Get tax rate from settings
  db.get(`SELECT value FROM restaurant_settings WHERE key = 'tax_rate'`, (err, taxRow) => {
    const taxRate = parseFloat(taxRow?.value || '15');
    const taxAmount = total * taxRate / (100 + taxRate); // inclusive
    const subtotal = total - taxAmount;

    // Validate scheduled time if provided
    let scheduledTimeValue = null;
    if (scheduled_time) {
      const scheduled = new Date(scheduled_time);
      const now = new Date();
      if (scheduled <= now) {
        return res.status(400).json({ error: 'Scheduled time must be in the future' });
      }
      scheduledTimeValue = scheduled_time;
    }

    db.run(
      `INSERT INTO orders (order_number, status, total_amount, subtotal, tax_amount, order_type, customer_name, customer_phone, customer_id, scheduled_time, tenant_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [orderNum, scheduledTimeValue ? 'scheduled' : 'pending', total, subtotal, taxAmount, oType, customer_name, customer_phone || null, customerId, scheduledTimeValue, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        const orderId = this.lastID;

        // Handle delivery (before items to ensure order exists)
        if (oType === 'delivery' && delivery_address) {
          // Get zone_id from request if provided
          const zoneId = req.body.zone_id || null;
          db.run(`INSERT INTO deliveries (order_id, delivery_address, zone_id, status, tenant_id) VALUES (?, ?, ?, 'pending', ?)`, [orderId, delivery_address, zoneId, req.tenantId]);
        }

        if (items.length > 0) {
          let itemsProcessed = 0;
          const totalItems = items.length;
          
          const processItem = (itemIndex) => {
            if (itemIndex >= totalItems) {
              // All items processed
              // Update customer stats and earn loyalty points if customer is logged in
              if (customerId) {
                db.run(`UPDATE customers 
                        SET total_orders = total_orders + 1,
                            total_spent = total_spent + ?,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = ? AND tenant_id = ?`,
                  [total, customerId, req.tenantId],
                  (err) => {
                    if (err) {
                      console.error('Error updating customer stats:', err);
                    }

                    // Earn loyalty points (10% of order value, rounded down)
                    const pointsToEarn = Math.floor(total * 0.1);
                    if (pointsToEarn > 0) {
                      db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, loyalty) => {
                        if (!err) {
                          if (!loyalty) {
                            db.run(`INSERT INTO loyalty_points (customer_id, points_balance, total_points_earned, tenant_id)
                                    VALUES (?, ?, ?, ?)`,
                              [customerId, pointsToEarn, pointsToEarn, req.tenantId]);
                          } else {
                            const newBalance = loyalty.points_balance + pointsToEarn;
                            db.run(`UPDATE loyalty_points 
                                    SET points_balance = ?, total_points_earned = total_points_earned + ?, updated_at = CURRENT_TIMESTAMP
                                    WHERE customer_id = ? AND tenant_id = ?`,
                              [newBalance, pointsToEarn, customerId, req.tenantId]);
                            
                            // Update tier
                            let tier = 'Bronze';
                            if (newBalance >= 1000) {
                              tier = 'Gold';
                            } else if (newBalance >= 500) {
                              tier = 'Silver';
                            }
                            db.run(`UPDATE loyalty_points SET tier = ? WHERE customer_id = ? AND tenant_id = ?`, [tier, customerId, req.tenantId]);
                          }
                          // Log transaction
                          db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                                  VALUES (?, ?, ?, ?, ?, ?)`,
                            [customerId, pointsToEarn, 'earned', orderId, `Points earned from order ${orderNum}`, req.tenantId]);
                        }
                      });
                    }
                  }
                );
              }
              
              // Handle split payments if provided
              if (split_payments && Array.isArray(split_payments) && split_payments.length > 0) {
                split_payments.forEach((split, index) => {
                  db.run(`INSERT INTO payments (order_id, payment_method, amount, status, notes, tenant_id)
                          VALUES (?, 'split', ?, 'pending', ?, ?)`,
                    [orderId, split.amount, `Split payment ${index + 1}/${split_payments.length} - ${split.name || 'Person ' + (index + 1)}`, req.tenantId]);
                });
              }

              // Send order confirmation notification
              if (notificationService && (customer_name || customer_phone)) {
                db.get(`SELECT * FROM orders WHERE id = ? AND tenant_id = ?`, [orderId, req.tenantId], (err, order) => {
                  if (!err && order) {
                    db.all(`SELECT oi.*, mi.name as menu_item_name
                            FROM order_items oi
                            LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
                            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [orderId, req.tenantId], (err, items) => {
                      notificationService.notifyOrderPlaced({ ...order, customer_email: null, customer_phone }, items || []);
                    });
                  }
                });
              }

              // Calculate estimated ready time based on order complexity
              const itemCount = items.length;
              const baseTime = oType === 'delivery' ? 45 : 20; // minutes
              const complexityTime = Math.ceil(itemCount * 2); // 2 min per item
              const estimatedMinutes = baseTime + complexityTime;

              emitUpdate('orders:updated', null);
              res.status(201).json({ 
                order_id: orderId, 
                order_number: orderNum, 
                estimated_time: `${estimatedMinutes} min`,
                estimated_minutes: estimatedMinutes,
                points_earned: customerId ? Math.floor(total * 0.1) : 0
              });
              return;
            }
            
            const item = items[itemIndex];
            db.run(
              `INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`,
              [orderId, item.menu_item_id, item.quantity || 1, item.price, item.special_instructions || null, req.tenantId],
              function(err) {
                if (err) {
                  console.error('Error inserting order item:', err);
                  itemsProcessed++;
                  processItem(itemIndex + 1);
                  return;
                }
                
                const orderItemId = this.lastID;
                
                // Insert modifiers for this order item
                if (item.modifiers && Array.isArray(item.modifiers) && item.modifiers.length > 0) {
                  const modifierStmt = db.prepare(`INSERT INTO order_item_modifiers (order_item_id, modifier_id, tenant_id) VALUES (?, ?, ?)`);
                  let modifiersProcessed = 0;
                  
                  if (item.modifiers.length === 0) {
                    modifierStmt.finalize();
                    itemsProcessed++;
                    processItem(itemIndex + 1);
                  } else {
                    item.modifiers.forEach(modifierId => {
                      modifierStmt.run([orderItemId, modifierId, req.tenantId], (err) => {
                        if (err) console.error('Error inserting modifier:', err);
                        modifiersProcessed++;
                        if (modifiersProcessed === item.modifiers.length) {
                          modifierStmt.finalize();
                          itemsProcessed++;
                          processItem(itemIndex + 1);
                        }
                      });
                    });
                  }
                } else {
                  itemsProcessed++;
                  processItem(itemIndex + 1);
                }
              }
            );
          };
          
          // Start processing items
          processItem(0);
        } else {
          emitUpdate('orders:updated', null);
          res.status(201).json({ order_id: orderId, order_number: orderNum, estimated_time: oType === 'delivery' ? '45 min' : '20 min' });
        }

        // Handle delivery
        if (oType === 'delivery' && delivery_address) {
          db.run(`INSERT INTO deliveries (order_id, delivery_address, status, tenant_id) VALUES (?, ?, 'pending', ?)`, [orderId, delivery_address, req.tenantId]);
        }
      }
    );
  });
});

// Public order status tracking (no auth)
app.get('/api/public/orders/:orderNumber/status', (req, res) => {
  db.get(`SELECT id, order_number, status, order_type, total_amount, created_at, customer_name
          FROM orders WHERE order_number = ? AND tenant_id = ?`, [req.params.orderNumber, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all(`SELECT oi.quantity, oi.price, mi.name as item_name
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?`, [order.id, req.tenantId], (err, items) => {
      res.json({ order, items: items || [] });
    });
  });
});

// ==================== QR TABLE ORDERING ====================

// Get menu for a table (no auth)
app.get('/api/public/tables/:tableId/menu', (req, res) => {
  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND is_active = 1`, [req.params.tableId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });

    // Return table + menu
    db.all(`SELECT mi.*, mc.name as category_name, mc.display_order
            FROM menu_items mi
            LEFT JOIN menu_categories mc ON mi.category = mc.name
            WHERE mi.is_available = 1 AND COALESCE(mi.is_86d, 0) = 0
            ORDER BY mc.display_order, mi.name`, (err, items) => {
      db.all(`SELECT * FROM menu_categories WHERE is_active = 1 ORDER BY display_order`, (err, categories) => {
        db.all(`SELECT * FROM modifiers`, (err, modifiers) => {
          db.all(`SELECT * FROM restaurant_settings`, (err, settRows) => {
            const settings = {};
            (settRows || []).forEach(r => { settings[r.key] = r.value; });
            res.json({
              table,
              items: items || [],
              categories: categories || [],
              modifiers: modifiers || [],
              restaurant: {
                name: settings.restaurant_name || 'TKawa Restaurant',
                currency_symbol: settings.currency_symbol || '$',
              }
            });
          });
        });
      });
    });
  });
});

// Place order from QR (no auth)
app.post('/api/public/tables/:tableId/order', (req, res) => {
  const tableId = req.params.tableId;
  const { customer_name, items } = req.body;
  if (!items || items.length === 0) return res.status(400).json({ error: 'Items required' });

  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND is_active = 1 AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });

    let total = 0;
    items.forEach(i => { total += (i.price || 0) * (i.quantity || 1); });
    const orderNum = `QR-${Date.now()}`;

    db.run(
      `INSERT INTO orders (order_number, status, total_amount, order_type, customer_name, table_id, covers, tenant_id)
       VALUES (?, 'pending', ?, 'dine_in', ?, ?, 1, ?)`,
      [orderNum, total, customer_name || 'QR Order', tableId, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        const orderId = this.lastID;
        const stmt = db.prepare(`INSERT INTO order_items (order_id, menu_item_id, quantity, price, special_instructions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`);
        items.forEach(item => {
          stmt.run([orderId, item.menu_item_id, item.quantity || 1, item.price, item.special_instructions || null, req.tenantId]);
        });
        stmt.finalize();

        // Update table status
        if (table.status === 'available') {
          db.run(`UPDATE restaurant_tables SET status = 'occupied', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId]);
          emitUpdate('tables:updated', null);
        }

        emitUpdate('orders:updated', null);
        res.status(201).json({ order_id: orderId, order_number: orderNum });
      }
    );
  });
});

// ==================== CUSTOMER AUTHENTICATION API ====================

// Customer registration
app.post('/api/public/customers/register', async (req, res) => {
  const { name, email, phone, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }

  // Check if customer already exists
  db.get(`SELECT id FROM customers WHERE (email = ? OR phone = ?) AND tenant_id = ?`, [email, phone || '', req.tenantId], async (err, existing) => {
    if (err) return res.status(500).json({ error: err.message });
    if (existing) {
      return res.status(400).json({ error: 'Email or phone already registered' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create customer
    db.run(
      `INSERT INTO customers (name, email, phone, password_hash, tenant_id) VALUES (?, ?, ?, ?, ?)`,
      [name, email, phone || null, passwordHash, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        const customerId = this.lastID;

        // Generate JWT token
        const token = jwt.sign(
          { id: customerId, email, type: 'customer' },
          JWT_SECRET,
          { expiresIn: '30d' }
        );

        // Get customer data
        db.get(`SELECT id, name, email, phone, address, created_at FROM customers WHERE id = ? AND tenant_id = ?`, [customerId, req.tenantId], (err, customer) => {
          if (err) return res.status(500).json({ error: err.message });
          res.status(201).json({ token, customer });
        });
      }
    );
  });
});

// Customer login
app.post('/api/public/customers/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  db.get(`SELECT * FROM customers WHERE email = ? AND tenant_id = ?`, [email, req.tenantId], async (err, customer) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!customer) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!customer.password_hash) {
      return res.status(401).json({ error: 'Account not set up for login. Please register.' });
    }

    // Verify password
    try {
      const validPassword = await bcrypt.compare(password, customer.password_hash);
      if (!validPassword) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    } catch (bcryptError) {
      return res.status(500).json({ error: 'Authentication error' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: customer.id, email: customer.email, type: 'customer' },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    // Return customer data (without password_hash)
    const { password_hash, ...customerData } = customer;
    res.json({ token, customer: customerData });
  });
});

// Get current customer (authenticated)
app.get('/api/public/customers/me', authenticateToken, (req, res) => {
  // Check if token is for customer
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.get(`SELECT id, name, email, phone, address, total_orders, total_spent, created_at FROM customers WHERE id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, customer) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    res.json(customer);
  });
});

// Update customer profile
app.put('/api/public/customers/me', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { name, phone, address } = req.body;
  const updates = [];
  const values = [];

  if (name) { updates.push('name = ?'); values.push(name); }
  if (phone !== undefined) { updates.push('phone = ?'); values.push(phone); }
  if (address !== undefined) { updates.push('address = ?'); values.push(address); }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }

  updates.push('updated_at = CURRENT_TIMESTAMP');
  values.push(req.user.id);

  db.run(
    `UPDATE customers SET ${updates.join(', ')} WHERE id = ? AND tenant_id = ?`,
    [...values, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT id, name, email, phone, address, total_orders, total_spent, created_at FROM customers WHERE id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, customer) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(customer);
      });
    }
  );
});

// Get saved addresses
app.get('/api/public/customers/me/addresses', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.all(`SELECT * FROM customer_saved_addresses WHERE customer_id = ? AND tenant_id = ? ORDER BY is_default DESC, created_at DESC`, [req.user.id, req.tenantId], (err, addresses) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(addresses || []);
  });
});

// Add saved address
app.post('/api/public/customers/me/addresses', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { label, address, city, postcode, is_default } = req.body;

  if (!label || !address) {
    return res.status(400).json({ error: 'Label and address are required' });
  }

  // If this is set as default, unset other defaults
  if (is_default) {
    db.run(`UPDATE customer_saved_addresses SET is_default = 0 WHERE customer_id = ? AND tenant_id = ?`, [req.user.id, req.tenantId]);
  }

  db.run(
    `INSERT INTO customer_saved_addresses (customer_id, label, address, city, postcode, is_default, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [req.user.id, label, address, city || null, postcode || null, is_default ? 1 : 0, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get(`SELECT * FROM customer_saved_addresses WHERE id = ?`, [this.lastID], (err, address) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json(address);
      });
    }
  );
});

// Get customer favorites
app.get('/api/public/customers/me/favorites', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.all(
    `SELECT mi.*, cf.created_at as favorited_at
     FROM customer_favorites cf
     INNER JOIN menu_items mi ON cf.menu_item_id = mi.id
     WHERE cf.customer_id = ? AND mi.is_available = 1 AND cf.tenant_id = ?
     ORDER BY cf.created_at DESC`,
    [req.user.id, req.tenantId],
    (err, favorites) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(favorites || []);
    }
  );
});

// Add favorite
app.post('/api/public/customers/me/favorites', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { menu_item_id } = req.body;
  if (!menu_item_id) {
    return res.status(400).json({ error: 'Menu item ID is required' });
  }

  db.run(
    `INSERT OR IGNORE INTO customer_favorites (customer_id, menu_item_id, tenant_id) VALUES (?, ?, ?)`,
    [req.user.id, menu_item_id, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ message: 'Added to favorites' });
    }
  );
});

// Remove favorite
app.delete('/api/public/customers/me/favorites/:menuItemId', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.run(
    `DELETE FROM customer_favorites WHERE customer_id = ? AND menu_item_id = ? AND tenant_id = ?`,
    [req.user.id, req.params.menuItemId, req.tenantId],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Removed from favorites' });
    }
  );
});

// ==================== DELIVERY ZONES API ====================

// Get all delivery zones (public)
app.get('/api/public/delivery-zones', (req, res) => {
  db.all(`SELECT * FROM delivery_zones WHERE is_active = 1 AND tenant_id = ? ORDER BY name`, [req.tenantId], (err, zones) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(zones || []);
  });
});

// Calculate delivery fee based on address/postcode
app.post('/api/public/delivery-zones/calculate-fee', (req, res) => {
  const { address, postcode, subtotal } = req.body;

  if (!address && !postcode) {
    return res.status(400).json({ error: 'Address or postcode is required' });
  }

  // Find matching zone by postcode
  db.all(`SELECT * FROM delivery_zones WHERE is_active = 1 AND tenant_id = ?`, [req.tenantId], (err, zones) => {
    if (err) return res.status(500).json({ error: err.message });

    let matchedZone = null;
    if (postcode) {
      matchedZone = zones.find(zone => {
        const postcodes = zone.postcodes.split(',').map(p => p.trim());
        return postcodes.some(p => postcode.toString().startsWith(p) || postcode.toString().includes(p));
      });
    }

    // If no zone matched, use default zone or first zone
    if (!matchedZone && zones.length > 0) {
      matchedZone = zones[0]; // Default to first zone
    }

    if (!matchedZone) {
      return res.json({ zone: null, fee: 0, message: 'No delivery zones configured' });
    }

    // Check minimum order amount
    if (subtotal && matchedZone.min_order_amount > 0 && subtotal < matchedZone.min_order_amount) {
      return res.json({
        zone: matchedZone,
        fee: matchedZone.base_fee || 0,
        min_order_required: matchedZone.min_order_amount,
        message: `Minimum order of $${matchedZone.min_order_amount} required for delivery`
      });
    }

    // Calculate fee (base + per_km if distance provided, otherwise just base)
    const fee = matchedZone.base_fee || 0;

    res.json({
      zone: matchedZone,
      fee: fee,
      zone_name: matchedZone.name
    });
  });
});

// Get customer order history
app.get('/api/public/customers/me/orders', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { status, limit = 50 } = req.query;
  let query = `SELECT o.*, 
    (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count
    FROM orders o
    WHERE o.customer_id = ? AND o.tenant_id = ?`;
  
  const params = [req.user.id, req.tenantId];
  if (status) {
    query += ` AND o.status = ?`;
    params.push(status);
  }
  
  query += ` ORDER BY o.created_at DESC LIMIT ?`;
  params.push(parseInt(limit));

  db.all(query, params, (err, orders) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(orders || []);
  });
});

// Get single order with items for customer
app.get('/api/public/customers/me/orders/:orderId', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.get(`SELECT * FROM orders WHERE id = ? AND customer_id = ? AND tenant_id = ?`, [req.params.orderId, req.user.id, req.tenantId], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all(`SELECT oi.*, mi.name as menu_item_name, mi.image_url
            FROM order_items oi
            INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
            WHERE oi.order_id = ? AND oi.voided_at IS NULL AND oi.tenant_id = ?
            ORDER BY oi.id ASC`, [order.id, req.tenantId], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      // Get modifiers for each item
      const itemsWithModifiers = items.map(item => {
        return new Promise((resolve) => {
          db.all(`SELECT m.id, m.name, m.price_adjustment
                  FROM order_item_modifiers oim
                  INNER JOIN modifiers m ON oim.modifier_id = m.id
                  WHERE oim.order_item_id = ? AND oim.tenant_id = ?`, [item.id, req.tenantId], (err, modifiers) => {
            resolve({ ...item, modifiers: modifiers || [] });
          });
        });
      });

      Promise.all(itemsWithModifiers).then(itemsWithMods => {
        res.json({ order, items: itemsWithMods });
      });
    });
  });
});

// Get customer loyalty points
app.get('/api/public/customers/me/loyalty', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ?`, [req.user.id], (err, points) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!points) {
      // Initialize loyalty account
      db.run(`INSERT INTO loyalty_points (customer_id) VALUES (?)`, [req.user.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.get(`SELECT * FROM loyalty_points WHERE customer_id = ?`, [req.user.id], (err, newPoints) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json(newPoints);
        });
      });
    } else {
      res.json(points);
    }
  });
});

// Redeem loyalty points (for discount)
app.post('/api/public/customers/me/loyalty/redeem', authenticateToken, (req, res) => {
  if (req.user.type !== 'customer') {
    return res.status(403).json({ error: 'Invalid token type' });
  }

  const { points, orderId, notes } = req.body;

  if (!points || points <= 0) {
    return res.status(400).json({ error: 'Valid points amount is required' });
  }

  db.get(`SELECT * FROM loyalty_points WHERE customer_id = ? AND tenant_id = ?`, [req.user.id, req.tenantId], (err, loyalty) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!loyalty || loyalty.points_balance < points) {
      return res.status(400).json({ error: 'Insufficient points balance' });
    }

    const newBalance = loyalty.points_balance - points;
    db.run(`UPDATE loyalty_points 
            SET points_balance = ?, updated_at = CURRENT_TIMESTAMP
            WHERE customer_id = ? AND tenant_id = ?`,
      [newBalance, req.user.id, req.tenantId],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });

        // Log transaction
        db.run(`INSERT INTO loyalty_transactions (customer_id, points_change, transaction_type, order_id, notes, tenant_id)
                VALUES (?, ?, ?, ?, ?, ?)`,
          [req.user.id, -points, 'redeemed', orderId || null, notes || 'Points redeemed', req.tenantId]);

        res.json({ 
          message: 'Points redeemed successfully',
          points_redeemed: points,
          new_balance: newBalance
        });
      }
    );
  });
});

// Call waiter from QR (no auth)
app.post('/api/public/tables/:tableId/call-waiter', (req, res) => {
  const tableId = req.params.tableId;
  db.get(`SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?`, [tableId, req.tenantId], (err, table) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!table) return res.status(404).json({ error: 'Table not found' });
    emitUpdate('waiter:call', { table_id: tableId, table_name: table.name, area: table.area_id, time: new Date().toISOString() });
    res.json({ success: true, message: 'Waiter has been notified' });
  });
});

} // end __SKIP_PUBLIC

// (Employee scheduling tables + tenant_id migration live in database/schema.js + tenantTables.js)

// Schedule CRUD
app.get('/api/schedules', authenticateToken, (req, res) => {
  const { startDate, endDate, user_id } = req.query;
  let sql = `SELECT s.*, u.username, u.role FROM schedules s INNER JOIN users u ON s.user_id = u.id WHERE s.tenant_id = ?`;
  const params = [req.tenantId];
  if (startDate) { sql += ` AND s.shift_date >= ?`; params.push(startDate); }
  if (endDate) { sql += ` AND s.shift_date <= ?`; params.push(endDate); }
  if (user_id) { sql += ` AND s.user_id = ?`; params.push(user_id); }
  sql += ` ORDER BY s.shift_date, s.start_time`;
  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/schedules', authenticateToken, (req, res) => {
  const { user_id, shift_date, start_time, end_time, break_minutes, role, notes } = req.body;
  db.run(`INSERT INTO schedules (user_id, shift_date, start_time, end_time, break_minutes, role, notes, tenant_id) VALUES (?,?,?,?,?,?,?,?)`,
    [user_id, shift_date, start_time, end_time, break_minutes || 0, role, notes, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    const schedId = this.lastID;
    // Auto-generate checklists for this date
    generateChecklistsForDate(db, req.tenantId, shift_date, {
      userId: req.user.id, autoGenerated: true, triggerType: 'roster_sync',
    }).catch(() => {});
    res.status(201).json({ id: schedId, checklists_synced: true });
  });
});

app.put('/api/schedules/:id', authenticateToken, (req, res) => {
  const { user_id, shift_date, start_time, end_time, break_minutes, role, status, notes } = req.body;
  // Get old schedule to detect date/role changes
  db.get(`SELECT * FROM schedules WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (e0, oldSched) => {
    db.run(`UPDATE schedules SET user_id=?, shift_date=?, start_time=?, end_time=?, break_minutes=?, role=?, status=?, notes=? WHERE id=? AND tenant_id=?`,
      [user_id, shift_date, start_time, end_time, break_minutes, role, status, notes, req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      // Auto-sync checklists for new date
      if (shift_date) {
        generateChecklistsForDate(db, req.tenantId, shift_date, {
          userId: req.user.id, autoGenerated: true, triggerType: 'roster_sync',
        }).catch(() => {});
      }
      // If date changed, also regenerate for old date
      if (oldSched && oldSched.shift_date && oldSched.shift_date !== shift_date) {
        generateChecklistsForDate(db, req.tenantId, oldSched.shift_date, {
          userId: req.user.id, autoGenerated: true, triggerType: 'roster_sync',
        }).catch(() => {});
      }
      res.json({ success: true, checklists_synced: true });
    });
  });
});

app.delete('/api/schedules/:id', authenticateToken, (req, res) => {
  // Fetch before delete so we can redistribute checklists
  db.get(`SELECT * FROM schedules WHERE id=? AND tenant_id=?`, [req.params.id, req.tenantId], (e0, sched) => {
    db.run(`DELETE FROM schedules WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      // Mark the no-show staff's pending checklists as redistributed
      if (sched && sched.user_id && sched.shift_date) {
        db.run(
          `UPDATE checklist_instances SET status='redistributed' WHERE tenant_id=? AND assigned_to=? AND instance_date=? AND status IN ('pending','in_progress')`,
          [req.tenantId, sched.user_id, sched.shift_date], () => {}
        );
      }
      res.json({ success: true, checklists_redistributed: !!(sched && sched.user_id) });
    });
  });
});

// Availability
app.get('/api/availability/:userId', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM availability WHERE user_id = ? AND tenant_id = ? ORDER BY day_of_week`, [req.params.userId, req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.put('/api/availability/:userId', authenticateToken, (req, res) => {
  const { availability } = req.body; // Array of { day_of_week, available_from, available_to, is_available }
  db.run(`DELETE FROM availability WHERE user_id = ? AND tenant_id = ?`, [req.params.userId, req.tenantId], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!availability || availability.length === 0) return res.json({ success: true });
    const stmt = db.prepare(`INSERT INTO availability (user_id, day_of_week, available_from, available_to, is_available, tenant_id) VALUES (?,?,?,?,?,?)`);
    availability.forEach(a => stmt.run([req.params.userId, a.day_of_week, a.available_from, a.available_to, a.is_available ? 1 : 0, req.tenantId]));
    stmt.finalize();
    res.json({ success: true });
  });
});

// Clock in/out
app.post('/api/clock/in', authenticateToken, (req, res) => {
  db.run(`INSERT INTO clock_events (user_id, event_type, tenant_id) VALUES (?, 'clock_in', ?)`, [req.user.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, event_type: 'clock_in', timestamp: new Date().toISOString() });
  });
});

app.post('/api/clock/out', authenticateToken, (req, res) => {
  db.run(`INSERT INTO clock_events (user_id, event_type, tenant_id) VALUES (?, 'clock_out', ?)`, [req.user.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, event_type: 'clock_out', timestamp: new Date().toISOString() });
  });
});

// Labor cost report
app.get('/api/labor/cost', authenticateToken, (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) return res.status(400).json({ error: 'startDate and endDate required' });

  db.all(`SELECT s.*, u.username, u.hourly_rate
          FROM schedules s
          INNER JOIN users u ON s.user_id = u.id
          WHERE s.shift_date BETWEEN ? AND ? AND s.tenant_id = ?
          ORDER BY s.shift_date`, [startDate, endDate, req.tenantId], (err, schedules) => {
    if (err) return res.status(500).json({ error: err.message });

    let totalHours = 0, totalCost = 0;
    const byUser = {};
    (schedules || []).forEach(s => {
      const start = new Date(`2000-01-01T${s.start_time}`);
      const end = new Date(`2000-01-01T${s.end_time}`);
      const hours = Math.max(0, (end - start) / 3600000) - (s.break_minutes || 0) / 60;
      const cost = hours * (s.hourly_rate || 0);
      totalHours += hours;
      totalCost += cost;
      if (!byUser[s.username]) byUser[s.username] = { hours: 0, cost: 0 };
      byUser[s.username].hours += hours;
      byUser[s.username].cost += cost;
    });

    res.json({ total_hours: totalHours, total_cost: totalCost, by_user: byUser, schedules: schedules || [] });
  });
});

// ==================== LOCATIONS (Multi-Location) ====================

app.get('/api/locations', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM locations WHERE tenant_id = ? ORDER BY name`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/locations', authenticateToken, (req, res) => {
  const { name, address, phone, tax_rate, currency, timezone } = req.body;
  db.run(`INSERT INTO locations (name, address, phone, tax_rate, currency, timezone, tenant_id) VALUES (?,?,?,?,?,?,?)`,
    [name, address, phone, tax_rate || 15, currency || 'NZD', timezone || 'Pacific/Auckland', req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.put('/api/locations/:id', authenticateToken, (req, res) => {
  const { name, address, phone, tax_rate, currency, timezone, is_active } = req.body;
  db.run(`UPDATE locations SET name=?, address=?, phone=?, tax_rate=?, currency=?, timezone=?, is_active=? WHERE id=? AND tenant_id=?`,
    [name, address, phone, tax_rate, currency, timezone, is_active ? 1 : 0, req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.delete('/api/locations/:id', authenticateToken, (req, res) => {
  db.run(`DELETE FROM locations WHERE id = ? AND tenant_id = ?`, [req.params.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// ==================== CRM / SEGMENTS / CAMPAIGNS ====================

app.get('/api/segments', authenticateToken, (req, res) => {
  db.all(`SELECT * FROM customer_segments WHERE tenant_id = ? ORDER BY name`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/segments', authenticateToken, (req, res) => {
  const { name, criteria_json, auto_update } = req.body;
  db.run(`INSERT INTO customer_segments (name, criteria_json, auto_update, tenant_id) VALUES (?,?,?,?)`,
    [name, JSON.stringify(criteria_json), auto_update ? 1 : 0, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.get('/api/campaigns', authenticateToken, (req, res) => {
  db.all(`SELECT c.*, cs.name as segment_name FROM campaigns c LEFT JOIN customer_segments cs ON c.segment_id = cs.id WHERE c.tenant_id = ? ORDER BY c.created_at DESC`, [req.tenantId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/campaigns', authenticateToken, (req, res) => {
  const { name, type, segment_id, subject, body, scheduled_at } = req.body;
  db.run(`INSERT INTO campaigns (name, type, segment_id, subject, body, scheduled_at, created_by, tenant_id) VALUES (?,?,?,?,?,?,?,?)`,
    [name, type || 'email', segment_id, subject, body, scheduled_at, req.user.id, req.tenantId], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.post('/api/campaigns/:id/send', authenticateToken, (req, res) => {
  db.run(`UPDATE campaigns SET status = 'sent', sent_at = CURRENT_TIMESTAMP WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    // In a real implementation, this would trigger email/SMS sending via notification service
    res.json({ success: true, message: 'Campaign marked as sent' });
  });
});

app.get('/api/customers/:id/recommendations', authenticateToken, (req, res) => {
  // Recommend items similar to what the customer usually orders
  db.all(`SELECT mi.id, mi.name, mi.price, mi.category, COUNT(*) as order_count
          FROM order_items oi
          INNER JOIN orders o ON oi.order_id = o.id
          INNER JOIN menu_items mi ON oi.menu_item_id = mi.id
          WHERE o.customer_id = ?
          GROUP BY mi.id
          ORDER BY order_count DESC LIMIT 10`, [req.params.id], (err, favorites) => {
    if (err) return res.status(500).json({ error: err.message });

    // Get customer preferences
    db.all(`SELECT * FROM customer_preferences WHERE customer_id = ?`, [req.params.id], (err, prefs) => {
      res.json({ favorites: favorites || [], preferences: prefs || [] });
    });
  });
});

// ==================== API KEYS & WEBHOOKS ====================

app.get('/api/api-keys', authenticateToken, requirePermission('settings.access'), (req, res) => {
  db.all(`SELECT id, name, permissions, rate_limit, is_active, created_at FROM api_keys ORDER BY created_at DESC`, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/api-keys', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const { name, permissions, rate_limit } = req.body;
  const crypto = require('crypto');
  const rawKey = crypto.randomBytes(32).toString('hex');
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

  db.run(`INSERT INTO api_keys (key_hash, name, permissions, rate_limit, created_by) VALUES (?,?,?,?,?)`,
    [keyHash, name, JSON.stringify(permissions || []), rate_limit || 100, req.user.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID, api_key: rawKey, message: 'Save this key - it cannot be shown again' });
  });
});

app.delete('/api/api-keys/:id', authenticateToken, requirePermission('settings.access'), (req, res) => {
  db.run(`DELETE FROM api_keys WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.get('/api/webhooks', authenticateToken, requirePermission('settings.access'), (req, res) => {
  db.all(`SELECT * FROM webhooks ORDER BY created_at DESC`, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

app.post('/api/webhooks', authenticateToken, requirePermission('settings.access'), (req, res) => {
  const { url, events, secret } = req.body;
  const crypto = require('crypto');
  db.run(`INSERT INTO webhooks (url, events, secret, created_by) VALUES (?,?,?,?)`,
    [url, JSON.stringify(events || []), secret || crypto.randomBytes(16).toString('hex'), req.user.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.delete('/api/webhooks/:id', authenticateToken, requirePermission('settings.access'), (req, res) => {
  db.run(`DELETE FROM webhooks WHERE id = ?`, [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// ==================== NOTIFICATION SETTINGS ====================

app.get('/api/settings/notifications', authenticateToken, (req, res) => {
  db.all(`SELECT key, value FROM restaurant_settings WHERE key LIKE 'smtp_%' OR key LIKE 'notification_%'`, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const settings = {};
    (rows || []).forEach(r => { settings[r.key] = r.value; });
    res.json(settings);
  });
});

app.put('/api/settings/notifications', authenticateToken, (req, res) => {
  const allowed = ['smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'smtp_from', 'smtp_secure',
    'notification_order_confirm', 'notification_low_stock', 'notification_manager_email',
    'notification_daily_summary'];
  const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return res.status(400).json({ error: 'No valid settings' });

  const stmt = db.prepare(`INSERT OR REPLACE INTO restaurant_settings (key, value) VALUES (?, ?)`);
  updates.forEach(([k, v]) => stmt.run([k, String(v)]));
  stmt.finalize();

  // Reload notification service settings
  if (notificationService) notificationService.reloadSettings();

  res.json({ success: true });
});

app.post('/api/settings/notifications/test', authenticateToken, async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });
  if (!notificationService) return res.status(400).json({ error: 'Notification service not initialized' });
  
  const result = await notificationService.sendEmail(email, 'Test Email from TKawa POS', '<h2>Test Email</h2><p>If you received this, your email configuration is working correctly!</p>');
  res.json(result);
});

// ==================== SAAS TENANT ROUTES ====================
// Note: Tenant routes are already mounted above before tenant context middleware

// ==================== SUPER ADMIN ROUTES ====================
const authenticateSuperAdmin = require('./middleware/superAdminAuth');

/** Only `super_admin` role may create/update/deactivate other super admin accounts (not support_admin). */
const requireSuperAdminOwnerRole = (req, res, next) => {
  if (req.superAdmin?.role && req.superAdmin.role !== 'super_admin') {
    return res.status(403).json({ error: 'This action requires a full super administrator role' });
  }
  next();
};

app.get('/api/super-admin/me', authenticateSuperAdmin, (req, res) => {
  db.get(
    `SELECT id, username, email, full_name, role, totp_enabled FROM super_admins WHERE id = ?`,
    [req.superAdmin.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Not found' });
      res.json(row);
    }
  );
});

app.post('/api/super-admin/2fa/setup', authenticateSuperAdmin, async (req, res) => {
  try {
    const { generateSecret, generateURI } = await import('otplib');
    const secret = generateSecret();
    const otpauth_url = generateURI({
      issuer: 'TKawa',
      label: req.superAdmin.email || req.superAdmin.username,
      secret,
    });
    res.json({ secret, otpauth_url });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/super-admin/2fa/enable', authenticateSuperAdmin, async (req, res) => {
  const { secret, token } = req.body;
  if (!secret || !token) {
    return res.status(400).json({ error: 'secret and token are required' });
  }
  let totpVerifySync;
  try {
    ({ verifySync: totpVerifySync } = await import('otplib'));
  } catch (e) {
    return res.status(500).json({ error: 'Two-factor library failed to load' });
  }
  const vr = totpVerifySync({
    secret,
    token: String(token).trim().replace(/\s/g, ''),
  });
  if (!vr.valid) return res.status(400).json({ error: 'Invalid authenticator code' });
  db.run(
    `UPDATE super_admins SET totp_secret = ?, totp_enabled = 1 WHERE id = ?`,
    [secret, req.superAdmin.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Two-factor authentication enabled' });
    }
  );
});

app.post('/api/super-admin/2fa/disable', authenticateSuperAdmin, (req, res) => {
  db.run(
    `UPDATE super_admins SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?`,
    [req.superAdmin.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Two-factor authentication disabled' });
    }
  );
});

const supportRoutes = require('./routes/support')(db, authenticateToken, requireRole);
app.use('/', supportRoutes);

const billingRoutes = require('./routes/billing')(db, authenticateSuperAdmin);
app.use('/', billingRoutes);

// Tenant-facing: get my plan features and any overrides
app.get('/api/tenant/my-features', authenticateToken, (req, res) => {
  const userId = req.user.id;

  db.get(`SELECT t.id as tenant_id, t.plan, t.subscription_status
          FROM tenant_users tu
          INNER JOIN tenants t ON tu.tenant_id = t.id
          WHERE tu.user_id = ?
          ORDER BY tu.is_owner DESC LIMIT 1`, [userId], (err, tenantInfo) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!tenantInfo) return res.json({ features: {}, plan: 'basic', subscription_status: 'unknown' });

    const { PLAN_FEATURES } = require('./middleware/featureGate');
    const planFeatures = PLAN_FEATURES[tenantInfo.plan] || PLAN_FEATURES.basic;

    db.all(`SELECT feature_key, enabled FROM tenant_feature_overrides WHERE tenant_id = ?`, [tenantInfo.tenant_id], (err2, overrides) => {
      if (err2) overrides = [];
      const overrideMap = {};
      (overrides || []).forEach(o => { overrideMap[o.feature_key] = o.enabled === 1; });

      const allFeatureKeys = [...new Set([
        ...Object.values(PLAN_FEATURES).flat(),
      ])];

      const features = {};
      allFeatureKeys.forEach(key => {
        const inPlan = planFeatures.includes(key);
        if (overrideMap[key] !== undefined) {
          features[key] = overrideMap[key];
        } else {
          features[key] = inPlan;
        }
      });

      res.json({
        plan: tenantInfo.plan,
        subscription_status: tenantInfo.subscription_status,
        features
      });
    });
  });
});

// Tenant-facing: get announcements for my tenant
app.get('/api/tenant/announcements', authenticateToken, (req, res) => {
  const userId = req.user.id;
  const filterTenantId = req.tenantId != null && req.tenantId !== undefined ? Number(req.tenantId) : null;

  let tenantSql = `SELECT t.id as tenant_id, t.plan
          FROM tenant_users tu
          INNER JOIN tenants t ON tu.tenant_id = t.id
          WHERE tu.user_id = ?`;
  const tenantParams = [userId];
  if (filterTenantId != null && !Number.isNaN(filterTenantId)) {
    tenantSql += ` AND tu.tenant_id = ?`;
    tenantParams.push(filterTenantId);
  }
  tenantSql += ` ORDER BY tu.is_owner DESC LIMIT 1`;

  db.get(tenantSql, tenantParams, (err, tenantInfo) => {
    if (err) return res.status(500).json({ error: err.message });

    const tenantPlan = tenantInfo ? tenantInfo.plan : 'basic';
    const tenantId = tenantInfo ? tenantInfo.tenant_id : null;

    db.all(`SELECT a.id, a.title, a.body, a.type, a.target_type, a.published_at, a.created_at
            FROM announcements a
            WHERE a.published_at IS NOT NULL
            AND (a.target_type = 'all' OR a.target_type = ?)
            ORDER BY a.published_at DESC
            LIMIT 20`, [tenantPlan], (err2, announcements) => {
      if (err2) return res.status(500).json({ error: (err2 || {}).message });

      // Filter out already-read announcements
      if (!tenantId || !announcements || announcements.length === 0) {
        return res.json(announcements || []);
      }

      db.all(`SELECT announcement_id FROM announcement_reads WHERE tenant_id = ?`, [tenantId], (err3, reads) => {
        const readIds = new Set((reads || []).map(r => r.announcement_id));
        const result = (announcements || []).map(a => ({
          ...a,
          is_read: readIds.has(a.id)
        }));
        res.json(result);
      });
    });
  });
});

// Tenant-facing: mark announcement as read
app.post('/api/tenant/announcements/:id/read', authenticateToken, (req, res) => {
  const userId = req.user.id;
  const announcementId = req.params.id;

  db.get(`SELECT tenant_id FROM tenant_users WHERE user_id = ? LIMIT 1`, [userId], (err, tu) => {
    if (err || !tu) return res.status(400).json({ error: 'Could not resolve tenant' });

    db.run(`INSERT OR IGNORE INTO announcement_reads (announcement_id, tenant_id) VALUES (?, ?)`,
      [announcementId, tu.tenant_id], (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
        res.json({ success: true });
      });
  });
});

const healthRoutes = require('./routes/health')(db, authenticateToken, requireRole, authenticateSuperAdmin);
app.use('/', healthRoutes);

const featureRoutes = require('./routes/features')(db, authenticateToken, requireRole, authenticateSuperAdmin);
app.use('/', featureRoutes);

const analyticsRoutes = require('./routes/analytics')(db, authenticateToken, requireRole, authenticateSuperAdmin);
app.use('/', analyticsRoutes);

const bulkRoutes = require('./routes/bulk')(db, authenticateToken, requireRole, authenticateSuperAdmin);
app.use('/', bulkRoutes);

const marketplaceAdminRoutes = require('./routes/marketplaceAdmin')(db, { authenticateSuperAdmin });
app.use('/', marketplaceAdminRoutes);

// Audit logs endpoint for super admin
app.get('/api/saas/audit-logs', authenticateSuperAdmin, (req, res) => {
  const { limit = 50, action, resource_type, from, to } = req.query;
  const maxLimit = Math.min(parseInt(limit, 10) || 50, 10000);
  let query = `SELECT 
    sal.*,
    sa.username as admin_username
  FROM super_admin_audit_logs sal
  LEFT JOIN super_admins sa ON sal.admin_user_id = sa.id
  WHERE 1=1`;
  const params = [];

  if (action) {
    query += ` AND sal.action LIKE ?`;
    params.push(`%${action}%`);
  }
  if (resource_type) {
    query += ` AND sal.resource_type = ?`;
    params.push(resource_type);
  }
  if (from) {
    query += ` AND datetime(sal.created_at) >= datetime(?)`;
    params.push(from);
  }
  if (to) {
    query += ` AND datetime(sal.created_at) <= datetime(?)`;
    params.push(to);
  }

  query += ` ORDER BY sal.created_at DESC LIMIT ?`;
  params.push(maxLimit);

  db.all(query, params, (err, logs) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(logs || []);
  });
});

// Initialize services
const HealthService = require('./services/healthService');
const AlertService = require('./services/alertService');
const TicketService = require('./services/ticketService');

const healthService = new HealthService(db);
const alertService = new AlertService(db, notificationService);
const ticketService = new TicketService(db, notificationService);

// Start health monitoring (every 5 minutes)
setTimeout(() => {
  healthService.startMonitoring(5 * 60 * 1000);
  
  // Check for expiring subscriptions daily
  setInterval(() => {
    alertService.checkExpiringSubscriptions();
  }, 24 * 60 * 60 * 1000);
  
  // Check for ticket escalations every hour
  setInterval(() => {
    ticketService.checkEscalations();
  }, 60 * 60 * 1000);
}, 2000);

// ==================== SAAS SUBSCRIPTION ROUTES ====================
const subscriptionRoutes = require('./routes/subscriptions')(db, authenticateToken);
app.use('/', subscriptionRoutes);

// ==================== ANNOUNCEMENTS ROUTES ====================
const announcementRoutes = require('./routes/announcements')(db);
app.use('/', announcementRoutes);

// ==================== SUPER ADMIN CRUD ROUTES ====================
app.get('/api/super-admin/admins', authenticateSuperAdmin, (req, res) => {
  db.all(
    `SELECT id, username, email, full_name, role, is_active, last_login_at, created_at FROM super_admins ORDER BY created_at DESC`,
    [],
    (err, admins) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(admins || []);
    }
  );
});

app.post('/api/super-admin/admins', authenticateSuperAdmin, requireSuperAdminOwnerRole, (req, res) => {
  const { username, email, password, full_name, role = 'super_admin' } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required' });
  }
  const passwordHash = bcrypt.hashSync(password, 10);
  db.run(
    `INSERT INTO super_admins (username, email, password_hash, full_name, role, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
    [username, email, passwordHash, full_name || null, role],
    function (err) {
      if (err) {
        if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Username or email already exists' });
        return res.status(500).json({ error: err.message });
      }
      db.run(
        `INSERT INTO super_admin_audit_logs (admin_user_id, action, resource_type, resource_id, details_json) VALUES (?, 'create_admin', 'super_admin', ?, ?)`,
        [req.superAdmin?.id, this.lastID, JSON.stringify({ username })]
      );
      res.status(201).json({ id: this.lastID, message: 'Admin created' });
    }
  );
});

app.put('/api/super-admin/admins/:id', authenticateSuperAdmin, requireSuperAdminOwnerRole, (req, res) => {
  const { username, email, full_name, role, password } = req.body;
  const updates = [];
  const params = [];
  if (username !== undefined) { updates.push('username = ?'); params.push(username); }
  if (email !== undefined) { updates.push('email = ?'); params.push(email); }
  if (full_name !== undefined) { updates.push('full_name = ?'); params.push(full_name); }
  if (role !== undefined) { updates.push('role = ?'); params.push(role); }
  if (password) { updates.push('password_hash = ?'); params.push(bcrypt.hashSync(password, 10)); }
  if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });
  params.push(req.params.id);
  db.run(`UPDATE super_admins SET ${updates.join(', ')} WHERE id = ?`, params, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Admin updated' });
  });
});

app.delete('/api/super-admin/admins/:id', authenticateSuperAdmin, requireSuperAdminOwnerRole, (req, res) => {
  if (parseInt(req.params.id) === req.superAdmin?.id) {
    return res.status(400).json({ error: 'Cannot deactivate yourself' });
  }
  db.run(`UPDATE super_admins SET is_active = 0 WHERE id = ?`, [req.params.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    db.run(
      `INSERT INTO super_admin_audit_logs (admin_user_id, action, resource_type, resource_id) VALUES (?, 'deactivate_admin', 'super_admin', ?)`,
      [req.superAdmin?.id, req.params.id]
    );
    res.json({ message: 'Admin deactivated' });
  });
});

app.get('/api/super-admin/settings', authenticateSuperAdmin, (req, res) => {
  db.all(`SELECT * FROM platform_settings`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const settings = {};
    (rows || []).forEach(r => { settings[r.key] = r.value; });
    res.json(settings);
  });
});

app.put('/api/super-admin/settings', authenticateSuperAdmin, (req, res) => {
  const entries = Object.entries(req.body);
  if (entries.length === 0) return res.status(400).json({ error: 'No settings provided' });
  const stmt = db.prepare(`INSERT OR REPLACE INTO platform_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)`);
  entries.forEach(([k, v]) => stmt.run([k, String(v), req.superAdmin?.id]));
  stmt.finalize((err) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(
      `INSERT INTO super_admin_audit_logs (admin_user_id, action, resource_type, details_json) VALUES (?, 'update_settings', 'platform_settings', ?)`,
      [req.superAdmin?.id, JSON.stringify(req.body)]
    );
    res.json({ message: 'Settings updated' });
  });
});

// Global error handling
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
app.use(notFoundHandler);
app.use(errorHandler);

// Start server after schema + migrations (tenant columns must exist before index migration 001)
(async function bootstrap() {
  try {
    await initializeSchema(db);
    const migrator = new MigrationRunner(db);
    await migrator.initialize();
    await migrator.run('001', 'add_indexes', require('./database/migrations/001_add_indexes'));
    await migrator.run('002', 'marketplace', require('./database/migrations/002_marketplace'));
    await migrator.run('003', 'venue_address', require('./database/migrations/003_venue_address'));
    await migrator.run('004', 'consumer_profile_favourites', require('./database/migrations/004_consumer_profile_favourites'));
    await migrator.run('005', 'reviews_referrals_notifications', require('./database/migrations/005_reviews_referrals_notifications'));
    await migrator.run('006', 'invoice_improvements', require('./database/migrations/006_invoice_improvements'));
    await migrator.run('007', 'table_ordering_split', require('./database/migrations/007_table_ordering_split'));
    await migrator.run('008', 'multi_terminal', require('./database/migrations/008_multi_terminal'));
    await migrator.run('009', 'pin_auth', require('./database/migrations/009_pin_auth'));
    await migrator.run('010', 'terminal_token', require('./database/migrations/010_terminal_token'));
    await migrator.run('011', 'marketplace_pos_sync', require('./database/migrations/011_marketplace_pos_sync'));

    // Migrate legacy stock/recipes → unified kitchen_items model
    const migrateToKitchenItems = require('./database/migrateToKitchenItems');
    await migrateToKitchenItems(db);

    if (process.env.REDIS_URL && String(process.env.REDIS_URL).trim()) {
      const { RedisStore } = require('rate-limit-redis');
      try {
        await setupRedisScaling(io, (sendCommand) => {
          _apiLimiter = rateLimit({
            ...apiLimitConfig,
            store: new RedisStore({ sendCommand, prefix: 'tkawa:rl:api:' }),
          });
          _authLimiter = rateLimit({
            ...authLimitConfig,
            store: new RedisStore({ sendCommand, prefix: 'tkawa:rl:auth:' }),
          });
          _superAdminAuthLimiter = rateLimit({
            ...superAdminAuthLimitConfig,
            store: new RedisStore({ sendCommand, prefix: 'tkawa:rl:sa:' }),
          });
        });
      } catch (redisErr) {
        console.error('REDIS_URL is set but Redis setup failed:', redisErr.message);
        process.exit(1);
      }
    }

    // Overdue customer invoice reminder — runs daily
    setInterval(() => {
      const today = new Date().toISOString().slice(0, 10);
      db.all(
        `SELECT ci.*, t.id AS tenant_id FROM customer_invoices ci
         LEFT JOIN tenants t ON t.id = ci.tenant_id
         WHERE ci.status IN ('sent', 'viewed')
           AND ci.due_date < ?
           AND ci.due_date IS NOT NULL`,
        [today],
        (err, invoices) => {
          if (err) return console.error('Overdue invoice check error:', err.message);
          invoices.forEach((inv) => {
            db.run(
              `UPDATE customer_invoices SET status = 'overdue', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [inv.id]
            );
            if (notificationService && inv.customer_email) {
              const daysPast = Math.floor((Date.now() - new Date(inv.due_date).getTime()) / 86400000);
              notificationService.sendEmail(
                inv.customer_email,
                `Invoice ${inv.invoice_number} is overdue`,
                `<p>Dear ${inv.customer_name},</p>
                 <p>Invoice <strong>${inv.invoice_number}</strong> for <strong>$${inv.total_amount?.toFixed(2)}</strong> was due on ${inv.due_date} (${daysPast} day${daysPast !== 1 ? 's' : ''} ago) and remains unpaid.</p>
                 <p>Please arrange payment at your earliest convenience.</p>`
              ).catch(() => {});
            }
          });
          if (invoices.length > 0) {
            console.log(`Marked ${invoices.length} customer invoice(s) as overdue`);
          }
        }
      );
    }, 24 * 60 * 60 * 1000); // every 24 hours

    // Start marketplace sync scheduler (non-blocking, fire-and-forget)
    if (process.env.MARKETPLACE_SYNC_ENABLED !== 'false') {
      const { startScheduler } = require('./services/marketplaceSyncScheduler');
      startScheduler(db);
    }

    if (process.env.NODE_ENV !== 'test') {
      server.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
        console.log(`WebSocket server ready for real-time updates`);
      });
    }
  } catch (err) {
    console.error('Database initialization failed:', err);
    process.exit(1);
  }
})();

module.exports = { app, db, server };