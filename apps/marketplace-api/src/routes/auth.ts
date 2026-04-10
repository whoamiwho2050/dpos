import { Router, Request, Response } from 'express';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { dbGet, dbRun } from '../db/helpers';
import { signConsumerToken, signVendorToken, requireConsumer, requireVendor } from '../middleware/auth';
import { RateLimitRequestHandler } from 'express-rate-limit';
import { checkMultiAccountSignals, recordDeviceFingerprint } from '../services/fraudDetectionService';
import { log as auditLog } from '../services/auditService';

export default function authRoutes(pool: Pool, deps: { authLimiter: RateLimitRequestHandler }) {
  const router = Router();
  const { authLimiter } = deps;

  // --- Consumer Register ---
  router.post('/api/auth/consumer/register', authLimiter, async (req: Request, res: Response) => {
    const { email, password, phone } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    try {
      const existing = await dbGet(pool, 'SELECT id FROM consumers WHERE email = $1', [email.trim().toLowerCase()]);
      if (existing) {
        res.status(400).json({ error: 'Email already registered' });
        return;
      }
      const hash = await bcrypt.hash(password, 10);
      const referralCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      const result = await dbRun(
        pool,
        `INSERT INTO consumers (email, password_hash, phone, referral_code)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [email.trim().toLowerCase(), hash, phone || null, referralCode]
      );
      const consumerId = result.lastId!;

      // Create wallet
      await dbRun(
        pool,
        `INSERT INTO wallet_accounts (consumer_id, balance_cents, currency) VALUES ($1, 0, 'AUD')`,
        [consumerId]
      );

      // Create loyalty record
      await dbRun(
        pool,
        `INSERT INTO loyalty_points (consumer_id, points_balance, lifetime_points) VALUES ($1, 0, 0)`,
        [consumerId]
      );

      // Create trust record
      await dbRun(
        pool,
        `INSERT INTO consumer_trust (consumer_id) VALUES ($1)`,
        [consumerId]
      );

      // Create referral code record
      await dbRun(
        pool,
        `INSERT INTO referral_codes (consumer_id, code) VALUES ($1, $2)`,
        [consumerId, referralCode]
      );

      const consumer = await dbGet(pool, 'SELECT id, email, phone FROM consumers WHERE id = $1', [consumerId]);
      const token = signConsumerToken({ id: consumerId, email: consumer!.email });

      // Fraud checks — non-blocking, fire-and-forget
      const deviceFingerprint = req.headers['x-device-fingerprint'] as string | undefined;
      const platform = req.headers['x-device-platform'] as string | undefined;
      const ip = req.ip;

      checkMultiAccountSignals(pool, email, phone, deviceFingerprint).then((result) => {
        if (result.flagged) {
          auditLog(pool, 'system', consumerId, 'multi_account_signal', 'consumer', consumerId,
            { reasons: result.reasons }, ip, deviceFingerprint);
        }
      }).catch(() => {});

      if (deviceFingerprint) {
        recordDeviceFingerprint(pool, consumerId, deviceFingerprint, platform).catch(() => {});
      }

      auditLog(pool, 'consumer', consumerId, 'consumer_registered', 'consumer', consumerId,
        {}, ip, deviceFingerprint).catch(() => {});

      res.status(201).json({ token, user: consumer });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Consumer Login ---
  router.post('/api/auth/consumer/login', authLimiter, async (req: Request, res: Response) => {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    try {
      const consumer = await dbGet(pool, 'SELECT * FROM consumers WHERE email = $1', [email.trim().toLowerCase()]);
      if (!consumer) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }
      const valid = await bcrypt.compare(password, consumer.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }
      const token = signConsumerToken({ id: consumer.id, email: consumer.email });
      res.json({
        token,
        user: { id: consumer.id, email: consumer.email, phone: consumer.phone },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Consumer Me ---
  router.get('/api/me', requireConsumer, async (req: Request, res: Response) => {
    try {
      const consumer = await dbGet(
        pool,
        'SELECT id, email, name, phone, avatar_url, referral_code, created_at FROM consumers WHERE id = $1',
        [req.consumer!.id]
      );
      if (!consumer) {
        res.status(404).json({ error: 'Consumer not found' });
        return;
      }
      res.json(consumer);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Consumer Update Profile ---
  router.put('/api/me', requireConsumer, async (req: Request, res: Response) => {
    const { name, phone, avatar_url } = req.body;
    try {
      await dbRun(
        pool,
        `UPDATE consumers SET name = COALESCE($1, name), phone = COALESCE($2, phone),
         avatar_url = COALESCE($3, avatar_url), updated_at = NOW() WHERE id = $4`,
        [name ?? null, phone ?? null, avatar_url ?? null, req.consumer!.id]
      );
      const consumer = await dbGet(
        pool,
        'SELECT id, email, name, phone, avatar_url, referral_code FROM consumers WHERE id = $1',
        [req.consumer!.id]
      );
      res.json(consumer);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Vendor Register (creates venue + vendor_user + trust) ---
  router.post('/api/auth/vendor/register', authLimiter, async (req: Request, res: Response) => {
    const { email, password, name, venue_name, venue_slug, city, address } = req.body;
    if (!email || !password || !venue_name || !venue_slug) {
      res.status(400).json({ error: 'Email, password, venue_name, and venue_slug are required' });
      return;
    }
    try {
      const existing = await dbGet(pool, 'SELECT id FROM vendor_users WHERE email = $1', [email.trim().toLowerCase()]);
      if (existing) {
        res.status(400).json({ error: 'Email already registered' });
        return;
      }
      const slugExists = await dbGet(pool, 'SELECT id FROM venues WHERE slug = $1', [venue_slug]);
      if (slugExists) {
        res.status(400).json({ error: 'Venue slug already taken' });
        return;
      }

      const hash = await bcrypt.hash(password, 10);

      // Create venue
      const venueResult = await dbRun(
        pool,
        `INSERT INTO venues (slug, name, city, address, is_published)
         VALUES ($1, $2, $3, $4, FALSE) RETURNING id`,
        [venue_slug, venue_name, city || null, address || null]
      );
      const venueId = venueResult.lastId!;

      // Create venue trust record
      await dbRun(pool, `INSERT INTO venue_trust (venue_id) VALUES ($1)`, [venueId]);

      // Create vendor user
      const vendorResult = await dbRun(
        pool,
        `INSERT INTO vendor_users (venue_id, email, password_hash, name, role)
         VALUES ($1, $2, $3, $4, 'owner') RETURNING id`,
        [venueId, email.trim().toLowerCase(), hash, name || null]
      );
      const vendorId = vendorResult.lastId!;

      // Create default subscription
      await dbRun(
        pool,
        `INSERT INTO venue_subscriptions (venue_id, plan, status) VALUES ($1, 'basic', 'active')`,
        [venueId]
      );

      const token = signVendorToken({ id: vendorId, email: email.trim().toLowerCase(), venue_id: venueId, role: 'owner' });
      res.status(201).json({
        token,
        vendor: { id: vendorId, email: email.trim().toLowerCase(), role: 'owner', venue_id: venueId },
        venue: { id: venueId, slug: venue_slug, name: venue_name },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Vendor Login ---
  router.post('/api/auth/vendor/login', authLimiter, async (req: Request, res: Response) => {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    try {
      const vendor = await dbGet(pool, 'SELECT * FROM vendor_users WHERE email = $1', [email.trim().toLowerCase()]);
      if (!vendor) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }
      const valid = await bcrypt.compare(password, vendor.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }
      const token = signVendorToken({
        id: vendor.id,
        email: vendor.email,
        venue_id: vendor.venue_id,
        role: vendor.role,
      });
      res.json({
        token,
        vendor: { id: vendor.id, email: vendor.email, role: vendor.role, venue_id: vendor.venue_id },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Vendor Me ---
  router.get('/api/vendor/me', requireVendor, async (req: Request, res: Response) => {
    try {
      const vendor = await dbGet(
        pool,
        `SELECT vu.id, vu.email, vu.name, vu.role, vu.venue_id,
                v.name as venue_name, v.slug as venue_slug
         FROM vendor_users vu JOIN venues v ON vu.venue_id = v.id
         WHERE vu.id = $1`,
        [req.vendorUser!.id]
      );
      res.json(vendor);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
