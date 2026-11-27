import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  cleanText,
  createBearerToken,
  generateInviteCode,
  hashSecret,
  hashToken,
  isValidAccentureEmail,
  isValidPhone,
  normalizeEmail,
  normalizeInviteCode,
  normalizePhone,
  runDummyVerify,
  safeEqualStrings,
  sanitizeCsvCell,
  signStep1Proof,
  verifyInviteCode,
  verifySecret,
  verifyStep1Proof,
} from './server/crypto.ts';
import {
  getEffectiveSigningSecret,
  getEventSettings,
  initDatabase,
  runAutoAssignDerangement,
  swapSantaRecipients,
} from './server/db.ts';
import type {
  AssignmentRow,
  ChatMessageRow,
  EventSettingsRow,
  GiftStatus,
  OrganiserRow,
  ParticipantRow,
  SessionRow,
} from './server/db.ts';
import {
  checkLockout,
  clearAuthFailures,
  consumeOneTimeNonce,
  createRateLimiter,
  getClientIp,
  recordAuthFailure,
  securityHeadersMiddleware,
  validateStrongPin,
} from './server/security.ts';

const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const VALID_GIFT_STATUSES: GiftStatus[] = [
  'not_started',
  'chosen',
  'ordered',
  'shipped',
  'delivered',
];

const db = initDatabase();

interface AuthenticatedRequest extends Request {
  session?: SessionRow;
}

function getBaseOrigin(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)
    ?.split(',')[0]
    ?.trim();
  const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.headers.host ||
    `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function extractBearer(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function lookupSession(token: string): SessionRow | null {
  const tokenHash = hashToken(token);
  const session = db
    .prepare('SELECT * FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as SessionRow | undefined;
  if (!session) return null;
  if (session.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return session;
}

function createSession(role: SessionRow['role'], actorId: string): string {
  const token = createBearerToken();
  const now = Date.now();
  db.prepare(
    `INSERT INTO sessions (token_hash, role, actor_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(hashToken(token), role, actorId, now + SESSION_TTL_MS, now);
  return token;
}

function requireRole(role: SessionRow['role']) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const session = lookupSession(token);
    if (!session || session.role !== role) {
      res.status(403).json({ error: 'You do not have permission for this resource.' });
      return;
    }
    req.session = session;
    next();
  };
}

function isAdminEnvConfigured(): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  return Boolean(envPass && envPass.length > 0);
}

function adminNeedsSetup(settings: EventSettingsRow): boolean {
  return !isAdminEnvConfigured() && !settings.admin_password_hash;
}

function verifyAdminPassword(provided: string, settings: EventSettingsRow): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return safeEqualStrings(provided, envPass);
  }
  if (!settings.admin_password_hash) return false;
  return verifySecret(provided, settings.admin_password_hash);
}

function getFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0];
  return first || 'Recipient';
}

function projectEventState(settings: EventSettingsRow) {
  const now = Date.now();
  const registrationOpen = now < settings.registration_cutoff_at;
  const matchRevealed = settings.is_matched === 1 && now >= settings.match_reveal_at;
  const santaRevealed = settings.is_matched === 1 && now >= settings.santa_reveal_at;
  const countRow = db
    .prepare('SELECT COUNT(*) as count FROM participants')
    .get() as { count: number };

  return {
    eventTitle: settings.event_title,
    giftBudget: settings.gift_budget,
    allowedDomain: settings.allowed_domain,
    registrationCutoffAt: settings.registration_cutoff_at,
    matchRevealAt: settings.match_reveal_at,
    santaRevealAt: settings.santa_reveal_at,
    isMatched: settings.is_matched === 1,
    registrationOpen,
    matchRevealed,
    santaRevealed,
    participantCount: countRow.count,
    serverNow: now,
    adminNeedsSetup: adminNeedsSetup(settings),
  };
}

function buildParticipantWorkspace(participantId: string) {
  const settings = getEventSettings(db);
  const event = projectEventState(settings);
  const me = db
    .prepare('SELECT * FROM participants WHERE id = ?')
    .get(participantId) as ParticipantRow | undefined;
  if (!me) return null;

  let recipient: {
    fullName: string;
    firstName: string;
    email: string;
    phone: string;
    address: string;
    wishes: string;
    preferences: string;
    interests: string;
  } | null = null;

  let santaReveal: {
    fullName: string;
  } | null = null;

  let hasAssignment = false;

  if (settings.is_matched === 1) {
    const asSanta = db
      .prepare('SELECT * FROM assignments WHERE santa_id = ?')
      .get(participantId) as AssignmentRow | undefined;

    if (asSanta) {
      hasAssignment = true;
      if (event.matchRevealed) {
        const recRow = db
          .prepare('SELECT * FROM participants WHERE id = ?')
          .get(asSanta.recipient_id) as ParticipantRow | undefined;
        if (recRow) {
          recipient = {
            fullName: recRow.full_name,
            firstName: getFirstName(recRow.full_name),
            email: recRow.email,
            phone: recRow.phone,
            address: recRow.address,
            wishes: recRow.wishes,
            preferences: recRow.preferences,
            interests: recRow.interests,
          };
        }
      }
    }

    // Strict server-side clock gate: Santa identity is NEVER queried prior to santa_reveal_at
    if (event.santaRevealed) {
      const asRecipient = db
        .prepare('SELECT santa_id FROM assignments WHERE recipient_id = ?')
        .get(participantId) as { santa_id: string } | undefined;
      if (asRecipient) {
        const santaRow = db
          .prepare('SELECT full_name FROM participants WHERE id = ?')
          .get(asRecipient.santa_id) as { full_name: string } | undefined;
        if (santaRow) {
          santaReveal = { fullName: santaRow.full_name };
        }
      }
    }
  }

  return {
    event,
    hasAssignment,
    chatUnlocked: event.matchRevealed && hasAssignment,
    profile: {
      email: me.email,
      fullName: me.full_name,
      phone: me.phone,
      address: me.address,
      wishes: me.wishes,
      preferences: me.preferences,
      interests: me.interests,
      giftStatus: me.gift_status,
      createdAt: me.created_at,
      updatedAt: me.updated_at,
    },
    recipient,
    santaReveal,
  };
}

