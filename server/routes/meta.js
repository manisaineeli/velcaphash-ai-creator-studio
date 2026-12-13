import { Router } from 'express';
import { ASSET_TYPES, LANGUAGES, PLATFORMS, RATIOS } from '../../shared/catalog.js';

export function createMetaRouter({ config, providers }) {
  const router = Router();

  router.get('/status', (req, res) => {
    const ai = providers.status();
    res.json({
      app: 'VelCapHash AI Creator Growth Studio',
      version: '2.1.0',
      auth: {
        required: config.auth.required,
        registration: true,
      },
      ai,
      social: {
        youtube: Boolean(config.social.youtubeApiKey),
        reddit: Boolean(config.social.redditClientId && config.social.redditClientSecret),
        redditPublicFallback: config.social.redditPublicFallback,
        note: 'Verified sources are optional. Without them, research endpoints return AI hypotheses only.',
      },
      capabilities: {
        languages: LANGUAGES,
        platforms: PLATFORMS,
        assets: ASSET_TYPES.map((asset) => ({
          id: asset.id,
          label: asset.label,
          ratio: asset.ratio,
          target: asset.target,
          logo: asset.logo,
        })),
        ratios: RATIOS,
        publishing: false,
        publishingNote:
          'This application does not publish to Instagram, YouTube or any other platform. It prepares content for you to publish manually.',
      },
      limits: {
        maxImageUploadMb: config.limits.maxImageUploadMb,
        maxFrames: config.limits.maxFrames,
        maxFrameMb: config.limits.maxFrameMb,
        aiRequestsPerWindow: config.limits.aiRateMax,
        aiWindowMinutes: config.limits.aiRateWindowMinutes,
        imageRequestsPerWindow: config.limits.imageRateMax,
        imageWindowMinutes: config.limits.imageRateWindowMinutes,
        userTextPerDay: config.auth.userTextDailyLimit,
        userImagesPerDay: config.auth.userImageDailyLimit,
      },
      setup: {
        textProviderEnv: ['TEXT_PROVIDER', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY'],
        imageProviderEnv: [
          'IMAGE_PROVIDER',
          'OPENAI_API_KEY',
          'GEMINI_API_KEY',
          'STABILITY_API_KEY',
        ],
        verifiedTrendsEnv: ['YOUTUBE_API_KEY', 'REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'],
        note: 'Keys are read only by the Express server. Never place them in VITE_ variables.',
      },
    });
  });

  return router;
}
