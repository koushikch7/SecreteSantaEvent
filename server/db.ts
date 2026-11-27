import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type GiftStatus = 'not_started' | 'chosen' | 'ordered' | 'shipped' | 'delivered';

export interface EventSettingsRow {
  id: number;
  event_title: string;
  gift_budget: string;
  allowed_domain: string;
  registration_cutoff_at: number;
  match_reveal_at: number;
  santa_reveal_at: number;
  is_matched: number;
  admin_password_hash: string | null;
  event_signing_secret: string;
  updated_at: number;
}

export interface ParticipantRow {
  id: string;
  normalized_email: string;
  email: string;
  full_name: string;
  phone: string;
  normalized_phone: string;
  address: string;
  wishes: string;
  preferences: string;
  interests: string;
  pin_hash: string;
  gift_status: GiftStatus;
  created_at: number;
  updated_at: number;
}

export interface OrganiserRow {
  id: string;
  normalized_email: string;
  email: string;
  full_name: string;
  password_hash: string;
  created_at: number;
}

export interface AssignmentRow {
  id: string;
  santa_id: string;
  recipient_id: string;
  thread_id: string;
  created_at: number;
}

export interface ChatMessageRow {
  id: string;
  thread_id: string;
  sender_role: 'santa' | 'recipient';
  body: string;
  created_at: number;
}

export interface SessionRow {
  token_hash: string;
  role: 'participant' | 'organiser' | 'admin';
  actor_id: string;
  expires_at: number;
  created_at: number;
}

export function initDatabase(): Database.Database {
  const configuredPath = process.env.DB_PATH?.trim();
  const dbPath = configuredPath
    ? path.resolve(process.cwd(), configuredPath)
    : path.resolve(process.cwd(), 'data', 'hearth-and-pine.db');

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS event_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      event_title TEXT NOT NULL,
      gift_budget TEXT NOT NULL,
      allowed_domain TEXT NOT NULL DEFAULT 'accenture.com',
      registration_cutoff_at INTEGER NOT NULL,
      match_reveal_at INTEGER NOT NULL,
      santa_reveal_at INTEGER NOT NULL,
      is_matched INTEGER NOT NULL DEFAULT 0,
      admin_password_hash TEXT,
      event_signing_secret TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      normalized_email TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      normalized_phone TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL,
      wishes TEXT NOT NULL,
      preferences TEXT NOT NULL,
      interests TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      gift_status TEXT NOT NULL DEFAULT 'not_started',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS organisers (
      id TEXT PRIMARY KEY,
      normalized_email TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      santa_id TEXT NOT NULL UNIQUE,
      recipient_id TEXT NOT NULL UNIQUE,
      thread_id TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      CHECK (santa_id != recipient_id),
      FOREIGN KEY (santa_id) REFERENCES participants(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES participants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('santa', 'recipient')),
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (thread_id) REFERENCES assignments(thread_id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_created
      ON chat_messages(thread_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('participant', 'organiser', 'admin')),
      actor_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_actor ON sessions(role, actor_id);
  `);

  const existing = db
    .prepare('SELECT * FROM event_settings WHERE id = 1')
    .get() as EventSettingsRow | undefined;

  if (!existing) {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const defaultSecret =
      process.env.EVENT_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

    db.prepare(
      `INSERT INTO event_settings (
        id, event_title, gift_budget, allowed_domain,
        registration_cutoff_at, match_reveal_at, santa_reveal_at,
        is_matched, admin_password_hash, event_signing_secret, updated_at
      ) VALUES (1, ?, ?, 'accenture.com', ?, ?, ?, 0, NULL, ?, ?)`,
    ).run(
      'Hearth & Pine Holiday Exchange',
      '₹1,000 – ₹1,500',
      now + 7 * dayMs,
      now + 10 * dayMs,
      now + 24 * dayMs,
      defaultSecret,
      now,
    );
  }

  return db;
}

export function getEventSettings(db: Database.Database): EventSettingsRow {
  const row = db
    .prepare('SELECT * FROM event_settings WHERE id = 1')
    .get() as EventSettingsRow;
  return row;
}

export function getEffectiveSigningSecret(settings: EventSettingsRow): string {
  const envSecret = process.env.EVENT_SIGNING_SECRET?.trim();
  return envSecret && envSecret.length >= 8 ? envSecret : settings.event_signing_secret;
}

/**
 * Generates a uniform single-cycle derangement (Fisher-Yates Sattolo shuffle)
 * guaranteeing santa_id !== recipient_id for all N >= 2 participants.
 */
export function runAutoAssignDerangement(db: Database.Database): number {
  const participants = db
    .prepare('SELECT id FROM participants ORDER BY created_at ASC')
    .all() as Array<{ id: string }>;

  if (participants.length < 2) {
    throw new Error('At least 2 registered participants are required to run auto-assignment.');
  }

  const ids = participants.map((p) => p.id);
  // Sattolo's algorithm produces a uniformly random single cycle of length N (zero fixed points)
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i);
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }

  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM chat_messages').run();
    db.prepare('DELETE FROM assignments').run();

    const insertStmt = db.prepare(
      `INSERT INTO assignments (id, santa_id, recipient_id, thread_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );

    for (let i = 0; i < ids.length; i += 1) {
      const santaId = ids[i];
      const recipientId = ids[(i + 1) % ids.length];
      if (santaId === recipientId) {
        throw new Error('Derangement invariant violation.');
      }
      insertStmt.run(
        `asg_${crypto.randomBytes(10).toString('hex')}`,
        santaId,
        recipientId,
        `thr_${crypto.randomBytes(16).toString('hex')}`,
        now,
      );
    }

    db.prepare('UPDATE event_settings SET is_matched = 1, updated_at = ? WHERE id = 1').run(now);
  });

  tx();
  return ids.length;
}

