import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { hashPassword } from '../lib/password.js';
import { publicUser, requireAdmin, requireAuth } from '../lib/session.js';
import { readBoolean, readInteger, readString } from '../lib/validate.js';
import { inviteCode } from './auth.js';

function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function uniqueInviteCode(db) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = inviteCode();
    if (!db.findInvite(code)) return code;
  }
  throw new AppError(500, 'invite_generation_failed', 'Could not create a unique invite code. Try again.');
}

export function createAdminRouter({ config, db }) {
  const router = Router();
  router.use(requireAuth({ db, config }), requireAdmin);

  router.get(
    '/users',
    wrap(async (req, res) => {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const users = db.listUsersWithUsage(cutoff).map((user) => ({
        ...publicUser(user),
        disabled: user.disabled,
        usage: user.usage,
        limits: {
          text: config.auth.userTextDailyLimit,
          image: config.auth.userImageDailyLimit,
        },
      }));
      res.json({ users, selfId: req.user.id });
    }),
  );

  router.patch(
    '/users/:id',
    wrap(async (req, res) => {
      const target = db.findUserById(req.params.id);
      if (!target) throw new AppError(404, 'not_found', 'User not found.');

      const role = req.body?.role === undefined ? undefined : String(req.body.role);
      if (role !== undefined && !['admin', 'member'].includes(role)) {
        throw new AppError(400, 'validation_error', 'Role must be admin or member.');
      }
      const disabled =
        req.body?.disabled === undefined ? undefined : readBoolean(req.body.disabled);

      if (target.id === req.user.id && (disabled === true || role === 'member')) {
        throw new AppError(400, 'self_lockout', 'You cannot disable or demote your own admin account.');
      }
      if (
        target.role === 'admin' &&
        !target.disabled &&
        (disabled === true || role === 'member') &&
        db.countAdmins() <= 1
      ) {
        throw new AppError(400, 'last_admin', 'At least one active administrator is required.');
      }

      const updated = db.updateUser(target.id, { role, disabled });
      if (disabled === true) db.deleteUserSessions(target.id);
      res.json({ user: { ...publicUser(updated), disabled: updated.disabled } });
    }),
  );

  router.post(
    '/users/:id/password',
    wrap(async (req, res) => {
      const target = db.findUserById(req.params.id);
      if (!target) throw new AppError(404, 'not_found', 'User not found.');
      const password = readString(req.body?.newPassword, 'new password', {
        required: true,
        min: 10,
        max: 200,
      });
      db.updateUser(target.id, { passwordHash: hashPassword(password) });
      db.deleteUserSessions(target.id);
      res.json({ ok: true });
    }),
  );

  router.get(
    '/invites',
    wrap(async (req, res) => {
      res.json({ invites: db.listInvites() });
    }),
  );

  router.post(
    '/invites',
    wrap(async (req, res) => {
      const role = readString(req.body?.role, 'role', { fallback: 'member', max: 20 });
      if (!['admin', 'member'].includes(role)) {
        throw new AppError(400, 'validation_error', 'Role must be admin or member.');
      }
      const maxUses = readInteger(req.body?.maxUses, 'max uses', {
        min: 1,
        max: 100,
        fallback: 1,
      });
      const expiresDays = readInteger(req.body?.expiresDays, 'expiry', {
        min: 1,
        max: 30,
        fallback: config.auth.inviteDays,
      });
      const code = uniqueInviteCode(db);
      const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000).toISOString();
      const invite = db.createInvite({
        code,
        createdBy: req.user.id,
        role,
        maxUses,
        expiresAt,
      });
      res.status(201).json({ invite });
    }),
  );

  router.delete(
    '/invites/:code',
    wrap(async (req, res) => {
      const deleted = db.deleteInvite(req.params.code);
      if (!deleted) throw new AppError(404, 'not_found', 'Invite not found.');
      res.json({ ok: true });
    }),
  );

  return router;
}
