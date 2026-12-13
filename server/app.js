import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError, ProviderError, mapProviderError } from './lib/errors.js';
import { createRateLimiters } from './lib/rateLimit.js';
import { createProviders } from './ai/index.js';
import { createAiRouter } from './routes/ai.js';
import { createTrendsRouter } from './routes/trends.js';
import { createMetaRouter } from './routes/meta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, '../client/dist');

function isSameOrigin(req, origin) {
  try {
    const originHost = new URL(origin).host.toLowerCase().replace(/:(?:80|443)$/, '');
    const requestHost = String(req.get('host') || '').toLowerCase().replace(/:(?:80|443)$/, '');
    return Boolean(originHost && originHost === requestHost);
  } catch {
    return false;
  }
}

function createCorsMiddleware(config) {
  const allowed = new Set(config.allowedOrigins);
  return cors((req, callback) => {
    const origin = req.headers.origin;
    const options = {
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 86400,
      origin: false,
    };

    // No Origin header (curl, health checks, same-origin GET) needs no CORS
    // headers, but must not be rejected.
    if (!origin) {
      callback(null, options);
      return;
    }

    // Same-origin browser POSTs still send Origin. Accepting only the
    // configured list would break the single-origin production deployment.
    if (
      allowed.has(origin) ||
      isSameOrigin(req, origin) ||
      (config.nodeEnv !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    ) {
      callback(null, { ...options, origin: true });
      return;
    }

    callback(
      new AppError(
        403,
        'origin_not_allowed',
        'This origin is not allowed to call the API. Add it to ALLOWED_ORIGINS on the server.',
      ),
    );
  });
}

export function createApp({ config, providers = createProviders(config) }) {
  if (!config) throw new Error('createApp requires a config object.');
  const app = express();
  const limiters = createRateLimiters(config);

  if (config.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", ...config.allowedOrigins],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(createCorsMiddleware(config));
  app.use(express.json({ limit: config.limits.jsonLimit }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (req, res) => {
    const status = providers.status();
    res.json({
      ok: true,
      service: 'VelCapHash AI Creator Growth Studio',
      version: '2.0.0',
      uptimeSeconds: Math.round(process.uptime()),
      ai: {
        textConfigured: status.text.configured,
        imageConfigured: status.image.configured,
      },
    });
  });

  app.use('/api', limiters.general);
  app.use('/api', createMetaRouter({ config, providers }));
  app.use('/api', createAiRouter({ config, providers, limiters }));
  app.use('/api/trends', createTrendsRouter({ config, limiters }));

  app.use('/api', (req, res, next) => {
    next(new AppError(404, 'not_found', 'API endpoint not found.'));
  });

  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.all('*', (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api/')) {
      next(new AppError(404, 'not_found', 'Not found.'));
      return;
    }
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });

  // Central error handler: no stack traces, provider keys or upstream response
  // bodies are ever sent to the browser.
  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    let appError;
    if (error instanceof AppError) {
      appError = error;
    } else if (error instanceof ProviderError) {
      appError = mapProviderError(error);
    } else if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        appError = new AppError(
          413,
          'file_too_large',
          `The uploaded file exceeds the ${config.limits.maxImageUploadMb}MB limit.`,
        );
      } else {
        appError = new AppError(400, 'upload_error', 'The upload could not be processed.');
      }
    } else if (error?.type === 'entity.too.large') {
      appError = new AppError(413, 'payload_too_large', 'The request payload is too large. Reduce the transcript or frame count.');
    } else if (error?.type === 'entity.parse.failed') {
      appError = new AppError(400, 'invalid_json', 'The request body was not valid JSON.');
    } else {
      console.error('[velcaphash] Unhandled error:', error?.stack || error);
      appError = new AppError(500, 'internal_error', 'An unexpected server error occurred.');
    }

    if (appError.status >= 500) {
      console.error(
        `[velcaphash] ${appError.code}:`,
        error?.message || error,
        error?.stack ? '' : '',
      );
    }

    res.status(appError.status).json({
      error: appError.message,
      code: appError.code,
      retryable: appError.retryable,
      ...(appError.retryAfter ? { retryAfter: appError.retryAfter } : {}),
    });
  });

  return app;
}

export { dist };
