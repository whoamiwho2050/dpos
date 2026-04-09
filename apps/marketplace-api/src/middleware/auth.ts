import { Request, Response, NextFunction } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { config } from '../config';

export interface ConsumerPayload {
  id: number;
  email: string;
  consumer: true;
}

export interface VendorPayload {
  id: number;
  email: string;
  vendor: true;
  venue_id: number;
  role: string;
}

export interface AdminPayload {
  id: number;
  email: string;
  super_admin: true;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      consumer?: ConsumerPayload;
      vendorUser?: VendorPayload;
      adminUser?: AdminPayload;
    }
  }
}

export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers['authorization'];
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: 'Access token required' });
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;
    if (decoded.consumer) {
      req.consumer = { id: decoded.id, email: decoded.email, consumer: true };
    } else if (decoded.vendor) {
      req.vendorUser = {
        id: decoded.id,
        email: decoded.email,
        vendor: true,
        venue_id: decoded.venue_id,
        role: decoded.role,
      };
    } else if (decoded.super_admin) {
      req.adminUser = {
        id: decoded.id,
        email: decoded.email,
        super_admin: true,
        role: decoded.role,
      };
    }
    next();
  } catch {
    res.status(403).json({ error: 'Invalid or expired token' });
  }
}

export function requireConsumer(req: Request, res: Response, next: NextFunction): void {
  if (!req.consumer) {
    res.status(403).json({ error: 'Consumer authentication required' });
    return;
  }
  next();
}

export function requireVendor(req: Request, res: Response, next: NextFunction): void {
  if (!req.vendorUser) {
    res.status(403).json({ error: 'Vendor authentication required' });
    return;
  }
  next();
}

export function requireVendorRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.vendorUser) {
      res.status(403).json({ error: 'Vendor authentication required' });
      return;
    }
    if (!roles.includes(req.vendorUser.role)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.adminUser) {
    res.status(403).json({ error: 'Admin authentication required' });
    return;
  }
  next();
}

export function requireSyncKey(req: Request, res: Response, next: NextFunction): void {
  const key = req.headers['x-sync-api-key'];
  if (key !== config.syncApiKey) {
    res.status(401).json({ error: 'Invalid sync API key' });
    return;
  }
  next();
}

export function signConsumerToken(consumer: { id: number; email: string }): string {
  const options: SignOptions = { expiresIn: config.jwtConsumerExpiry as SignOptions['expiresIn'] };
  return jwt.sign(
    { id: consumer.id, email: consumer.email, consumer: true },
    config.jwtSecret,
    options
  );
}

export function signVendorToken(vendor: { id: number; email: string; venue_id: number; role: string }): string {
  const options: SignOptions = { expiresIn: config.jwtVendorExpiry as SignOptions['expiresIn'] };
  return jwt.sign(
    { id: vendor.id, email: vendor.email, vendor: true, venue_id: vendor.venue_id, role: vendor.role },
    config.jwtSecret,
    options
  );
}
