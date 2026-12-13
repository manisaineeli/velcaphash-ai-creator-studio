import { randomUUID } from 'node:crypto';
import { hashPassword } from './password.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Single local account used when AUTH_REQUIRED=0 (local development and the
// test suite). It exists in the users table so vault/usage foreign keys hold,
// and it is never reachable through the login form in that mode.
export const LOCAL_USER_EMAIL = 'local@velcaphash.local';
export const LOCAL_USER_ID = 'local-user';

export function ensureLocalUser(db) {
  const existing = db.findUserByEmail(LOCAL_USER_EMAIL);
  if (existing) return existing;
  return db.createUser({
    id: LOCAL_USER_ID,
    email: LOCAL_USER_EMAIL,
    name: 'Local Studio',
    passwordHash: hashPassword(`local-dev-${randomUUID()}`),
    role: 'admin',
    createdAt: new Date().toISOString(),
  });
}

export function ensureAdmin(db, config) {
  if (!config.auth.required) {
    ensureLocalUser(db);
    return { created: false, reason: 'auth_disabled' };
  }
  if (db.countUsers() > 0) {
    return { created: false, reason: 'already_initialized' };
  }
  if (!config.auth.adminEmail || !config.auth.adminPassword) {
    return { created: false, reason: 'missing_credentials' };
  }
  if (!EMAIL.test(config.auth.adminEmail)) {
    return { created: false, reason: 'invalid_admin_email' };
  }
  if (config.auth.adminPassword.length < 10) {
    return { created: false, reason: 'admin_password_too_short' };
  }
  const user = db.createUser({
    id: randomUUID(),
    email: config.auth.adminEmail,
    name: config.auth.adminName || 'Studio Admin',
    passwordHash: hashPassword(config.auth.adminPassword),
    role: 'admin',
    createdAt: new Date().toISOString(),
  });
  return { created: true, user };
}
