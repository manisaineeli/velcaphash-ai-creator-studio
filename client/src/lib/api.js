// Optional chaining keeps this module importable from the Node test suite,
// where Vite's import.meta.env does not exist.
const RAW_BASE = import.meta.env?.VITE_API_BASE_URL || '';
export const API_BASE = RAW_BASE.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'network_error', retryable = false, retryAfter = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfter = retryAfter;
  }
}

function url(path) {
  return `${API_BASE}${path}`;
}

async function request(path, { method = 'GET', body, timeoutMs = 120000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const isForm = body instanceof FormData;
  try {
    const response = await fetch(url(path), {
      method,
      credentials: 'include',
      headers: isForm || body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      if (
        response.status === 401 &&
        !String(path).startsWith('/api/auth/') &&
        typeof window !== 'undefined'
      ) {
        window.dispatchEvent(new CustomEvent('velcaphash:unauthorized'));
      }
      const message =
        (typeof data?.error === 'string' && data.error) ||
        data?.error?.message ||
        `Request failed (${response.status}).`;
      throw new ApiError(message, {
        status: response.status,
        code: data?.code || 'request_failed',
        retryable: Boolean(data?.retryable),
        retryAfter: data?.retryAfter ?? null,
      });
    }

    if (data === null) {
      throw new ApiError('The server returned an unreadable response. Check that the backend URL is correct.', {
        status: response.status,
        code: 'invalid_response',
      });
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) {
      throw new ApiError(
        'The request timed out. AI image generation can take a while; try again or reduce the brief.',
        { code: 'client_timeout', retryable: true },
      );
    }
    throw new ApiError(
      API_BASE
        ? `Cannot reach the AI server at ${API_BASE}. Check that the backend is running and CORS allows this site.`
        : 'Cannot reach the AI server. Start the backend or set VITE_API_BASE_URL for a split deployment.',
      { code: 'network_error', retryable: true },
    );
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  authConfig() {
    return request('/api/auth/config', { timeoutMs: 20000 });
  },
  me() {
    return request('/api/auth/me', { timeoutMs: 20000 });
  },
  login(payload) {
    return request('/api/auth/login', { method: 'POST', body: payload, timeoutMs: 30000 });
  },
  register(payload) {
    return request('/api/auth/register', { method: 'POST', body: payload, timeoutMs: 30000 });
  },
  logout() {
    return request('/api/auth/logout', { method: 'POST', timeoutMs: 20000 });
  },
  changePassword(payload) {
    return request('/api/auth/password', { method: 'POST', body: payload, timeoutMs: 30000 });
  },
  vaultList() {
    return request('/api/vault', { timeoutMs: 30000 });
  },
  vaultAdd(item) {
    return request('/api/vault', { method: 'POST', body: { item }, timeoutMs: 30000 });
  },
  vaultImport(items) {
    return request('/api/vault/import', { method: 'POST', body: { items }, timeoutMs: 60000 });
  },
  vaultDelete(id) {
    return request(`/api/vault/${encodeURIComponent(id)}`, { method: 'DELETE', timeoutMs: 30000 });
  },
  vaultClear() {
    return request('/api/vault', { method: 'DELETE', timeoutMs: 30000 });
  },
  adminUsers() {
    return request('/api/admin/users', { timeoutMs: 30000 });
  },
  adminPatchUser(id, patch) {
    return request(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
      timeoutMs: 30000,
    });
  },
  adminResetPassword(id, newPassword) {
    return request(`/api/admin/users/${encodeURIComponent(id)}/password`, {
      method: 'POST',
      body: { newPassword },
      timeoutMs: 30000,
    });
  },
  adminInvites() {
    return request('/api/admin/invites', { timeoutMs: 30000 });
  },
  adminCreateInvite(payload) {
    return request('/api/admin/invites', { method: 'POST', body: payload, timeoutMs: 30000 });
  },
  adminDeleteInvite(code) {
    return request(`/api/admin/invites/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      timeoutMs: 30000,
    });
  },
  status() {
    return request('/api/status', { timeoutMs: 20000 });
  },
  health() {
    return request('/api/health', { timeoutMs: 15000 });
  },
  creatorIdeas(payload) {
    return request('/api/creator-ideas', { method: 'POST', body: payload, timeoutMs: 120000 });
  },
  storyGenerate(payload) {
    return request('/api/story-generate', { method: 'POST', body: payload, timeoutMs: 150000 });
  },
  storyTopics(payload) {
    return request('/api/storyfinder-topics', { method: 'POST', body: payload, timeoutMs: 120000 });
  },
  storyIdeas(payload) {
    return request('/api/storyfinder-ideas', { method: 'POST', body: payload, timeoutMs: 120000 });
  },
  socialTrends(payload) {
    return request('/api/storyfinder-social-trends', {
      method: 'POST',
      body: payload,
      timeoutMs: 150000,
    });
  },
  verifiedTrends({ niche, platform }) {
    const params = new URLSearchParams({ niche, platform });
    return request(`/api/trends/verified?${params.toString()}`, { timeoutMs: 45000 });
  },
  optimize(payload) {
    return request('/api/optimize', { method: 'POST', body: payload, timeoutMs: 150000 });
  },
  generateThumbnail(formData) {
    return request('/api/thumbnail-generate', {
      method: 'POST',
      body: formData,
      timeoutMs: 300000,
    });
  },
};

export function errorMessage(error) {
  if (error instanceof ApiError) {
    if (error.retryAfter) {
      return `${error.message} Try again in about ${Math.ceil(error.retryAfter)}s.`;
    }
    return error.message;
  }
  return error?.message || 'Something went wrong. Please try again.';
}
