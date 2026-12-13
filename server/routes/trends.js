import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { readPlatform, readString } from '../lib/validate.js';
import { collectVerifiedSignals } from '../social.js';

function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function createTrendsRouter({ config, limiters }) {
  const router = Router();

  const scan = wrap(async (req, res) => {
    const source = { ...(req.query || {}), ...(req.body || {}) };
    const niche = readString(source.niche, 'niche', { required: true, max: 160 });
    const platform = readPlatform(source.platform, 'YouTube');
    const verified = await collectVerifiedSignals(config, { niche, platform });
    res.json(verified);
  });

  router.get('/verified', limiters.ai, scan);
  router.post('/verified', limiters.ai, scan);

  router.get(
    '/sources',
    wrap(async (req, res) => {
      const youtube = Boolean(config.social.youtubeApiKey);
      const redditOAuth = Boolean(
        config.social.redditClientId && config.social.redditClientSecret,
      );
      const redditPublic = !redditOAuth && config.social.redditPublicFallback;
      if (!youtube && !redditOAuth && !redditPublic) {
        res.json({
          configured: false,
          sources: [],
          note: 'No verified trend sources are configured. Social Trends will use AI hypotheses only.',
        });
        return;
      }
      const sources = [];
      if (youtube) {
        sources.push({
          name: 'YouTube Data API v3',
          configured: true,
          scope: 'Public video search and statistics.',
        });
      }
      if (redditOAuth) {
        sources.push({
          name: 'Reddit API (OAuth)',
          configured: true,
          scope: 'Public subreddit/search posts.',
        });
      } else if (redditPublic) {
        sources.push({
          name: 'Reddit public JSON API',
          configured: true,
          scope: 'Public search endpoint, attempted politely without credentials; it may be unavailable.',
        });
      }
      res.json({ configured: true, sources });
    }),
  );

  router.use((req, res, next) => {
    next(new AppError(404, 'not_found', 'Trend endpoint not found.'));
  });

  return router;
}
