import { Router } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { AppError } from '../lib/errors.js';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../lib/password.js';
import {
  clearSessionCookie,
  createSession,
  publicUser,
  requireAuth,
  sessionTokenFromRequest,
  setSessionCookie,
} from '../lib/session.js';
import { hashToken } from '../lib/password.js';
import { readString } from '../lib/validate.js';
import { ensureLocalUser } from '../lib/bootstrap.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function readEmail(value) {
  const email = readString(value, 'email', { required: true, max: 254 }).toLowerCase();
  if (!EMAIL.test(email)) {
    throw new AppError(400, 'validation_error', 'Enter a valid email address.');
  }
  return email;
}

function readPassword(value, { min = 1 } = {}) {
  if (typeof value !== 'string' || !value) {
    throw new AppError(400, 'validation_error', 'Password is required.');
  }
  if (value.length > 200) {
    throw new AppError(400, 'validation_error', 'Password must be 200 characters or fewer.');
  }
  if (value.length < min) {
    throw new AppError(400, 'validation_error', `Password must be at least ${min} characters.`);
  }
  return value;
}

function inviteCode() {
  let output = '';
  const bytes = randomBytes(12);
  for (let index = 0; index < 12; index += 1) {
    output += INVITE_ALPHABET[bytes[index] % INVITE_ALPHABET.length];
  }
  return output;
}

function authPayload(db, config, user) {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  return {
    user: publicUser(user),
    usage: {
      text: db.countUsage(user.id, 'text', cutoff),
      image: db.countUsage(user.id, 'image', cutoff),
      limits: {
        text: config.auth.userTextDailyLimit,
        image: config.auth.userImageDailyLimit,
      },
    },
  };
}

export function createAuthRouter({ config, db, limiters }) {
  const router = Router();

  router.get('/config', (req, res) => {
    res.json({
      required: config.auth.required,
      registration: true,
      passwordMinLength: 10,
    });
  });

  router.post(
    '/login',
    limiters.auth,
    wrap(async (req, res) => {
      if (!config.auth.required) {
        res.json(authPayload(db, config, ensureLocalUser(db)));
        return;
      }
      const email = readEmail(req.body?.email);
      const password = readPassword(req.body?.password);
      const user = db.findUserByEmail(email);
      const valid = verifyPassword(password, user?.passwordHash || DUMMY_PASSWORD_HASH);
      if (!user || !valid) {
        throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect.');
      }
      if (user.disabled) {
        throw new AppError(403, 'account_disabled', 'This account has been disabled by an administrator.');
      }
      db.deleteExpiredSessions();
      const session = createSession(db, user.id, req, config);
      setSessionCookie(res, session.token, config);
      res.json(authPayload(db, config, user));
    }),
  );

  router.post(
    '/register',
    limiters.auth,
    wrap(async (req, res) => {
      if (!config.auth.required) {
        res.json(authPayload(db, config, ensureLocalUser(db)));
        return;
      }
      const code = readString(req.body?.inviteCode, 'invite code', {
        required: true,
        max: 40,
      }).toUpperCase();
      const name = readString(req.body?.name, 'name', { required: true, max: 80 });
      const email = readEmail(req.body?.email);
      const password = readPassword(req.body?.password, { min: 10 });
      const created = db.createUserWithInvite({
        code,
        user: {
          id: randomUUID(),
          email,
          name,
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
        },
      });
      if (created.error === 'invalid_invite') {
        throw new AppError(
          400,
          'invalid_invite',
          'That invite code is invalid, used up, or expired. Ask an administrator for a new one.',
        );
      }
      if (created.error === 'email_exists') {
        throw new AppError(409, 'email_exists', 'An account with that email already exists.');
      }
      db.deleteExpiredSessions();
      const session = createSession(db, created.user.id, req, config);
      setSessionCookie(res, session.token, config);
      res.status(201).json(authPayload(db, config, created.user));
    }),
  );

  router.post(
    '/logout',
    wrap(async (req, res) => {
      const token = sessionTokenFromRequest(req);
      if (token) db.deleteSession(hashToken(token));
      clearSessionCookie(res, config);
      res.json({ ok: true });
    }),
  );

  router.get(
    '/me',
    requireAuth({ db, config }),
    wrap(async (req, res) => {
      res.json(authPayload(db, config, req.user));
    }),
  );

  router.post(
    '/password',
    requireAuth({ db, config }),
    wrap(async (req, res) => {
      const current = readPassword(req.body?.currentPassword);
      const next = readPassword(req.body?.newPassword, { min: 10 });
      const user = db.findUserById(req.user.id);
      if (!user || !verifyPassword(current, user.passwordHash)) {
        throw new AppError(401, 'invalid_credentials', 'Your current password is incorrect.');
      }
      db.updateUser(user.id, { passwordHash: hashPassword(next) });
      db.deleteUserSessions(user.id);
      const session = createSession(db, user.id, req, config);
      setSessionCookie(res, session.token, config);
      res.json({ ok: true });
    }),
  );

  return router;
}

export { inviteCode };
