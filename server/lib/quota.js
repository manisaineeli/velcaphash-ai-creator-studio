import { AppError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function limitsFor(config, kind) {
  if (kind === 'image') {
    return {
      user: config.auth.userImageDailyLimit,
      global: config.auth.globalImageDailyLimit,
      label: 'image generation',
    };
  }
  return {
    user: config.auth.userTextDailyLimit,
    global: config.auth.globalTextDailyLimit,
    label: 'AI text',
  };
}

export function requireQuota({ db, config, kind }) {
  return (req, res, next) => {
    if (!config.auth.required || !req.user) {
      next();
      return;
    }
    const limits = limitsFor(config, kind);
    const cutoff = new Date(Date.now() - DAY_MS).toISOString();
    if (db.countUsage(req.user.id, kind, cutoff) >= limits.user) {
      next(
        new AppError(
          429,
          'user_quota_exceeded',
          `Your 24-hour ${limits.label} limit (${limits.user}) has been reached. Try again later or ask an administrator to raise the limit.`,
          { retryable: false },
        ),
      );
      return;
    }
    if (db.countGlobalUsage(kind, cutoff) >= limits.global) {
      next(
        new AppError(
          429,
          'global_quota_exceeded',
          `The studio has reached its shared 24-hour ${limits.label} budget. Please try again later.`,
          { retryable: false },
        ),
      );
      return;
    }
    db.recordUsage(req.user.id, kind);
    next();
  };
}
