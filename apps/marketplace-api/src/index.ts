import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import http from 'http';
import { config } from './config';
import { initializeDatabase } from './db/init';
import { getPool } from './db/pool';
import { authenticateToken } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth';
import venueRoutes from './routes/venues';
import dealRoutes from './routes/deals';
import consumerRoutes from './routes/consumer';
import walletRoutes from './routes/wallet';
import orderRoutes from './routes/orders';
import vendorRoutes from './routes/vendor';
import vendorOrderRoutes from './routes/vendorOrders';
import adminRoutes from './routes/admin';
import syncRoutes from './routes/sync';
import webhookRoutes from './routes/webhooks';

const app = express();
const server = http.createServer(app);

// --- Middleware ---
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

// --- Health Check ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'marketplace-api' });
});

// --- Auth on all protected routes ---
const publicPaths = [
  '/api/health',
  '/api/auth/',
  '/api/venues',
  '/api/deals',
  '/api/webhooks/',
  '/api/sync/',
];

app.use('/api/', (req, res, next) => {
  // req.originalUrl has the full path; req.path is relative to mount point
  const fullPath = req.originalUrl;
  const isPublic = publicPaths.some(
    (p) => fullPath === p || fullPath.startsWith(p)
  );
  if (isPublic) return next();
  authenticateToken(req, res, next);
});

// --- Route Mounting ---
const pool = getPool();

// Routes will be mounted here as they are built:
app.use('/', authRoutes(pool, { authLimiter }));
app.use('/', venueRoutes(pool));
app.use('/', dealRoutes(pool));
app.use('/', consumerRoutes(pool));
app.use('/', walletRoutes(pool));
app.use('/', orderRoutes(pool));
app.use('/', vendorRoutes(pool));
app.use('/', vendorOrderRoutes(pool));
app.use('/', adminRoutes(pool));
app.use('/', syncRoutes(pool));
app.use('/', webhookRoutes(pool));

// --- Error Handling ---
app.use(notFoundHandler);
app.use(errorHandler);

// --- Startup ---
async function start() {
  await initializeDatabase();
  server.listen(config.port, () => {
    console.log(`Marketplace API running on port ${config.port}`);
  });
}

if (config.nodeEnv !== 'test') {
  start().catch((err) => {
    console.error('Failed to start:', err);
    process.exit(1);
  });
}

export { app, server, start };
