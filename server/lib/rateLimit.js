import rateLimit from 'express-rate-limit';

function handler(req, res, next, options) {
  const reset = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + 60000;
  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  res.set('Retry-After', String(retryAfter));
  res.status(options.statusCode).json({
    error: 'Too many requests from this address. Please wait before trying again.',
    code: 'rate_limited',
    retryable: true,
    retryAfter,
  });
}

function limiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res, next, options) => {
      if (message) options.message = message;
      handler(req, res, next, options);
    },
  });
}

export function createRateLimiters(config) {
  return {
    general: limiter({
      windowMs: 15 * 60 * 1000,
      limit: config.limits.generalRateMax,
    }),
    auth: limiter({
      windowMs: config.limits.authRateWindowMinutes * 60 * 1000,
      limit: config.limits.authRateMax,
    }),
    ai: limiter({
      windowMs: config.limits.aiRateWindowMinutes * 60 * 1000,
      limit: config.limits.aiRateMax,
    }),
    image: limiter({
      windowMs: config.limits.imageRateWindowMinutes * 60 * 1000,
      limit: config.limits.imageRateMax,
    }),
  };
}