// Active WebSocket connections indexed by participantId
const participantSockets = new Map<string, Set<WebSocket>>();

function registerSocket(participantId: string, ws: WebSocket): void {
  let set = participantSockets.get(participantId);
  if (!set) {
    set = new Set();
    participantSockets.set(participantId, set);
  }
  set.add(ws);
}

function unregisterSocket(participantId: string, ws: WebSocket): void {
  const set = participantSockets.get(participantId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    participantSockets.delete(participantId);
  }
}

function sendToParticipant(participantId: string, payload: unknown): void {
  const set = participantSockets.get(participantId);
  if (!set) return;
  const serialized = JSON.stringify(payload);
  for (const sock of set) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

function projectMaskedMessage(
  msg: ChatMessageRow,
  viewerChannel: 'my-santa' | 'my-recipient',
  recipientFirstName: string,
) {
  // Strictly strip all user IDs, emails, and internal thread IDs
  const isMine =
    (viewerChannel === 'my-recipient' && msg.sender_role === 'santa') ||
    (viewerChannel === 'my-santa' && msg.sender_role === 'recipient');

  const senderLabel =
    msg.sender_role === 'santa'
      ? viewerChannel === 'my-recipient'
        ? 'You (Secret Santa)'
        : 'Secret Santa'
      : viewerChannel === 'my-santa'
        ? 'You'
        : recipientFirstName;

  return {
    id: msg.id,
    channel: viewerChannel,
    senderRole: msg.sender_role,
    senderLabel,
    isMine,
    body: msg.body,
    createdAt: msg.created_at,
  };
}

function postAnonymousChatMessage(
  participantId: string,
  channel: 'my-santa' | 'my-recipient',
  rawBody: unknown,
) {
  const settings = getEventSettings(db);
  const event = projectEventState(settings);
  if (!event.matchRevealed) {
    throw Object.assign(new Error('Anonymous chat unlocks on the Match Reveal date.'), {
      status: 403,
    });
  }

  const body = cleanText(rawBody, 1000);
  if (!body) {
    throw Object.assign(new Error('Message cannot be empty.'), { status: 400 });
  }

  const assignment =
    channel === 'my-recipient'
      ? (db
          .prepare('SELECT * FROM assignments WHERE santa_id = ?')
          .get(participantId) as AssignmentRow | undefined)
      : (db
          .prepare('SELECT * FROM assignments WHERE recipient_id = ?')
          .get(participantId) as AssignmentRow | undefined);

  if (!assignment) {
    throw Object.assign(new Error('No active Secret Santa pairing found yet.'), { status: 404 });
  }

  const recipientRow = db
    .prepare('SELECT full_name FROM participants WHERE id = ?')
    .get(assignment.recipient_id) as { full_name: string } | undefined;
  const recipientFirstName = getFirstName(recipientRow?.full_name || 'Recipient');

  const senderRole: 'santa' | 'recipient' = channel === 'my-recipient' ? 'santa' : 'recipient';
  const msg: ChatMessageRow = {
    id: `msg_${crypto.randomBytes(10).toString('hex')}`,
    thread_id: assignment.thread_id,
    sender_role: senderRole,
    body,
    created_at: Date.now(),
  };

  db.prepare(
    `INSERT INTO chat_messages (id, thread_id, sender_role, body, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(msg.id, msg.thread_id, msg.sender_role, msg.body, msg.created_at);

  // Broadcast masked frames to Santa (channel: my-recipient) and Recipient (channel: my-santa)
  const forSanta = projectMaskedMessage(msg, 'my-recipient', recipientFirstName);
  const forRecipient = projectMaskedMessage(msg, 'my-santa', recipientFirstName);

  sendToParticipant(assignment.santa_id, { type: 'chat:message', message: forSanta });
  sendToParticipant(assignment.recipient_id, { type: 'chat:message', message: forRecipient });

  return channel === 'my-recipient' ? forSanta : forRecipient;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(securityHeadersMiddleware);
  const standardJsonParser = express.json({ limit: '256kb' });
  const bulkInvitesJsonParser = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/admin/invites/generate') {
      bulkInvitesJsonParser(req, res, next);
      return;
    }
    standardJsonParser(req, res, next);
  });

  const checkEmailLimiter = createRateLimiter({
    keyPrefix: 'check-email',
    maxRequests: 15,
    windowMs: 10 * 60 * 1000,
    message: 'Too many lookup attempts. Please wait a few minutes before trying again.',
  });

  const authAttemptLimiter = createRateLimiter({
    keyPrefix: 'auth-attempt',
    maxRequests: 25,
    windowMs: 15 * 60 * 1000,
    message: 'Too many authentication attempts from this network. Please try again shortly.',
  });

  // =========================================================================
  // Public Event Metadata
  // =========================================================================
  app.get('/api/event/public', (_req, res) => {
    const settings = getEventSettings(db);
    res.json(projectEventState(settings));
  });

  // =========================================================================
  // Unified Single-Flow Auth: Check Email -> Returning PIN OR One-Time Code
  // =========================================================================
  app.post('/api/auth/check-email', checkEmailLimiter, (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!isValidAccentureEmail(email)) {
      res.status(400).json({
        error: 'Please enter a valid @accenture.com email address.',
      });
      return;
    }

    const settings = getEventSettings(db);
    const existing = db
      .prepare('SELECT id FROM participants WHERE normalized_email = ?')
      .get(email) as { id: string } | undefined;

    res.json({
      normalizedEmail: email,
      exists: Boolean(existing),
      registrationOpen: Date.now() < settings.registration_cutoff_at,
    });
  });

  app.post('/api/auth/verify-invite', authAttemptLimiter, (req, res) => {
    const settings = getEventSettings(db);
    const now = Date.now();
    if (now >= settings.registration_cutoff_at) {
      res.status(403).json({
        error: 'Registration is closed. Returning participants can sign in with their email and PIN.',
      });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    const code = normalizeInviteCode(req.body?.inviteCode);

    if (!isValidAccentureEmail(email)) {
      res.status(400).json({
        error: 'Please enter a valid @accenture.com email address.',
      });
      return;
    }

    const lockKey = `${getClientIp(req)}:${email}`;
    const lock = checkLockout('verify-invite', lockKey);
    if (lock.locked) {
      res.setHeader('Retry-After', String(lock.retryAfterSec));
      res.status(429).json({
        error: 'Too many failed code attempts. Please wait 15 minutes and double-check your invitation.',
      });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM participants WHERE normalized_email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({
        error: 'This @accenture.com email is already registered. Enter your Secret PIN to sign in.',
      });
      return;
    }

    const signingSecret = getEffectiveSigningSecret(settings);
    if (!verifyInviteCode(email, code, signingSecret)) {
      recordAuthFailure('verify-invite', lockKey, 6, 15 * 60 * 1000);
      res.status(401).json({
        error: 'That invite code does not match this @accenture.com email. Double-check your invite message.',
      });
      return;
    }

    clearAuthFailures('verify-invite', lockKey);
    const verificationToken = signStep1Proof(email, signingSecret);
    res.json({
      verified: true,
      normalizedEmail: email,
      verificationToken,
    });
  });

  app.post('/api/auth/register', authAttemptLimiter, (req, res) => {
    const settings = getEventSettings(db);
    const now = Date.now();
    if (now >= settings.registration_cutoff_at) {
      res.status(403).json({ error: 'Registration cutoff has passed.' });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    const verificationToken =
      typeof req.body?.verificationToken === 'string' ? req.body.verificationToken : '';
    const signingSecret = getEffectiveSigningSecret(settings);

    const proofCheck = verifyStep1Proof(verificationToken, email, signingSecret);
    if (!isValidAccentureEmail(email) || !proofCheck.valid) {
      res.status(401).json({
        error: 'Your invite verification expired or is invalid. Please re-verify your email and ACC code.',
      });
      return;
    }

    const fullName = cleanText(req.body?.fullName, 120);
    const phone = cleanText(req.body?.phone, 32);
    const normalizedPhone = normalizePhone(phone);
    const address = cleanText(req.body?.address, 500);
    const wishes = cleanText(req.body?.wishes, 1000);
    const preferences = cleanText(req.body?.preferences, 1000);
    const interests = cleanText(req.body?.interests, 1000);
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!isValidPhone(phone)) {
      res.status(400).json({ error: 'Please enter a valid 10–15 digit phone number for gift delivery.' });
      return;
    }
    if (address.length < 5) {
      res.status(400).json({ error: 'Please enter your full delivery address or office drop-off details.' });
      return;
    }
    if (wishes.length < 2 || preferences.length < 2 || interests.length < 2) {
      res.status(400).json({ error: 'Please fill in your wishes, preferences, and interests.' });
      return;
    }
    const pinIssue = validateStrongPin(pin);
    if (pinIssue) {
      res.status(400).json({ error: pinIssue });
      return;
    }

    const dupEmail = db
      .prepare('SELECT id FROM participants WHERE normalized_email = ?')
      .get(email);
    if (dupEmail) {
      res.status(409).json({ error: 'This @accenture.com email is already registered.' });
      return;
    }

    const dupPhone = db
      .prepare('SELECT id FROM participants WHERE normalized_phone = ?')
      .get(normalizedPhone);
    if (dupPhone) {
      res.status(409).json({
        error: 'This phone number is already registered with another account.',
      });
      return;
    }

    // Consume one-time nonce strictly after validation passes to prevent token replay
    if (!consumeOneTimeNonce(proofCheck.nonce, proofCheck.expiresAt)) {
      res.status(409).json({
        error: 'This verification token was already used. Please sign in with your PIN.',
      });
      return;
    }

    const participantId = `usr_${crypto.randomBytes(12).toString('hex')}`;
    const pinHash = hashSecret(pin);

    db.prepare(
      `INSERT INTO participants (
        id, normalized_email, email, full_name, phone, normalized_phone,
        address, wishes, preferences, interests, pin_hash, gift_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?)`,
    ).run(
      participantId,
      email,
      email,
      fullName,
      phone,
      normalizedPhone,
      address,
      wishes,
      preferences,
      interests,
      pinHash,
      now,
      now,
    );

    const token = createSession('participant', participantId);
    res.status(201).json({
      token,
      role: 'participant',
      workspace: buildParticipantWorkspace(participantId),
    });
  });

  app.post('/api/auth/login', authAttemptLimiter, (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (!isValidAccentureEmail(email)) {
      res.status(400).json({ error: 'Please enter your @accenture.com email address.' });
      return;
    }
    if (!pin) {
      res.status(400).json({ error: 'Please enter your secret PIN.' });
      return;
    }

    const lockKey = `${getClientIp(req)}:${email}`;
    const lock = checkLockout('participant-login', lockKey);
    if (lock.locked) {
      res.setHeader('Retry-After', String(lock.retryAfterSec));
      res.status(429).json({
        error: 'Too many incorrect PIN attempts. Account temporarily locked for 15 minutes.',
      });
      return;
    }

    const participant = db
      .prepare('SELECT * FROM participants WHERE normalized_email = ?')
      .get(email) as ParticipantRow | undefined;

    if (!participant) {
      runDummyVerify(pin);
      recordAuthFailure('participant-login', lockKey, 5, 15 * 60 * 1000);
      res.status(401).json({ error: 'Incorrect email or secret PIN.' });
      return;
    }

    if (!verifySecret(pin, participant.pin_hash)) {
      recordAuthFailure('participant-login', lockKey, 5, 15 * 60 * 1000);
      res.status(401).json({ error: 'Incorrect email or secret PIN.' });
      return;
    }

    clearAuthFailures('participant-login', lockKey);
    const token = createSession('participant', participant.id);
    res.json({
      token,
      role: 'participant',
      workspace: buildParticipantWorkspace(participant.id),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearer(req);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // Participant Workspace & Anonymous Chat Routes (Strictly Isolated)
  // =========================================================================
  app.get('/api/workspace', requireRole('participant'), (req: AuthenticatedRequest, res) => {
    const workspace = buildParticipantWorkspace(req.session!.actor_id);
    if (!workspace) {
      res.status(404).json({ error: 'Participant account not found.' });
      return;
    }
    res.json(workspace);
  });

  app.put('/api/profile', requireRole('participant'), (req: AuthenticatedRequest, res) => {
    const participantId = req.session!.actor_id;
    const fullName = cleanText(req.body?.fullName, 120);
    const phone = cleanText(req.body?.phone, 32);
    const normalizedPhone = normalizePhone(phone);
    const address = cleanText(req.body?.address, 500);
    const wishes = cleanText(req.body?.wishes, 1000);
    const preferences = cleanText(req.body?.preferences, 1000);
    const interests = cleanText(req.body?.interests, 1000);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!isValidPhone(phone)) {
      res.status(400).json({ error: 'Please enter a valid 10–15 digit phone number.' });
      return;
    }
    if (address.length < 5) {
      res.status(400).json({ error: 'Delivery address is required.' });
      return;
    }

    const dupPhone = db
      .prepare('SELECT id FROM participants WHERE normalized_phone = ? AND id != ?')
      .get(normalizedPhone, participantId);
    if (dupPhone) {
      res.status(409).json({ error: 'That phone number is already used by another participant.' });
      return;
    }

    const now = Date.now();
    db.prepare(
      `UPDATE participants
       SET full_name = ?, phone = ?, normalized_phone = ?, address = ?,
           wishes = ?, preferences = ?, interests = ?, updated_at = ?
       WHERE id = ?`,
    ).run(fullName, phone, normalizedPhone, address, wishes, preferences, interests, now, participantId);

    res.json({
      saved: true,
      workspace: buildParticipantWorkspace(participantId),
    });
  });

  app.put('/api/gift-status', requireRole('participant'), (req: AuthenticatedRequest, res) => {
    const status = req.body?.giftStatus as GiftStatus;
    if (!VALID_GIFT_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid gift status.' });
      return;
    }
    const now = Date.now();
    db.prepare('UPDATE participants SET gift_status = ?, updated_at = ? WHERE id = ?').run(
      status,
      now,
      req.session!.actor_id,
    );
    res.json({ saved: true, giftStatus: status });
  });

  app.get('/api/chat/:channel', requireRole('participant'), (req: AuthenticatedRequest, res) => {
    const channel = req.params.channel;
    if (channel !== 'my-santa' && channel !== 'my-recipient') {
      res.status(400).json({ error: 'Invalid chat channel.' });
      return;
    }

    const settings = getEventSettings(db);
    const event = projectEventState(settings);
    if (!event.matchRevealed) {
      res.json({ unlocked: false, messages: [] });
      return;
    }

    const participantId = req.session!.actor_id;
    const assignment =
      channel === 'my-recipient'
        ? (db
            .prepare('SELECT * FROM assignments WHERE santa_id = ?')
            .get(participantId) as AssignmentRow | undefined)
        : (db
            .prepare('SELECT * FROM assignments WHERE recipient_id = ?')
            .get(participantId) as AssignmentRow | undefined);

    if (!assignment) {
      res.json({ unlocked: false, messages: [] });
      return;
    }

    const recipientRow = db
      .prepare('SELECT full_name FROM participants WHERE id = ?')
      .get(assignment.recipient_id) as { full_name: string } | undefined;
    const recipientFirstName = getFirstName(recipientRow?.full_name || 'Recipient');

    const rows = db
      .prepare('SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 250')
      .all(assignment.thread_id) as ChatMessageRow[];

    res.json({
      unlocked: true,
      messages: rows.map((m) => projectMaskedMessage(m, channel, recipientFirstName)),
    });
  });

  app.post('/api/chat/:channel', requireRole('participant'), (req: AuthenticatedRequest, res) => {
    const channel = req.params.channel;
    if (channel !== 'my-santa' && channel !== 'my-recipient') {
      res.status(400).json({ error: 'Invalid chat channel.' });
      return;
    }

    try {
      const message = postAnonymousChatMessage(req.session!.actor_id, channel, req.body?.body);
      res.status(201).json({ message });
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // Organiser Portal Routes (Strictly Read-Only, ZERO Pairings Exposed)
  // =========================================================================
  app.post('/api/organiser/login', authAttemptLimiter, (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidAccentureEmail(email) || !password) {
      res.status(400).json({ error: 'Enter your organiser @accenture.com email and password.' });
      return;
    }

    const lockKey = `${getClientIp(req)}:${email}`;
    const lock = checkLockout('organiser-login', lockKey);
    if (lock.locked) {
      res.setHeader('Retry-After', String(lock.retryAfterSec));
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait 15 minutes before retrying.',
      });
      return;
    }

    const organiser = db
      .prepare('SELECT * FROM organisers WHERE normalized_email = ?')
      .get(email) as OrganiserRow | undefined;

    if (!organiser) {
      runDummyVerify(password);
      recordAuthFailure('organiser-login', lockKey, 5, 15 * 60 * 1000);
      res.status(401).json({ error: 'Invalid organiser email or password.' });
      return;
    }

    if (!verifySecret(password, organiser.password_hash)) {
      recordAuthFailure('organiser-login', lockKey, 5, 15 * 60 * 1000);
      res.status(401).json({ error: 'Invalid organiser email or password.' });
      return;
    }

    clearAuthFailures('organiser-login', lockKey);
    const token = createSession('organiser', organiser.id);
    res.json({
      token,
      role: 'organiser',
      organiser: {
        fullName: organiser.full_name,
        email: organiser.email,
      },
    });
  });

  app.get('/api/organiser/overview', requireRole('organiser'), (req: AuthenticatedRequest, res) => {
    const organiser = db
      .prepare('SELECT full_name, email FROM organisers WHERE id = ?')
      .get(req.session!.actor_id) as { full_name: string; email: string } | undefined;
    if (!organiser) {
      res.status(401).json({ error: 'Organiser account no longer exists.' });
      return;
    }

    const settings = getEventSettings(db);
    const event = projectEventState(settings);

    // Strictly project ONLY support fields — NEVER join assignments or expose Santa/Recipient IDs
    const participants = db
      .prepare(
        `SELECT id, full_name, email, phone, address, wishes, preferences, interests, gift_status, created_at, updated_at
         FROM participants
         ORDER BY created_at DESC`,
      )
      .all() as Array<Omit<ParticipantRow, 'pin_hash' | 'normalized_email' | 'normalized_phone'>>;

    const assignedSet = new Set(
      (
        db.prepare('SELECT santa_id FROM assignments').all() as Array<{ santa_id: string }>
      ).map((r) => r.santa_id),
    );

    const statusSummary: Record<GiftStatus, number> = {
      not_started: 0,
      chosen: 0,
      ordered: 0,
      shipped: 0,
      delivered: 0,
    };

    const supportList = participants.map((p) => {
      const gStatus = VALID_GIFT_STATUSES.includes(p.gift_status) ? p.gift_status : 'not_started';
      statusSummary[gStatus] += 1;
      return {
        id: p.id,
        fullName: p.full_name,
        email: p.email,
        phone: p.phone,
        profileComplete: Boolean(p.address && p.wishes && p.preferences && p.interests),
        isAssigned: assignedSet.has(p.id),
        giftStatus: gStatus,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      };
    });

    res.json({
      organiser: {
        fullName: organiser.full_name,
        email: organiser.email,
      },
      event,
      statusSummary,
      participants: supportList,
    });
  });

  // =========================================================================
  // Admin Console Routes (Full Access)
  // =========================================================================
  app.get('/api/admin/status', (_req, res) => {
    const settings = getEventSettings(db);
    res.json({
      needsSetup: adminNeedsSetup(settings),
      envOverride: isAdminEnvConfigured(),
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const settings = getEventSettings(db);
    if (!adminNeedsSetup(settings)) {
      res.status(409).json({
        error: 'Admin password is already configured. Please sign in with the existing Admin password.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Choose an Admin password of at least 8 characters.' });
      return;
    }

    const hash = hashSecret(password);
    const result = db
      .prepare(
        `UPDATE event_settings
         SET admin_password_hash = ?, updated_at = ?
         WHERE id = 1 AND admin_password_hash IS NULL`,
      )
      .run(hash, Date.now());

    if (result.changes === 0) {
      res.status(409).json({ error: 'Admin password was already claimed.' });
      return;
    }

    const token = createSession('admin', 'admin');
    res.status(201).json({ token, role: 'admin' });
  });

  app.post('/api/admin/login', authAttemptLimiter, (req, res) => {
    const settings = getEventSettings(db);
    if (adminNeedsSetup(settings)) {
      res.status(400).json({ error: 'Admin password has not been set up yet.' });
      return;
    }

    const lockKey = getClientIp(req);
    const lock = checkLockout('admin-login', lockKey);
    if (lock.locked) {
      res.setHeader('Retry-After', String(lock.retryAfterSec));
      res.status(429).json({
        error: 'Too many failed Admin password attempts. Please wait 15 minutes.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyAdminPassword(password, settings)) {
      recordAuthFailure('admin-login', lockKey, 5, 15 * 60 * 1000);
      res.status(401).json({ error: 'Invalid Admin password.' });
      return;
    }

    clearAuthFailures('admin-login', lockKey);
    const token = createSession('admin', 'admin');
    res.json({ token, role: 'admin' });
  });

  app.get('/api/admin/overview', requireRole('admin'), (req, res) => {
    const settings = getEventSettings(db);
    const event = projectEventState(settings);
    const origin = getBaseOrigin(req);
    const signingSecret = getEffectiveSigningSecret(settings);
    const sampleEmail = 'jane.doe@accenture.com';
    const sampleCode = generateInviteCode(sampleEmail, signingSecret);

    const participants = db
      .prepare(
        `SELECT id, email, full_name, phone, address, wishes, preferences, interests, gift_status, created_at, updated_at
         FROM participants
         ORDER BY created_at DESC`,
      )
      .all() as Array<Omit<ParticipantRow, 'pin_hash' | 'normalized_email' | 'normalized_phone'>>;

    const assignments = db
      .prepare(
        `SELECT
           a.id,
           a.santa_id,
           s.full_name AS santa_name,
           s.email AS santa_email,
           a.recipient_id,
           r.full_name AS recipient_name,
           r.email AS recipient_email,
           a.created_at
         FROM assignments a
         JOIN participants s ON s.id = a.santa_id
         JOIN participants r ON r.id = a.recipient_id
         ORDER BY s.full_name ASC`,
      )
      .all() as Array<{
      id: string;
      santa_id: string;
      santa_name: string;
      santa_email: string;
      recipient_id: string;
      recipient_name: string;
      recipient_email: string;
      created_at: number;
    }>;

    const organisers = db
      .prepare('SELECT id, full_name, email, created_at FROM organisers ORDER BY created_at DESC')
      .all() as Array<{ id: string; full_name: string; email: string; created_at: number }>;

    res.json({
      event,
      inviteFormat: {
        baseUrl: origin,
        urlTemplate: `${origin}/?code={{UNIQUE_CODE}}`,
        codePattern: 'ACC-XXXX-XXXX-XXXX',
        sampleEmail,
        sampleCode,
        sampleUrl: `${origin}/?code=${sampleCode}`,
        excelFormula: `="${origin}/?code=" & B2`,
      },
      participants: participants.map((p) => ({
        id: p.id,
        email: p.email,
        fullName: p.full_name,
        phone: p.phone,
        address: p.address,
        wishes: p.wishes,
        preferences: p.preferences,
        interests: p.interests,
        giftStatus: p.gift_status,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      })),
      assignments: assignments.map((a) => ({
        id: a.id,
        santaId: a.santa_id,
        santaName: a.santa_name,
        santaEmail: a.santa_email,
        recipientId: a.recipient_id,
        recipientName: a.recipient_name,
        recipientEmail: a.recipient_email,
        createdAt: a.created_at,
      })),
      organisers: organisers.map((o) => ({
        id: o.id,
        fullName: o.full_name,
        email: o.email,
        createdAt: o.created_at,
      })),
    });
  });

  app.put('/api/admin/settings', requireRole('admin'), (req, res) => {
    const eventTitle = cleanText(req.body?.eventTitle, 120);
    const giftBudget = cleanText(req.body?.giftBudget, 80);
    const registrationCutoffAt = Number(req.body?.registrationCutoffAt);
    const matchRevealAt = Number(req.body?.matchRevealAt);
    const santaRevealAt = Number(req.body?.santaRevealAt);

    if (!eventTitle) {
      res.status(400).json({ error: 'Event title is required.' });
      return;
    }
    if (
      !Number.isFinite(registrationCutoffAt) ||
      !Number.isFinite(matchRevealAt) ||
      !Number.isFinite(santaRevealAt)
    ) {
      res.status(400).json({ error: 'All three milestone timestamps must be valid dates.' });
      return;
    }

    db.prepare(
      `UPDATE event_settings
       SET event_title = ?, gift_budget = ?, registration_cutoff_at = ?,
           match_reveal_at = ?, santa_reveal_at = ?, updated_at = ?
       WHERE id = 1`,
    ).run(
      eventTitle,
      giftBudget || '₹1,000 – ₹1,500',
      Math.trunc(registrationCutoffAt),
      Math.trunc(matchRevealAt),
      Math.trunc(santaRevealAt),
      Date.now(),
    );

    res.json({ saved: true, event: projectEventState(getEventSettings(db)) });
  });

  app.post('/api/admin/invites/generate', requireRole('admin'), (req, res) => {
      const rawEmails = Array.isArray(req.body?.emails) ? req.body.emails : [];
      if (rawEmails.length === 0) {
        res.status(400).json({ error: 'Provide at least one @accenture.com email address.' });
        return;
      }
      if (rawEmails.length > 2000) {
        res.status(400).json({ error: 'Maximum 2,000 emails per batch.' });
        return;
      }

    const settings = getEventSettings(db);
    const signingSecret = getEffectiveSigningSecret(settings);
    const origin = getBaseOrigin(req);

    const registeredSet = new Set(
      (
        db.prepare('SELECT normalized_email FROM participants').all() as Array<{
          normalized_email: string;
        }>
      ).map((r) => r.normalized_email),
    );

    const seen = new Set<string>();
    const validRows: Array<{
      email: string;
      code: string;
      personalUrl: string;
      alreadyRegistered: boolean;
    }> = [];
    const rejected: Array<{ raw: string; reason: string }> = [];

    for (const item of rawEmails) {
      const normalized = normalizeEmail(item);
      if (!normalized) continue;
      if (!isValidAccentureEmail(normalized)) {
        rejected.push({ raw: String(item).slice(0, 120), reason: 'Not an @accenture.com email' });
        continue;
      }
      if (seen.has(normalized)) continue;
      seen.add(normalized);

      const code = generateInviteCode(normalized, signingSecret);
      validRows.push({
        email: normalized,
        code,
        personalUrl: `${origin}/?code=${code}`,
        alreadyRegistered: registeredSet.has(normalized),
      });
    }

    const csvLines = [
      'Email,UniqueCode,PersonalInviteURL,RegistrationStatus',
      ...validRows.map((r) =>
        [
          sanitizeCsvCell(r.email),
          sanitizeCsvCell(r.code),
          sanitizeCsvCell(r.personalUrl),
          sanitizeCsvCell(r.alreadyRegistered ? 'Registered' : 'Pending'),
        ].join(','),
      ),
    ];

    res.json({
      rows: validRows,
      rejected,
      csv: csvLines.join('\r\n'),
    });
  });

  app.post('/api/admin/match/auto', requireRole('admin'), (_req, res) => {
    try {
      const count = runAutoAssignDerangement(db);
      res.json({ ok: true, matchedCount: count });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/match/swap', requireRole('admin'), (req, res) => {
    const santaIdA = typeof req.body?.santaIdA === 'string' ? req.body.santaIdA.trim() : '';
    const santaIdB = typeof req.body?.santaIdB === 'string' ? req.body.santaIdB.trim() : '';
    if (!santaIdA || !santaIdB) {
      res.status(400).json({ error: 'Select two Santas to swap their Recipients.' });
      return;
    }
    try {
      swapSantaRecipients(db, santaIdA, santaIdB);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/participants/:id/reset-pin', requireRole('admin'), (req, res) => {
    const id = req.params.id;
    const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';
    const pinIssue = validateStrongPin(newPin);
    if (pinIssue) {
      res.status(400).json({ error: pinIssue });
      return;
    }
    const result = db
      .prepare('UPDATE participants SET pin_hash = ?, updated_at = ? WHERE id = ?')
      .run(hashSecret(newPin), Date.now(), id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Participant not found.' });
      return;
    }
    db.prepare("DELETE FROM sessions WHERE role = 'participant' AND actor_id = ?").run(id);
    res.json({ ok: true });
  });

  app.delete('/api/admin/participants/:id', requireRole('admin'), (req, res) => {
    const id = req.params.id;
    const settings = getEventSettings(db);
    if (settings.is_matched === 1) {
      res.status(400).json({
        error: 'Cannot delete a participant after matching is active. Re-run Auto-Assign after clearing or swapping.',
      });
      return;
    }
    const result = db.prepare('DELETE FROM participants WHERE id = ?').run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Participant not found.' });
      return;
    }
    db.prepare("DELETE FROM sessions WHERE role = 'participant' AND actor_id = ?").run(id);
    res.json({ ok: true });
  });

  app.post('/api/admin/organisers', requireRole('admin'), (req, res) => {
    const fullName = cleanText(req.body?.fullName, 120);
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Enter the organiser full name.' });
      return;
    }
    if (!isValidAccentureEmail(email)) {
      res.status(400).json({ error: 'Organiser email must be an @accenture.com address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Organiser password must be at least 6 characters.' });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM organisers WHERE normalized_email = ?')
      .get(email);
    if (exists) {
      res.status(409).json({ error: 'An organiser with that email already exists.' });
      return;
    }

    const id = `org_${crypto.randomBytes(10).toString('hex')}`;
    db.prepare(
      `INSERT INTO organisers (id, normalized_email, email, full_name, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, email, email, fullName, hashSecret(password), Date.now());

    res.status(201).json({
      id,
      fullName,
      email,
    });
  });

  app.delete('/api/admin/organisers/:id', requireRole('admin'), (req, res) => {
    const id = req.params.id;
    const result = db.prepare('DELETE FROM organisers WHERE id = ?').run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Organiser not found.' });
      return;
    }
    db.prepare("DELETE FROM sessions WHERE role = 'organiser' AND actor_id = ?").run(id);
    res.json({ ok: true });
  });

  app.get('/api/admin/export.csv', requireRole('admin'), (req, res) => {
    const includePairings = req.query.includePairings === 'true';

    const rows = db
      .prepare(
        `SELECT
           p.full_name,
           p.email,
           p.phone,
           p.address,
           p.wishes,
           p.preferences,
           p.interests,
           p.gift_status,
           p.created_at,
           r.full_name AS recipient_name,
           r.email AS recipient_email
         FROM participants p
         LEFT JOIN assignments a ON a.santa_id = p.id
         LEFT JOIN participants r ON r.id = a.recipient_id
         ORDER BY p.created_at ASC`,
      )
      .all() as Array<{
      full_name: string;
      email: string;
      phone: string;
      address: string;
      wishes: string;
      preferences: string;
      interests: string;
      gift_status: string;
      created_at: number;
      recipient_name: string | null;
      recipient_email: string | null;
    }>;

    const headers = includePairings
      ? [
          'FullName',
          'Email',
          'Phone',
          'DeliveryAddress',
          'Wishes',
          'Preferences',
          'Interests',
          'GiftStatus',
          'RegisteredAt',
          'AssignedRecipientName',
          'AssignedRecipientEmail',
        ]
      : [
          'FullName',
          'Email',
          'Phone',
          'DeliveryAddress',
          'Wishes',
          'Preferences',
          'Interests',
          'GiftStatus',
          'RegisteredAt',
        ];

    const lines = [
      headers.join(','),
      ...rows.map((r) => {
        const base = [
          sanitizeCsvCell(r.full_name),
          sanitizeCsvCell(r.email),
          sanitizeCsvCell(r.phone),
          sanitizeCsvCell(r.address),
          sanitizeCsvCell(r.wishes),
          sanitizeCsvCell(r.preferences),
          sanitizeCsvCell(r.interests),
          sanitizeCsvCell(r.gift_status),
          sanitizeCsvCell(new Date(r.created_at).toISOString()),
        ];
        if (includePairings) {
          base.push(
            sanitizeCsvCell(r.recipient_name || ''),
            sanitizeCsvCell(r.recipient_email || ''),
          );
        }
        return base.join(',');
      }),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="secret-santa-participants-${includePairings ? 'with-pairings' : 'roster'}.csv"`,
    );
    res.send(lines.join('\r\n'));
  });

  // Final-testing QA helper: seed sample @accenture.com test participants (PIN: 123456)
  app.post('/api/admin/testing/seed', requireRole('admin'), (_req, res) => {
    const samples = [
      {
        email: 'ananya.sharma@accenture.com',
        fullName: 'Ananya Sharma',
        phone: '9876543210',
        address: 'Flat 402, Maple Residency, Whitefield, Bengaluru 560066 (or BDC7 Desk 4B-18)',
        wishes: 'Ceramic pour-over coffee dripper, hardcover sci-fi novel, or desk plant',
        preferences: 'Warm neutral colors, dark roast coffee, no nuts or dairy snacks',
        interests: 'Specialty coffee, reading Ursula K. Le Guin, weekend hiking, minimalist stationery',
      },
      {
        email: 'rohan.mehta@accenture.com',
        fullName: 'Rohan Mehta',
        phone: '9876543211',
        address: 'Tower B-1104, Prestige Parkview, Bellandur, Bengaluru 560103',
        wishes: 'Mechanical keyboard wrist rest, insulated travel tumbler, or board game',
        preferences: 'Forest green or matte black, size L if apparel, no fragrances',
        interests: 'Strategy board games, cycling, mechanical keyboards, filter coffee',
      },
      {
        email: 'priya.nair@accenture.com',
        fullName: 'Priya Nair',
        phone: '9876543212',
        address: '23 Indiranagar 2nd Stage, 12th Main, Bengaluru 560038',
        wishes: 'Scented soy candle (cedarwood), watercolor travel palette, or cozy throw',
        preferences: 'Earthy tones, loves herbal teas, vegetarian treats only',
        interests: 'Urban sketching, indoor gardening, jazz vinyl, baking sourdough',
      },
      {
        email: 'vikram.reddy@accenture.com',
        fullName: 'Vikram Reddy',
        phone: '9876543213',
        address: 'Villa 14, Palm Meadows, Kondapur, Hyderabad 500084',
        wishes: 'USB-C desk organizer, leather notebook cover, or gourmet dark chocolate',
        preferences: 'Classic navy or tan leather, 70%+ dark chocolate, no mugs please',
        interests: 'Cricket analytics, photography, fountain pens, cooking regional recipes',
      },
      {
        email: 'meera.iyer@accenture.com',
        fullName: 'Meera Iyer',
        phone: '9876543214',
        address: 'Apt 8C, Ocean Breeze, Adyar, Chennai 600020',
        wishes: 'Matcha whisk set, noise-dampening desk mat, or puzzle book',
        preferences: 'Pastel sage or cream, loves Japanese green tea, gluten-free snacks',
        interests: 'Crossword puzzles, Carnatic music, pottery workshops, solo travel',
      },
      {
        email: 'arjun.kapoor@accenture.com',
        fullName: 'Arjun Kapoor',
        phone: '9876543215',
        address: 'Sector 45, DLF Phase 4, House 118, Gurugram 122009',
        wishes: 'Running belt with flask, audiobook gift voucher, or portable pour-over kettle',
        preferences: 'Bright reflective colors for running gear, size M, loves spicy snacks',
        interests: 'Half-marathon training, history podcasts, astrophotography, chai brewing',
      },
    ];

    const now = Date.now();
    const pinHash = hashSecret('248619');
    let inserted = 0;

    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO participants (
        id, normalized_email, email, full_name, phone, normalized_phone,
        address, wishes, preferences, interests, pin_hash, gift_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?)`,
    );

    const tx = db.transaction(() => {
      for (const s of samples) {
        const resInsert = insertStmt.run(
          `usr_${crypto.randomBytes(12).toString('hex')}`,
          s.email,
          s.email,
          s.fullName,
          s.phone,
          normalizePhone(s.phone),
          s.address,
          s.wishes,
          s.preferences,
          s.interests,
          pinHash,
          now,
          now,
        );
        inserted += resInsert.changes;
      }
    });
    tx();

    res.json({
      ok: true,
      inserted,
      samplePin: '248619',
      sampleEmails: samples.map((s) => s.email),
    });
  });

  app.post('/api/admin/testing/clear', requireRole('admin'), (_req, res) => {
    const tx = db.transaction(() => {
      db.prepare('DELETE FROM chat_messages').run();
      db.prepare('DELETE FROM assignments').run();
      db.prepare('DELETE FROM participants').run();
      db.prepare("DELETE FROM sessions WHERE role = 'participant'").run();
      db.prepare('UPDATE event_settings SET is_matched = 0, updated_at = ? WHERE id = 1').run(
        Date.now(),
      );
    });
    tx();
    res.json({ ok: true });
  });

  // =========================================================================
  // Frontend Serving (Vite Middleware in Dev / Static dist in Prod)
  // =========================================================================
  const server = http.createServer(app);

  // =========================================================================
  // Real-Time Anonymous WebSocket Server (/ws/chat) with CSWSH Origin Guard
  // =========================================================================
  const wss = new WebSocketServer({
    server,
    path: '/ws/chat',
    maxPayload: 16 * 1024,
    verifyClient: ({ origin, req }: { origin: string; req: http.IncomingMessage }) => {
      if (!origin) return true; // Non-browser clients / same-host tooling
      try {
        const parsedOrigin = new URL(origin);
        const expectedHost =
          (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
          req.headers.host ||
          '';
        return Boolean(expectedHost) && parsedOrigin.host.toLowerCase() === expectedHost.toLowerCase();
      } catch {
        return false;
      }
    },
  });

  wss.on('connection', (ws) => {
    let authedParticipantId: string | null = null;

    const authTimeout = setTimeout(() => {
      if (!authedParticipantId && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10000);

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          channel?: string;
          body?: string;
        };

        if (parsed.type === 'auth') {
          const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
          const session = token ? lookupSession(token) : null;
          if (!session || session.role !== 'participant') {
            ws.send(JSON.stringify({ type: 'error', error: 'Invalid session' }));
            ws.close(4003, 'Unauthorized');
            return;
          }
          clearTimeout(authTimeout);
          authedParticipantId = session.actor_id;
          registerSocket(authedParticipantId, ws);
          ws.send(JSON.stringify({ type: 'auth:ok' }));
          return;
        }

        if (!authedParticipantId) {
          ws.send(JSON.stringify({ type: 'error', error: 'Authenticate first' }));
          return;
        }

        if (parsed.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
          return;
        }

        if (
          parsed.type === 'chat:send' &&
          (parsed.channel === 'my-santa' || parsed.channel === 'my-recipient')
        ) {
          postAnonymousChatMessage(authedParticipantId, parsed.channel, parsed.body);
        }
      } catch (err) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'error', error: (err as Error).message }));
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (authedParticipantId) {
        unregisterSocket(authedParticipantId, ws);
      }
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Hearth & Pine server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Hearth & Pine server:', err);
  process.exit(1);
});
