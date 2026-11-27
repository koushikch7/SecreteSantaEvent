import crypto from 'node:crypto';

export const ALLOWED_DOMAIN = 'accenture.com';

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isValidAccentureEmail(raw: unknown): boolean {
  const email = normalizeEmail(raw);
  if (email.length < 16 || email.length > 160) return false;
  return /^[a-z0-9._%+-]+@accenture\.com$/.test(email);
}

export function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D/g, '');
}

export function isValidPhone(raw: unknown): boolean {
  const digits = normalizePhone(raw);
  return digits.length >= 10 && digits.length <= 15;
}

export function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const stripped = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!stripped.startsWith('ACC') || stripped.length !== 15) {
    return raw.trim().toUpperCase();
  }
  const hex = stripped.slice(3);
  return `ACC-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function generateInviteCode(email: string, signingSecret: string): string {
  const normalized = normalizeEmail(email);
  const digest = crypto
    .createHmac('sha256', signingSecret)
    .update(`hearth-and-pine:v1:${normalized}`)
    .digest('hex')
    .toUpperCase();
  return `ACC-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`;
}

export function verifyInviteCode(email: string, providedCode: string, signingSecret: string): boolean {
  if (!isValidAccentureEmail(email)) return false;
  const normalizedInput = normalizeInviteCode(providedCode);
  const expected = generateInviteCode(email, signingSecret);
  const a = Buffer.from(normalizedInput, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createBearerToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const DUMMY_SCRYPT_HASH =
  '00112233445566778899aabbccddeeff:' +
  crypto.scryptSync('dummy-timing-equalizer-value', '00112233445566778899aabbccddeeff', 64).toString('hex');

export function runDummyVerify(plain: string): void {
  verifySecret(plain || 'dummy', DUMMY_SCRYPT_HASH);
}

export function signStep1Proof(normalizedEmail: string, signingSecret: string): string {
  const expiresAt = Date.now() + 15 * 60 * 1000;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${normalizedEmail}|${expiresAt}|${nonce}`;
  const sig = crypto
    .createHmac('sha256', signingSecret)
    .update(`step1-proof:${payload}`)
    .digest('hex');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

export function verifyStep1Proof(
  proof: string,
  expectedEmail: string,
  signingSecret: string,
): { valid: boolean; nonce: string; expiresAt: number } {
  if (typeof proof !== 'string' || proof.length === 0 || proof.length > 512) {
    return { valid: false, nonce: '', expiresAt: 0 };
  }
  try {
    const decoded = Buffer.from(proof, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 4) return { valid: false, nonce: '', expiresAt: 0 };
    const [email, expStr, nonce, sig] = parts;
    const expiresAt = Number(expStr);
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt || !nonce) {
      return { valid: false, nonce: '', expiresAt: 0 };
    }
    if (email !== normalizeEmail(expectedEmail)) {
      return { valid: false, nonce: '', expiresAt: 0 };
    }
    const expectedSig = crypto
      .createHmac('sha256', signingSecret)
      .update(`step1-proof:${email}|${expStr}|${nonce}`)
      .digest('hex');
    return { valid: safeEqualStrings(sig, expectedSig), nonce, expiresAt };
  } catch {
    return { valid: false, nonce: '', expiresAt: 0 };
  }
}

export function sanitizeCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}
