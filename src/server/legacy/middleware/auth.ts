// @ts-nocheck
import crypto from 'node:crypto';
import { Request, Response, NextFunction } from '../shims/express';
import jwt from '../shims/jsonwebtoken';
import { db } from '../db';
import { User } from '@/legacy-app/types';
import { verifyFirebaseIdToken } from '../services/firebaseVerify';

export const JWT_SECRET =
  process.env['JWT_SECRET'] || crypto.randomBytes(32).toString('hex');

export interface AuthenticatedRequest extends Request {
  user?: User;
  authMethod?: 'apiKey' | 'bearer';
}

// Helper to resolve user from token (verified internal JWT, verified Firebase ID token, or registered API key)
export async function resolveUserFromAuth(tokenOrKey: string): Promise<User | undefined> {
  if (!tokenOrKey || typeof tokenOrKey !== 'string') return undefined;

  // 1. Direct API Key check (must strictly exist in DB; never guess/fallback to admin)
  if (tokenOrKey.startsWith('mb_live_') || tokenOrKey.startsWith('mb_')) {
    const user = db.findUserByApiKey(tokenOrKey);
    if (user) return user;
    return undefined;
  }

  // 2. Try verifying as internal MastiBase JWT
  try {
    const decoded = jwt.verify(tokenOrKey, JWT_SECRET) as { id?: string; email?: string; firebaseUid?: string };
    if (decoded?.id) {
      const user = db.findUserByIdentifier(decoded.id);
      if (user) return user;
    }
    if (decoded?.email) {
      const user = db.findUserByEmail(decoded.email);
      if (user) return user;
    }
    if (decoded?.firebaseUid) {
      const user = db.findUserByFirebaseUid(decoded.firebaseUid);
      if (user) return user;
    }
  } catch {
    // Not signed by our internal JWT_SECRET; continue to Firebase ID token verification
  }

  // 3. Cryptographically verify Firebase ID Token via RS256 + Google JWKs
  try {
    const payload = await verifyFirebaseIdToken(tokenOrKey);
    const firebaseUid = (payload.user_id || payload.sub) as string | undefined;
    if (firebaseUid) {
      const email = payload.email as string | undefined;
      const name = (payload.name || payload.display_name || (email ? email.split('@')[0] : `User ${firebaseUid.slice(0, 5)}`)) as string;
      const avatarUrl = (payload.picture || payload.avatar_url) as string | undefined;
      const phoneNumber = payload.phone_number as string | undefined;

      return db.createUserWithFirebase({
        firebaseUid,
        email,
        name,
        avatarUrl,
        phoneNumber
      });
    }
  } catch {
    // Invalid or forged Firebase token
  }

  return undefined;
}

export const authenticate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    // 1. Check x-api-key header or query param (strict lookup only)
    const apiKey =
      (req.headers['x-api-key'] as string) ||
      (req.query.apiKey as string) ||
      (req.query.api_key as string);

    if (apiKey && typeof apiKey === 'string') {
      const user = db.findUserByApiKey(apiKey.trim());
      if (user) {
        req.user = user;
        req.authMethod = 'apiKey';
        return next();
      }
    }

    // 2. Check Authorization Bearer token (supports verified Firebase ID tokens, MastiBase JWTs, or exact DB API keys)
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Please sign in or provide a valid API Key.'
      });
    }

    const token = authHeader.split(' ')[1];
    const user = await resolveUserFromAuth(token);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired authentication token / API Key.'
      });
    }

    req.user = user;
    req.authMethod = (token.startsWith('mb_live_') || token.startsWith('mb_')) ? 'apiKey' : 'bearer';
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Authentication failed.'
    });
  }
};

export const optionalAuth = async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
  try {
    const apiKey =
      (req.headers['x-api-key'] as string) ||
      (req.query.apiKey as string) ||
      (req.query.api_key as string);

    if (apiKey && typeof apiKey === 'string') {
      const user = db.findUserByApiKey(apiKey.trim());
      if (user) {
        req.user = user;
        req.authMethod = 'apiKey';
        return next();
      }
    }

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const user = await resolveUserFromAuth(token);
      if (user) {
        req.user = user;
        req.authMethod = (token.startsWith('mb_live_') || token.startsWith('mb_')) ? 'apiKey' : 'bearer';
      }
    }
  } catch {
    // Ignore optional auth failures cleanly
  }
  return next();
};

export const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Admin privileges required.'
    });
  }
  return next();
};
