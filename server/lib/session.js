import { AppError } from './errors.js';
import { hashToken, randomToken } from './password.js';
import { LOCAL_USER_EMAIL, LOCAL_USER_ID } from './bootstrap.js';

export const SESSION_COOKIE = 'vc_session';

export function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[key] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

export function sessionTokenFromRequest(req) {
  return parseCookies(req.headers.cookie)[SESSION_COOKIE] || '';
}

export function createSession(db, userId, req, config) {
  const token = randomToken();
  const expiresAt = new Date(
    Date.now() + config.auth.sessionDays * 24 * 60 * 60 * 1000,
  ).toISOString();
  db.createSession({
    tokenHash: hashToken(token),
    userId,
    expiresAt,
    userAgent: String(req.get('user-agent') || '').slice(0, 300),
    ip: String(req.ip || '').slice(0, 80),
  });
  return { token, expiresAt };
}

export function setSessionCookie(res, token, config) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.auth.cookieSecure,
    sameSite: config.auth.cookieSameSite,
    path: '/',
    maxAge: config.auth.sessionDays * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res, config) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: config.auth.cookieSecure,
    sameSite: config.auth.cookieSameSite,
    path: '/',
  });
}

export function currentSession(db, req, config) {
  if (!config.auth.required) return null;
  const token = sessionTokenFromRequest(req);
  if (!token) return null;
  const session = db.getSession(hashToken(token));
  if (!session) return null;
  if (Date.parse(session.expiresAt) <= Date.now() || session.user.disabled) {
    db.deleteSession(session.tokenHash);
    return null;
  }
  return { ...session, token, tokenHash: session.tokenHash };
}

export function requireAuth({ db, config }) {
  return (req, res, next) => {
    if (!config.auth.required) {
      // Dev/test mode: every request acts as the single local account created
      // by ensureLocalUser() at startup, so vault and quota code always has a
      // real user row to attach to.
      req.user =
        db.findUserByEmail(LOCAL_USER_EMAIL) || {
          id: LOCAL_USER_ID,
          email: LOCAL_USER_EMAIL,
          name: 'Local Studio',
          role: 'admin',
          disabled: false,
          createdAt: new Date().toISOString(),
        };
      next();
      return;
    }
    const session = currentSession(db, req, config);
    if (!session) {
      next(new AppError(401, 'auth_required', 'Please sign in to use the studio.'));
      return;
    }
    req.user = session.user;
    req.session = session;
    next();
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    next(new AppError(401, 'auth_required', 'Please sign in to use the studio.'));
    return;
  }
  if (req.user.role !== 'admin') {
    next(new AppError(403, 'admin_required', 'This action requires an administrator account.'));
    return;
  }
  next();
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}
