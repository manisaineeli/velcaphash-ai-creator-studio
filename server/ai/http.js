import { ProviderError, sanitizeMessage } from '../lib/errors.js';

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const NON_RETRYABLE_STATUS = new Set([400, 401, 403, 404, 413, 415, 422]);

export function isQuotaError(code, message) {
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

export function shouldRetry({ status, code = '', message = '', network = false }) {
  if (network) return true;
  if (NON_RETRYABLE_STATUS.has(status)) return false;
  if (status === 429) return !isQuotaError(code, message);
  if (RETRYABLE_STATUS.has(status)) return true;
  return false;
}

export function parseRetryAfter(value) {
  if (!value) return null;
  const seconds = Number.parseInt(value, 10);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseErrorBody(text) {
  try {
    const data = JSON.parse(text);
    const error = data?.error || data;
    return {
      code: String(error?.code || error?.type || error?.status || 'provider_error'),
      message: sanitizeMessage(error?.message || data?.message || text || 'Provider request failed.'),
    };
  } catch {
    return {
      code: 'provider_error',
      message: sanitizeMessage(text || 'Provider request failed.'),
    };
  }
}

async function fetchOnce(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ProviderError({
        provider: options.providerName,
        status: 408,
        code: 'timeout',
        message: `The request timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
        retryable: true,
      });
    }
    throw new ProviderError({
      provider: options.providerName,
      status: 502,
      code: 'network_error',
      message: 'Could not reach the provider (network error).',
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Performs an HTTP request to an AI provider with a timeout and limited,
 * exponential-backoff retries for transient failures ONLY. Quota exhaustion,
 * invalid keys and validation errors are never retried.
 */
export async function aiFetch(url, options = {}) {
  const {
    method = 'POST',
    headers = {},
    body,
    providerName = 'AI provider',
    timeoutMs = 60000,
    retries = 2,
    maxDelayMs = 15000,
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response;
    try {
      response = await fetchOnce(
        url,
        { method, headers, body, providerName },
        timeoutMs,
      );
    } catch (error) {
      lastError = error;
      if (attempt >= retries || !error.retryable) throw error;
      await sleep(Math.min(700 * 2 ** attempt + Math.random() * 250, maxDelayMs));
      continue;
    }

    if (response.ok) return response;

    const text = await response.text().catch(() => '');
    const parsed = parseErrorBody(text);
    const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
    const retryable = shouldRetry({
      status: response.status,
      code: parsed.code,
      message: parsed.message,
    });

    lastError = new ProviderError({
      provider: providerName,
      status: response.status,
      code: parsed.code,
      message: parsed.message,
      retryable,
      retryAfter,
    });

    if (!retryable || attempt >= retries) throw lastError;

    const backoff = Math.min(700 * 2 ** attempt + Math.random() * 250, maxDelayMs);
    const requestedDelay = Number.isFinite(retryAfter) ? retryAfter * 1000 : 0;
    await sleep(Math.min(Math.max(backoff, requestedDelay), maxDelayMs));
  }

  throw lastError;
}

export async function aiFetchJson(url, options = {}) {
  const response = await aiFetch(url, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
  });
  try {
    return await response.json();
  } catch {
    throw new ProviderError({
      provider: options.providerName,
      status: 502,
      code: 'invalid_provider_response',
      message: 'The provider returned a response that was not valid JSON.',
      retryable: false,
    });
  }
}
