import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export type FirebaseTokenVerifier = (idToken: string) => Promise<VerifiedFirebaseUser | null>;

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

function readFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId.trim();
    }
  } catch {
    // Ignore missing/invalid config file
  }
  return '';
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      if (Object.keys(cachedCerts).length > 0) return cachedCerts;
      throw new Error(`Unable to fetch Firebase public keys (${res.status})`);
    }
    const body = (await res.json()) as Record<string, string>;
    const cc = res.headers.get('cache-control') || '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 300_000;
    cachedCerts = body;
    certsExpiresAt = now + maxAgeMs;
    return cachedCerts;
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const trimmed = idToken.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;

  const projectId = readFirebaseProjectId();
  if (!projectId) return null;

  try {
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
    const payload = decodeBase64UrlJson<{
      aud?: string;
      iss?: string;
      sub?: string;
      user_id?: string;
      email?: string;
      email_verified?: boolean;
      exp?: number;
      iat?: number;
      auth_time?: number;
    }>(parts[1]);

    if (header.alg !== 'RS256' || !header.kid) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;

    const uid = String(payload.sub || payload.user_id || '').trim();
    if (!uid || uid.length > 128 || !/^[A-Za-z0-9_-]+$/.test(uid)) return null;

    const certs = await fetchGooglePublicCerts();
    let pem = certs[header.kid];
    if (!pem) {
      // Force refresh once in case Google rotated keys
      certsExpiresAt = 0;
      const freshCerts = await fetchGooglePublicCerts();
      pem = freshCerts[header.kid];
    }
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();

    const sigBuf = Buffer.from(parts[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (!verifier.verify(pem, sigBuf)) return null;

    return {
      uid,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

let cachedPepper: string | null = null;
function getTokenPepper(): string {
  if (cachedPepper) return cachedPepper;
  const envPepper = (process.env.MT5_TOKEN_PEPPER || '').trim();
  if (envPepper.length >= 16) {
    cachedPepper = envPepper;
    return cachedPepper;
  }
  const projectSeed = readFirebaseProjectId() || 'tradix-mt5-local-zero-cost';
  cachedPepper = crypto
    .createHash('sha256')
    .update(`tradix_pepper_v1:${projectSeed}:${process.env.VERCEL_URL || 'node'}`)
    .digest('hex');
  return cachedPepper;
}

export function hashSecretToken(rawToken: string): string {
  return crypto.createHmac('sha256', getTokenPepper()).update(rawToken).digest('hex');
}

export function constantTimeHashEquals(hashA: string, hashB: string): boolean {
  if (!hashA || !hashB || hashA.length !== hashB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hashA, 'hex'), Buffer.from(hashB, 'hex'));
  } catch {
    return false;
  }
}

export function generatePairingCode(): string {
  // 8 unambiguous uppercase alphanumeric chars (~40 bits entropy) with hyphen for readability: XXXX-XXXX
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    if (i === 4) out += '-';
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function normalizePairingCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateDeviceToken(): { rawToken: string; tokenPrefix: string; tokenHash: string } {
  const secret = crypto.randomBytes(32).toString('base64url');
  const rawToken = `tdx_${secret}`;
  return {
    rawToken,
    tokenPrefix: rawToken.slice(0, 12),
    tokenHash: hashSecretToken(rawToken),
  };
}

export function extractBearerToken(req: express.Request): string | null {
  const authHeader = String(req.headers.authorization || '').trim();
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader);
  return match ? match[1] : null;
}

export function extractDeviceToken(req: express.Request): string | null {
  const headerToken = req.headers['x-device-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const bearer = extractBearerToken(req);
  if (bearer && bearer.startsWith('tdx_')) {
    return bearer;
  }
  return null;
}

export function maskMt5Login(loginRaw: unknown): string {
  const digits = String(loginRaw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9]/g, '');
  if (!digits) return '••••';
  if (digits.length <= 4) return `••••${digits}`;
  return `••••${digits.slice(-4)}`;
}

export function sanitizeId(raw: unknown, maxLen = 64): string | null {
  const val = String(raw ?? '').trim();
  if (!val || val.length > maxLen || !/^[A-Za-z0-9_.:-]+$/.test(val)) {
    return null;
  }
  return val;
}

export function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const key = `${options.keyPrefix}:${getClientIp(req)}`;
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (existing.count >= options.max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait before retrying.',
        retryAfterSec: retrySec,
      });
      return;
    }
    existing.count += 1;
    next();
  };
}
