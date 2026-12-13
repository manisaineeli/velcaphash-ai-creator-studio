import { sanitizeMessage } from './lib/errors.js';

async function fetchJson(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const reason =
        data?.error?.message ||
        data?.message ||
        data?.reason ||
        `HTTP ${response.status}`;
      const error = new Error(sanitizeMessage(reason, 180));
      error.status = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (controller.signal.aborted) {
      const timeout = new Error('Request timed out.');
      timeout.status = 408;
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function isoDaysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

async function youtubeSignals(config, niche, platform, timeoutMs) {
  const key = config.social.youtubeApiKey;
  if (!key) {
    return { items: [], error: 'YOUTUBE_API_KEY is not configured.' };
  }
  const query = `${niche} ${platform === 'YouTube' || platform === 'YouTube Shorts' ? '' : platform}`.trim();
  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('maxResults', '8');
  searchUrl.searchParams.set('order', 'relevance');
  searchUrl.searchParams.set('publishedAfter', isoDaysAgo(45));
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('key', key);

  const search = await fetchJson(searchUrl, {}, timeoutMs);
  const ids = (search?.items || [])
    .map((item) => item?.id?.videoId)
    .filter(Boolean)
    .slice(0, 8);
  if (!ids.length) return { items: [], error: null };

  const statsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  statsUrl.searchParams.set('part', 'snippet,statistics');
  statsUrl.searchParams.set('id', ids.join(','));
  statsUrl.searchParams.set('key', key);
  const stats = await fetchJson(statsUrl, {}, timeoutMs);

  const items = (stats?.items || []).map((video) => ({
    platform: 'YouTube',
    source: 'YouTube Data API v3',
    title: video.snippet?.title || 'Untitled video',
    channel: video.snippet?.channelTitle || '',
    url: `https://www.youtube.com/watch?v=${video.id}`,
    publishedAt: video.snippet?.publishedAt || null,
    metrics: {
      views: Number(video.statistics?.viewCount || 0),
      likes: Number(video.statistics?.likeCount || 0),
      comments: Number(video.statistics?.commentCount || 0),
    },
    relevance: platform === 'YouTube' || platform === 'YouTube Shorts' ? 'platform' : 'cross-platform',
  }));
  return { items, error: null };
}

let redditTokenCache = { token: '', expiresAt: 0 };

async function redditAccessToken(config, timeoutMs) {
  if (
    redditTokenCache.token &&
    redditTokenCache.expiresAt > Date.now() + 30_000
  ) {
    return redditTokenCache.token;
  }
  const credentials = Buffer.from(
    `${config.social.redditClientId}:${config.social.redditClientSecret}`,
  ).toString('base64');
  const body = new URLSearchParams({ grant_type: 'client_credentials' });
  const data = await fetchJson(
    'https://www.reddit.com/api/v1/access_token',
    {
      method: 'POST',
      headers: {
        authorization: `Basic ${credentials}`,
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': config.social.redditUserAgent,
      },
      body: body.toString(),
    },
    timeoutMs,
  );
  if (!data?.access_token) throw new Error('Reddit did not return an access token.');
  redditTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3600) - 60) * 1000,
  };
  return redditTokenCache.token;
}

async function redditSignals(config, niche, platform, timeoutMs) {
  const hasOAuth = Boolean(
    config.social.redditClientId && config.social.redditClientSecret,
  );
  const url = new URL(hasOAuth ? 'https://oauth.reddit.com/search' : 'https://www.reddit.com/search.json');
  url.searchParams.set('q', niche);
  url.searchParams.set('sort', 'hot');
  url.searchParams.set('t', 'week');
  url.searchParams.set('limit', '10');
  url.searchParams.set('raw_json', '1');

  const headers = { 'user-agent': config.social.redditUserAgent };
  if (hasOAuth) {
    headers.authorization = `bearer ${await redditAccessToken(config, timeoutMs)}`;
  }

  const data = await fetchJson(url, { headers }, timeoutMs);
  const children = data?.data?.children || [];
  const items = children
    .map((child) => child?.data)
    .filter(Boolean)
    .map((post) => ({
      platform: `Reddit · r/${post.subreddit}`,
      source: hasOAuth ? 'Reddit API (OAuth)' : 'Reddit public JSON API',
      title: post.title || 'Untitled post',
      channel: post.subreddit ? `r/${post.subreddit}` : '',
      url: post.permalink ? `https://www.reddit.com${post.permalink}` : null,
      publishedAt: post.created_utc
        ? new Date(post.created_utc * 1000).toISOString()
        : null,
      metrics: {
        score: Number(post.score || 0),
        comments: Number(post.num_comments || 0),
      },
      relevance:
        platform === 'Reddit'
          ? 'platform'
          : 'cross-platform (public Reddit discussion)',
    }));
  return { items, error: null, authenticated: hasOAuth };
}

/**
 * Retrieves publicly available signals from configured APIs only. It never
 * scrapes private content, bypasses authentication or retries platform quota
 * errors. Failures are returned as friendly reasons so the UI can fall back
 * to clearly-labelled AI hypotheses.
 */
export async function collectVerifiedSignals(config, { niche, platform, timeoutMs = 8000 }) {
  const sources = [];
  const errors = [];
  const items = [];
  const calls = [];

  if (config.social.youtubeApiKey) {
    calls.push(
      youtubeSignals(config, niche, platform, timeoutMs)
        .then((result) => {
          sources.push({
            name: 'YouTube Data API v3',
            verified: result.items.length > 0,
            note: result.error,
          });
          if (result.error) errors.push(`YouTube: ${sanitizeMessage(result.error)}`);
          items.push(...result.items);
        })
        .catch((error) => {
          sources.push({ name: 'YouTube Data API v3', verified: false, note: sanitizeMessage(error.message) });
          errors.push(`YouTube: ${sanitizeMessage(error.message)}`);
        }),
    );
  } else {
    sources.push({
      name: 'YouTube Data API v3',
      verified: false,
      note: 'Not configured (YOUTUBE_API_KEY missing).',
    });
  }

  const redditConfigured =
    Boolean(config.social.redditClientId && config.social.redditClientSecret) ||
    config.social.redditPublicFallback;
  if (redditConfigured) {
    calls.push(
      redditSignals(config, niche, platform, timeoutMs)
        .then((result) => {
          sources.push({
            name: result.authenticated ? 'Reddit API (OAuth)' : 'Reddit public JSON API',
            verified: result.items.length > 0,
            note: result.items.length === 0 ? 'No matching public posts were returned.' : null,
          });
          items.push(...result.items);
        })
        .catch((error) => {
          const name = config.social.redditClientId && config.social.redditClientSecret
            ? 'Reddit API (OAuth)'
            : 'Reddit public JSON API';
          sources.push({
            name,
            verified: false,
            note: sanitizeMessage(error.message),
          });
          errors.push(`Reddit: ${sanitizeMessage(error.message)}`);
        }),
    );
  }

  await Promise.allSettled(calls);

  // De-duplicate by URL/title and prefer platform-relevant items.
  const seen = new Set();
  const unique = items
    .filter((item) => {
      const key = item.url || item.title;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (b.metrics?.views || b.metrics?.score || 0) - (a.metrics?.views || a.metrics?.score || 0))
    .slice(0, 18);

  return {
    available: unique.length > 0,
    retrievedAt: new Date().toISOString(),
    query: { niche, platform },
    items: unique,
    sources,
    errors,
    note: unique.length
      ? 'These items were retrieved from official/public APIs. Metrics are a snapshot, not a prediction.'
      : 'No verified live data was retrieved. Social Trends will use clearly-labelled AI hypotheses only.',
  };
}
