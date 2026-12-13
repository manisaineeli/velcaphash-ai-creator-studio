import path from 'node:path';

const DEFAULT_TEXT_MODELS = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  gemini: 'gemini-2.5-flash',
};

function integer(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function csv(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeOrigin(value) {
  try {
    return new URL(value).origin;
  } catch {
    return value;
  }
}

function baseUrl(value, fallback) {
  return String(value || fallback).replace(/\/+$/, '');
}

export function loadConfig(env = process.env) {
  const openaiBaseUrl = baseUrl(env.OPENAI_BASE_URL, 'https://api.openai.com/v1');
  const explicitText = String(env.TEXT_PROVIDER || 'auto').toLowerCase();
  const explicitImage = String(env.IMAGE_PROVIDER || 'auto').toLowerCase();
  const nodeEnv = env.NODE_ENV || 'development';
  const dataDir = env.DATA_DIR || 'data';
  const databaseFile =
    env.DATABASE_FILE || path.resolve(process.cwd(), dataDir, 'velcaphash.sqlite');

  return {
    port: integer(env.PORT, 8787, { min: 1, max: 65535 }),
    nodeEnv,
    trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
    allowedOrigins: csv(env.ALLOWED_ORIGINS).map(normalizeOrigin),
    auth: {
      required: env.AUTH_REQUIRED !== '0',
      databaseFile,
      dataDir,
      sessionDays: integer(env.SESSION_DAYS, 30, { min: 1, max: 365 }),
      cookieSecure:
        env.COOKIE_SECURE === '1' || (env.COOKIE_SECURE !== '0' && nodeEnv === 'production'),
      cookieSameSite: ['lax', 'strict', 'none'].includes(String(env.COOKIE_SAMESITE || '').toLowerCase())
        ? String(env.COOKIE_SAMESITE).toLowerCase()
        : 'lax',
      adminEmail: String(env.ADMIN_EMAIL || '').trim().toLowerCase(),
      adminPassword: String(env.ADMIN_PASSWORD || ''),
      adminName: String(env.ADMIN_NAME || 'Studio Admin').trim().slice(0, 80),
      inviteDays: integer(env.INVITE_DAYS, 7, { min: 1, max: 30 }),
      userTextDailyLimit: integer(env.USER_TEXT_DAILY_LIMIT, 100, { min: 1, max: 10000 }),
      userImageDailyLimit: integer(env.USER_IMAGE_DAILY_LIMIT, 20, { min: 1, max: 5000 }),
      globalTextDailyLimit: integer(env.GLOBAL_TEXT_DAILY_LIMIT, 2000, { min: 1, max: 100000 }),
      globalImageDailyLimit: integer(env.GLOBAL_IMAGE_DAILY_LIMIT, 200, { min: 1, max: 10000 }),
    },
    ai: {
      textProvider: explicitText,
      imageProvider: explicitImage,
      timeoutMs: integer(env.AI_TIMEOUT_MS, 90000, { min: 5000, max: 300000 }),
      imageTimeoutMs: integer(env.AI_IMAGE_TIMEOUT_MS, 180000, { min: 10000, max: 600000 }),
      maxRetries: integer(env.AI_MAX_RETRIES, 2, { min: 0, max: 4 }),
      openai: {
        apiKey: env.OPENAI_API_KEY || '',
        baseUrl: openaiBaseUrl,
        textModel: env.TEXT_MODEL || env.OPENAI_TEXT_MODEL || DEFAULT_TEXT_MODELS.openai,
        imageModel: env.IMAGE_MODEL || env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
      },
      anthropic: {
        apiKey: env.ANTHROPIC_API_KEY || '',
        baseUrl: baseUrl(env.ANTHROPIC_BASE_URL, 'https://api.anthropic.com'),
        model: env.ANTHROPIC_MODEL || DEFAULT_TEXT_MODELS.anthropic,
        version: env.ANTHROPIC_VERSION || '2023-06-01',
      },
      gemini: {
        apiKey: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '',
        baseUrl: baseUrl(
          env.GEMINI_BASE_URL,
          'https://generativelanguage.googleapis.com/v1beta',
        ),
        textModel: env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODELS.gemini,
        imageModel: env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image',
      },
      stability: {
        apiKey: env.STABILITY_API_KEY || '',
        endpoint: baseUrl(
          env.STABILITY_ENDPOINT,
          'https://api.stability.ai/v2beta/stable-image/generate/core',
        ),
        defaultAspectRatio: env.STABILITY_ASPECT_RATIO_DEFAULT || '16:9',
      },
    },
    social: {
      youtubeApiKey: env.YOUTUBE_API_KEY || '',
      redditClientId: env.REDDIT_CLIENT_ID || '',
      redditClientSecret: env.REDDIT_CLIENT_SECRET || '',
      redditPublicFallback: env.REDDIT_PUBLIC_FALLBACK !== '0',
      redditUserAgent:
        env.REDDIT_USER_AGENT ||
        'VelCapHashStudio/1.0 (creator research; contact: owner@example.com)',
    },
    limits: {
      generalRateMax: integer(env.GENERAL_RATE_MAX, 300, { min: 10, max: 10000 }),
      authRateWindowMinutes: integer(env.AUTH_RATE_WINDOW_MINUTES, 15, { min: 1, max: 1440 }),
      authRateMax: integer(env.AUTH_RATE_MAX, 20, { min: 1, max: 200 }),
      aiRateWindowMinutes: integer(env.AI_RATE_WINDOW_MINUTES, 10, { min: 1, max: 1440 }),
      aiRateMax: integer(env.AI_RATE_MAX, 40, { min: 1, max: 1000 }),
      imageRateWindowMinutes: integer(env.IMAGE_RATE_WINDOW_MINUTES, 60, { min: 1, max: 1440 }),
      imageRateMax: integer(env.IMAGE_RATE_MAX, 12, { min: 1, max: 1000 }),
      maxImageUploadMb: integer(env.MAX_IMAGE_UPLOAD_MB, 10, { min: 1, max: 25 }),
      maxFrames: integer(env.MAX_FRAMES, 6, { min: 0, max: 12 }),
      maxFrameMb: integer(env.MAX_FRAME_MB, 3, { min: 1, max: 8 }),
      jsonLimit: env.JSON_LIMIT || '12mb',
    },
  };
}
