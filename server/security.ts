import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const ipBuckets = new Map<string, Bucket>();
const failureBuckets = new Map<string, { failures: number; lockedUntil: number; resetAt: number }>();
const consumedNonces = new Map<string, number>();

// Periodic cleanup of expired rate-limit entries and nonces
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of ipBuckets) {
    if (b.resetAt <= now) ipBuckets.delete(k);
  }
  for (const [k, f] of failureBuckets) {
    if (f.resetAt <= now && f.lockedUntil <= now) failureBuckets.delete(k);
  }
  for (const [nonce, exp] of consumedNonces) {
    if (exp <= now) consumedNonces.delete(nonce);
  }
}, 5 * 60 * 1000).unref();

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

/**
 * Sliding-window IP rate limiter for sensitive auth endpoints.
 */
export function createRateLimiter(options: {
  keyPrefix: string;
  maxRequests: number;
  windowMs: number;
  message: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const existing = ipBuckets.get(key);

    if (!existing || existing.resetAt <= now) {
      ipBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: options.message });
      return;
    }

    existing.count += 1;
    next();
  };
}

/**
 * Account + IP brute-force lockout protection for PIN, invite code, and staff password checks.
 */
export function checkLockout(scope: string, identifier: string): { locked: boolean; retryAfterSec: number } {
  const key = `${scope}:${identifier}`;
  const entry = failureBuckets.get(key);
  const now = Date.now();
  if (!entry) return { locked: false, retryAfterSec: 0 };
  if (entry.lockedUntil > now) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordAuthFailure(
  scope: string,
  identifier: string,
  maxFailures = 5,
  lockDurationMs = 15 * 60 * 1000,
): void {
  const key = `${scope}:${identifier}`;
  const now = Date.now();
  const entry = failureBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    failureBuckets.set(key, {
      failures: 1,
      lockedUntil: 0,
      resetAt: now + lockDurationMs,
    });
    return;
  }
  entry.failures += 1;
  if (entry.failures >= maxFailures) {
    entry.lockedUntil = now + lockDurationMs;
    entry.resetAt = now + lockDurationMs;
  }
}

export function clearAuthFailures(scope: string, identifier: string): void {
  failureBuckets.delete(`${scope}:${identifier}`);
}

/**
 * Marks a one-time Step-1 verification nonce as consumed so it cannot be replayed.
 */
export function consumeOneTimeNonce(nonce: string, expiresAt: number): boolean {
  if (!nonce || consumedNonces.has(nonce)) return false;
  consumedNonces.set(nonce, expiresAt);
  return true;
}

const WEAK_PINS = new Set([
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '123456',
  '654321',
  '123123',
  '112233',
  '012345',
  'password',
  'accenture',
  'santa123',
]);

export function validateStrongPin(pin: string): string | null {
  if (pin.length < 6 || pin.length > 32) {
    return 'Secret PIN must be between 6 and 32 characters.';
  }
  const lower = pin.toLowerCase();
  if (WEAK_PINS.has(lower) || /^(.)\1+$/.test(pin)) {
    return 'Please choose a less predictable PIN (avoid repeated or sequential patterns like 123456).';
  }
  return null;
}

/**
 * Security headers middleware hardened for corporate penetration testing while
 * remaining compatible with embedded preview frames.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');

  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
}