/**
 * Atomically swaps the assigned Recipients of two Santas while preserving
 * strict 1-to-1 bijection and rejecting any self-assignment.
 */
export function swapSantaRecipients(
  db: Database.Database,
  santaIdA: string,
  santaIdB: string,
): void {
  if (santaIdA === santaIdB) {
    throw new Error('Select two different Santas to swap.');
  }

  const tx = db.transaction(() => {
    const rowA = db
      .prepare('SELECT * FROM assignments WHERE santa_id = ?')
      .get(santaIdA) as AssignmentRow | undefined;
    const rowB = db
      .prepare('SELECT * FROM assignments WHERE santa_id = ?')
      .get(santaIdB) as AssignmentRow | undefined;

    if (!rowA || !rowB) {
      throw new Error('Both selected participants must have active assignments.');
    }

    const newRecipientA = rowB.recipient_id;
    const newRecipientB = rowA.recipient_id;

    if (santaIdA === newRecipientA || santaIdB === newRecipientB) {
      throw new Error(
        'This swap would assign someone to themselves. Choose a different pair to swap.',
      );
    }

    const now = Date.now();
    // Delete & reinsert cleanly to satisfy UNIQUE(recipient_id) without collision
    db.prepare('DELETE FROM assignments WHERE id IN (?, ?)').run(rowA.id, rowB.id);

    const insertStmt = db.prepare(
      `INSERT INTO assignments (id, santa_id, recipient_id, thread_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    insertStmt.run(
      `asg_${crypto.randomBytes(10).toString('hex')}`,
      santaIdA,
      newRecipientA,
      `thr_${crypto.randomBytes(16).toString('hex')}`,
      now,
    );
    insertStmt.run(
      `asg_${crypto.randomBytes(10).toString('hex')}`,
      santaIdB,
      newRecipientB,
      `thr_${crypto.randomBytes(16).toString('hex')}`,
      now,
    );
  });

  tx();
}
