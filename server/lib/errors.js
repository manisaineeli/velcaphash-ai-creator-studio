export class AppError extends Error {
  constructor(status, code, message, options = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.retryable = Boolean(options.retryable);
    this.retryAfter = options.retryAfter ?? null;
    this.details = options.details ?? null;
  }
}

export class ProviderError extends Error {
  constructor(options) {
    super(options.message || 'The AI provider request failed.');
    this.name = 'ProviderError';
    this.provider = options.provider || 'unknown';
    this.status = options.status || 502;
    this.code = options.code || 'provider_error';
    this.retryable = Boolean(options.retryable);
    this.retryAfter = options.retryAfter ?? null;
    this.upstream = options.upstream || '';
  }
}

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9_-]{12,}/g,
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /sk-ant-[A-Za-z0-9_-]{12,}/g,
];

export function sanitizeMessage(value, max = 280) {
  let text = String(value || '').replace(/\s+/g, ' ').trim();
  for (const pattern of SECRET_PATTERNS) text = text.replace(pattern, '[redacted]');
  if (text.length > max) text = `${text.slice(0, max - 1)}…`;
  return text;
}

function looksLikeQuota(code, message) {
  const value = `${code} ${message}`.toLowerCase();
  return (
    value.includes('insufficient_quota') ||
    value.includes('billing') ||
    value.includes('quota_exceeded') ||
    value.includes('quota exceeded') ||
    value.includes('credit balance') ||
    value.includes('out of credits') ||
    value.includes('daily limit') ||
    value.includes('monthly limit')
  );
}

function looksLikeRateLimit(code, message) {
  const value = `${code} ${message}`.toLowerCase();
  return (
    value.includes('rate_limit') ||
    value.includes('rate limit') ||
    value.includes('too many requests') ||
    value.includes('resource_exhausted')
  );
}

export function mapProviderError(error) {
  if (error instanceof AppError) return error;

  if (!(error instanceof ProviderError)) {
    return new AppError(500, 'internal_error', 'Something went wrong on the server.');
  }

  const provider = error.provider;
  const code = String(error.code || '').toLowerCase();
  const message = sanitizeMessage(error.message);
  const quota = looksLikeQuota(code, message);
  const rateLimit = looksLikeRateLimit(code, message);

  if (error.status === 401 || error.status === 403 || code === 'invalid_api_key') {
    return new AppError(
      502,
      'invalid_provider_key',
      `The ${provider} API key was rejected or lacks permission. The site owner must check the server environment variables.`,
    );
  }

  if (quota) {
    return new AppError(
      429,
      'quota_exhausted',
      `The ${provider} account has reached its API quota or billing limit. This is not retryable until the owner adds credits or raises the limit.`,
      { retryable: false },
    );
  }

  if (error.status === 429 && rateLimit) {
    return new AppError(
      429,
      'provider_rate_limited',
      `The ${provider} provider is rate limiting requests. Please wait and try again.`,
      { retryable: true, retryAfter: error.retryAfter },
    );
  }

  if (error.status === 429) {
    return new AppError(
      429,
      'quota_exhausted',
      `The ${provider} account has reached an API usage limit. Check the provider's billing page.`,
      { retryable: false, retryAfter: error.retryAfter },
    );
  }

  if (error.status === 408 || code === 'timeout') {
    return new AppError(
      504,
      'provider_timeout',
      `The ${provider} request timed out. Try again with a shorter brief.`,
      { retryable: true },
    );
  }

  if (error.status >= 500) {
    return new AppError(
      502,
      'provider_unavailable',
      `The ${provider} service is temporarily unavailable after automatic retries. Please try again shortly.`,
      { retryable: true },
    );
  }

  return new AppError(
    502,
    'provider_error',
    `The ${provider} request could not be completed.${message ? ` ${message}` : ''}`,
    { retryable: false },
  );
}
