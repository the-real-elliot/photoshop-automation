import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AuthContext {
  ownerId: string;
  email?: string;
  emailVerified: boolean;
  isGuest: boolean;
  displayName?: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  if (fs.existsSync(firebaseConfigPath)) {
    const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));
    firebaseProjectId = typeof raw.projectId === 'string' ? raw.projectId : '';
  }
} catch {
  firebaseProjectId = '';
}

const firebaseJWKS = firebaseProjectId
  ? createRemoteJWKSet(
      new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
    )
  : null;

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

export function issueGuestToken(existingGuestId?: string): { token: string; ownerId: string; expiresAt: number } {
  const safeId =
    existingGuestId && /^guest_[a-zA-Z0-9_\-]{12,64}$/.test(existingGuestId)
      ? existingGuestId
      : `guest_${crypto.randomBytes(12).toString('hex')}`;
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ sub: safeId, exp: expiresAt, guest: true }), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `gst.${payload}.${sig}`, ownerId: safeId, expiresAt };
}

function verifyGuestToken(token: string): AuthContext | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'gst') return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub?: string;
      exp?: number;
      guest?: boolean;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now() || !parsed.guest) return null;
    const ownerId = sanitizeId(parsed.sub);
    if (!ownerId.startsWith('guest_')) return null;
    return {
      ownerId,
      emailVerified: false,
      isGuest: true,
      displayName: 'Studio Session',
    };
  } catch {
    return null;
  }
}

export async function verifyBearerToken(token: string): Promise<AuthContext | null> {
  if (!token) return null;
  if (token.startsWith('gst.')) {
    return verifyGuestToken(token);
  }
  if (!firebaseJWKS || !firebaseProjectId) return null;
  try {
    const { payload } = await jwtVerify(token, firebaseJWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });
    const uid = typeof payload.sub === 'string' ? sanitizeId(payload.sub) : '';
    if (!uid) return null;
    return {
      ownerId: uid,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: payload.email_verified === true,
      isGuest: false,
      displayName: typeof payload.name === 'string' ? payload.name : undefined,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Sign in or start a studio session.' });
    return;
  }
  const token = header.slice(7).trim();
  verifyBearerToken(token)
    .then((auth) => {
      if (!auth) {
        res.status(401).json({ error: 'Invalid or expired authentication token.' });
        return;
      }
      req.auth = auth;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: 'Failed to verify authentication token.' });
    });
}

export function signMediaPath(ownerId: string, relPath: string, ttlMs = 6 * 60 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const normalized = relPath.replace(/^\/+/, '');
  const payload = `${ownerId}|${normalized}|${exp}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const params = new URLSearchParams({
    owner: ownerId,
    path: normalized,
    exp: String(exp),
    sig,
  });
  return `/api/media?${params.toString()}`;
}

export function verifyMediaSignature(ownerId: string, relPath: string, expStr: string, sig: string): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  if (!ownerId || !relPath || !sig) return false;
  const normalized = relPath.replace(/^\/+/, '');
  const payload = `${ownerId}|${normalized}|${exp}`;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getFirebaseProjectId(): string {
  return firebaseProjectId;
}
