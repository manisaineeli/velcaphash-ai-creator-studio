import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MAX_VAULT_ITEMS, normalizeVaultItem, vaultItemSignature } from '../shared/vault.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    disabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY,
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS invites_creator_idx ON invites(created_by);

  CREATE TABLE IF NOT EXISTS vault_items (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
  );
  CREATE INDEX IF NOT EXISTS vault_user_idx ON vault_items(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS usage_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS usage_user_idx ON usage_events(user_id, kind, created_at);
  CREATE INDEX IF NOT EXISTS usage_kind_idx ON usage_events(kind, created_at);
`;

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    role: row.role,
    disabled: Boolean(row.disabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvite(row) {
  if (!row) return null;
  return {
    code: row.code,
    createdBy: row.created_by,
    role: row.role,
    maxUses: Number(row.max_uses),
    uses: Number(row.uses),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function mapVault(row) {
  if (!row) return null;
  let payload = {};
  try {
    payload = JSON.parse(row.payload_json || '{}');
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    summary: row.summary,
    body: row.body,
    payload,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createDatabase(config) {
  const file = config.auth.databaseFile;
  if (file !== ':memory:') {
    mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA);
  return new StudioStore(db);
}

export class StudioStore {
  constructor(db) {
    this.db = db;
  }

  close() {
    this.db.close();
  }

  countUsers() {
    return Number(this.db.prepare('SELECT COUNT(*) AS count FROM users').get().count);
  }

  countAdmins() {
    return Number(
      this.db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND disabled = 0").get()
        .count,
    );
  }

  findUserByEmail(email) {
    return mapUser(
      this.db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(String(email)),
    );
  }

  findUserById(id) {
    return mapUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(String(id)));
  }

  createUser({ id, email, name, passwordHash, role = 'member', createdAt = new Date().toISOString() }) {
    this.db
      .prepare(
        `INSERT INTO users (id, email, name, password_hash, role, disabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(id, email, name, passwordHash, role, createdAt, createdAt);
    return this.findUserById(id);
  }

  updateUser(id, { role, disabled, passwordHash } = {}) {
    const now = new Date().toISOString();
    if (role !== undefined) {
      this.db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(role, now, id);
    }
    if (disabled !== undefined) {
      this.db
        .prepare('UPDATE users SET disabled = ?, updated_at = ? WHERE id = ?')
        .run(disabled ? 1 : 0, now, id);
    }
    if (passwordHash !== undefined) {
      this.db
        .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(passwordHash, now, id);
    }
    return this.findUserById(id);
  }

  listUsersWithUsage(since) {
    return this.db
      .prepare(
        `SELECT u.*,
          (SELECT COUNT(*) FROM usage_events e
            WHERE e.user_id = u.id AND e.kind = 'text' AND e.created_at >= ?) AS text_used,
          (SELECT COUNT(*) FROM usage_events e
            WHERE e.user_id = u.id AND e.kind = 'image' AND e.created_at >= ?) AS image_used
         FROM users u
         ORDER BY u.created_at ASC`,
      )
      .all(since, since)
      .map((row) => ({
        ...mapUser(row),
        usage: { text: Number(row.text_used) || 0, image: Number(row.image_used) || 0 },
      }));
  }

  createSession({ tokenHash, userId, expiresAt, userAgent = '', ip = '' }) {
    this.db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at, created_at, user_agent, ip)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(tokenHash, userId, expiresAt, new Date().toISOString(), userAgent, ip);
  }

  getSession(tokenHash) {
    const row = this.db
      .prepare(
        `SELECT s.token_hash, s.expires_at, u.*
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash);
    if (!row) return null;
    return {
      tokenHash: row.token_hash,
      expiresAt: row.expires_at,
      user: mapUser(row),
    };
  }

  deleteSession(tokenHash) {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  deleteUserSessions(userId) {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }

  deleteExpiredSessions(now = new Date().toISOString()) {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  }

  createInvite({ code, createdBy, role = 'member', maxUses = 1, expiresAt = null }) {
    this.db
      .prepare(
        `INSERT INTO invites (code, created_by, role, max_uses, uses, expires_at, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(code, createdBy, role, maxUses, expiresAt, new Date().toISOString());
    return this.findInvite(code);
  }

  findInvite(code) {
    return mapInvite(
      this.db.prepare('SELECT * FROM invites WHERE code = ?').get(String(code).toUpperCase()),
    );
  }

  listInvites() {
    return this.db
      .prepare('SELECT * FROM invites ORDER BY created_at DESC')
      .all()
      .map(mapInvite);
  }

  deleteInvite(code) {
    return Number(
      this.db.prepare('DELETE FROM invites WHERE code = ?').run(String(code).toUpperCase()).changes,
    );
  }

  createUserWithInvite({ code, user, now = new Date().toISOString() }) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const invite = mapInvite(
        this.db.prepare('SELECT * FROM invites WHERE code = ?').get(String(code).toUpperCase()),
      );
      if (
        !invite ||
        invite.uses >= invite.maxUses ||
        (invite.expiresAt && Date.parse(invite.expiresAt) <= Date.now())
      ) {
        this.db.exec('ROLLBACK');
        return { error: 'invalid_invite' };
      }
      const existing = this.db
        .prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE')
        .get(user.email);
      if (existing) {
        this.db.exec('ROLLBACK');
        return { error: 'email_exists' };
      }
      this.db
        .prepare(
          `INSERT INTO users (id, email, name, password_hash, role, disabled, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(user.id, user.email, user.name, user.passwordHash, invite.role, user.createdAt, user.createdAt);
      this.db
        .prepare('UPDATE invites SET uses = uses + 1 WHERE code = ?')
        .run(invite.code);
      this.db.exec('COMMIT');
      return { user: this.findUserById(user.id), invite: this.findInvite(invite.code) };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listVault(userId) {
    return this.db
      .prepare('SELECT * FROM vault_items WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId)
      .map(mapVault);
  }

  upsertVaultItem(userId, rawItem) {
    const item = normalizeVaultItem(rawItem);
    if (!item) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO vault_items
          (id, user_id, type, title, summary, body, payload_json, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id, user_id) DO UPDATE SET
           type = excluded.type,
           title = excluded.title,
           summary = excluded.summary,
           body = excluded.body,
           payload_json = excluded.payload_json,
           source = excluded.source,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.id,
        userId,
        item.type,
        item.title,
        item.summary,
        item.body,
        JSON.stringify(item.payload || {}),
        item.source,
        item.createdAt,
        now,
      );
    return this.listVault(userId).find((entry) => entry.id === item.id) || null;
  }

  importVault(userId, rawItems) {
    const existing = this.listVault(userId);
    const existingIds = new Set(existing.map((item) => item.id));
    const existingSignatures = new Set(existing.map(vaultItemSignature));
    const fresh = [];
    for (const raw of rawItems) {
      const item = normalizeVaultItem(raw);
      if (!item) continue;
      const signature = vaultItemSignature(item);
      if (existingIds.has(item.id) || existingSignatures.has(signature)) continue;
      existingIds.add(item.id);
      existingSignatures.add(signature);
      fresh.push(item);
      if (existing.length + fresh.length >= MAX_VAULT_ITEMS) break;
    }
    if (!fresh.length) return { items: existing, added: 0 };

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const now = new Date().toISOString();
      const insert = this.db.prepare(
        `INSERT INTO vault_items
          (id, user_id, type, title, summary, body, payload_json, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const item of fresh) {
        insert.run(
          item.id,
          userId,
          item.type,
          item.title,
          item.summary,
          item.body,
          JSON.stringify(item.payload || {}),
          item.source,
          item.createdAt,
          now,
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return { items: this.listVault(userId), added: fresh.length };
  }

  deleteVaultItem(userId, id) {
    return Number(
      this.db.prepare('DELETE FROM vault_items WHERE user_id = ? AND id = ?').run(userId, id).changes,
    );
  }

  deleteAllVault(userId) {
    return Number(this.db.prepare('DELETE FROM vault_items WHERE user_id = ?').run(userId).changes);
  }

  countVault(userId) {
    return Number(
      this.db.prepare('SELECT COUNT(*) AS count FROM vault_items WHERE user_id = ?').get(userId).count,
    );
  }

  recordUsage(userId, kind, createdAt = new Date().toISOString()) {
    this.db
      .prepare('INSERT INTO usage_events (user_id, kind, created_at) VALUES (?, ?, ?)')
      .run(userId, kind, createdAt);
  }

  countUsage(userId, kind, since) {
    return Number(
      this.db
        .prepare(
          'SELECT COUNT(*) AS count FROM usage_events WHERE user_id = ? AND kind = ? AND created_at >= ?',
        )
        .get(userId, kind, since).count,
    );
  }

  countGlobalUsage(kind, since) {
    return Number(
      this.db
        .prepare('SELECT COUNT(*) AS count FROM usage_events WHERE kind = ? AND created_at >= ?')
        .get(kind, since).count,
    );
  }

  pruneUsage(before) {
    this.db.prepare('DELETE FROM usage_events WHERE created_at < ?').run(before);
  }
}
