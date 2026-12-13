import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { AppError, mapProviderError } from '../lib/errors.js';
import {
  readBoolean,
  readFrames,
  readInteger,
  readLanguage,
  readPlatform,
  readString,
  sniffImageMime,
  validateImageFile,
} from '../lib/validate.js';
import { ASSET_TYPES, findAsset, findRatio, targetSizeFor } from '../../shared/catalog.js';
import {
  creatorIdeasPrompt,
  ideasLabPrompt,
  optimizePrompt,
  storyPrompt,
  thumbnailCopyPrompt,
  thumbnailImagePrompt,
  topicsPrompt,
  trendsPrompt,
} from '../prompts.js';
import { collectVerifiedSignals } from '../social.js';
import { requireQuota } from '../lib/quota.js';

const MB = 1024 * 1024;
const VIDEO_PLATFORMS = ['YouTube', 'Instagram', 'TikTok', 'YouTube Shorts', 'Facebook', 'Reddit'];

function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function clean(value, max = 4000) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, max);
}

function line(value, max = 300) {
  return clean(value, max).replace(/\s+/g, ' ');
}

function textArray(value, { max = 20, maxLength = 120 } = {}) {
  const source = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\n,]+/)
      : [];
  const seen = new Set();
  const output = [];
  for (const item of source) {
    const entry = line(typeof item === 'string' ? item : item?.label || '', maxLength);
    if (!entry) continue;
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(entry);
    if (output.length >= max) break;
  }
  return output;
}

function sentenceArray(value, { max = 10, maxLength = 600 } = {}) {
  // Hooks and notes are full sentences: never split them on commas. Only
  // separate a string fallback by newlines.
  const source = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\n+/)
      : [];
  const seen = new Set();
  const output = [];
  for (const item of source) {
    const entry = line(typeof item === 'string' ? item : item?.text || '', maxLength);
    if (!entry) continue;
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(entry);
    if (output.length >= max) break;
  }
  return output;
}

function hashtags(value, max = 20) {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\s,]+/)
      : [];
  const seen = new Set();
  const output = [];
  for (const item of raw) {
    const tag = line(item, 80).replace(/^#+/, '').replace(/[#\s]+/g, '');
    if (!tag) continue;
    const valueWithHash = `#${tag}`;
    const key = valueWithHash.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(valueWithHash);
    if (output.length >= max) break;
  }
  return output;
}

function providerMeta(providers, kind) {
  const provider = kind === 'image' ? providers.image : providers.text;
  return provider ? { name: provider.name, model: provider.model } : null;
}

function normalizeIdeas(parsed, count) {
  const raw = Array.isArray(parsed)
    ? parsed
    : parsed?.ideas || parsed?.contentIdeas || parsed?.results || [];
  const seen = new Set();
  const ideas = [];
  for (const item of raw) {
    const object = typeof item === 'string' ? { title: item } : item || {};
    const title = line(object.title || object.idea || object.name, 200);
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ideas.push({
      id: randomUUID(),
      title,
      hook: clean(object.hook || object.opening || '', 600),
      format: line(object.format || object.type || '', 80),
      why: clean(object.why || object.reason || object.angle || '', 900),
      keywords: textArray(object.keywords || object.searchKeywords, { max: 8, maxLength: 60 }),
      source: 'ai',
    });
    if (ideas.length >= count) break;
  }
  if (!ideas.length) {
    throw new AppError(
      502,
      'invalid_ai_response',
      'The AI response did not contain usable ideas. Please regenerate.',
      { retryable: true },
    );
  }
  return ideas;
}

function normalizeTopics(parsed, count) {
  const raw = Array.isArray(parsed) ? parsed : parsed?.topics || parsed?.results || [];
  const seen = new Set();
  const topics = [];
  for (const item of raw) {
    const object = typeof item === 'string' ? { title: item } : item || {};
    const title = line(object.title || object.topic || '', 220);
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    topics.push({
      id: randomUUID(),
      title,
      angle: clean(object.angle || object.approach || '', 900),
      audiencePromise: clean(
        object.audiencePromise || object.audience_promise || object.promise || object.payoff || '',
        900,
      ),
      keywords: textArray(object.keywords || object.searchKeywords, { max: 8, maxLength: 60 }),
      source: 'ai',
    });
    if (topics.length >= count) break;
  }
  if (!topics.length) {
    throw new AppError(502, 'invalid_ai_response', 'The AI response did not contain usable topics. Please regenerate.', {
      retryable: true,
    });
  }
  return topics;
}

function normalizeStory(parsed, idea) {
  const scenesRaw = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
  const scenes = scenesRaw
    .map((scene, index) => ({
      time: line(scene?.time || scene?.timestamp || `Scene ${index + 1}`, 40),
      visual: clean(scene?.visual || scene?.shot || scene?.image || '', 1200),
      narration: clean(scene?.narration || scene?.spoken || scene?.voiceover || '', 2000),
    }))
    .filter((scene) => scene.visual || scene.narration)
    .slice(0, 24);

  const sceneNarration = scenes.map((scene) => scene.narration).filter(Boolean).join('\n\n');
  let script = parsed?.script;
  if (Array.isArray(script)) {
    script = script
      .map((item) => (typeof item === 'string' ? item : item?.text || item?.narration || ''))
      .filter(Boolean)
      .join('\n\n');
  }
  const narration = clean(parsed?.narration || sceneNarration || script, 20000);
  const finalScript = clean(script || narration, 20000);

  if (!finalScript && !narration && !scenes.length) {
    throw new AppError(502, 'invalid_ai_response', 'The AI response did not contain a usable script. Please regenerate.', {
      retryable: true,
    });
  }

  const title = line(parsed?.title || idea, 200);
  const seo = parsed?.seo && typeof parsed.seo === 'object' ? parsed.seo : {};
  return {
    title,
    hook: clean(parsed?.hook || parsed?.openingHook || '', 1200),
    summary: clean(parsed?.summary || parsed?.overview || '', 1200),
    script: finalScript,
    scenes,
    narration,
    cta: clean(parsed?.cta || parsed?.callToAction || parsed?.call_to_action || '', 800),
    hashtags: hashtags(parsed?.hashtags),
    seo: {
      title: line(seo.title || parsed?.seoTitle || title, 200),
      description: clean(seo.description || parsed?.seoDescription || parsed?.summary || '', 2000),
    },
    thumbnailText: line(parsed?.thumbnailText || parsed?.thumbnail_text || '', 80),
    source: 'ai',
  };
}

function normalizeTrends(parsed) {
  const hypothesesRaw = Array.isArray(parsed?.hypotheses)
    ? parsed.hypotheses
    : Array.isArray(parsed?.trends)
      ? parsed.trends
      : [];
  const recommendationsRaw = Array.isArray(parsed?.recommendations)
    ? parsed.recommendations
    : Array.isArray(parsed?.actions)
      ? parsed.actions
      : [];

  return {
    summary: clean(parsed?.summary || parsed?.overview || '', 2400),
    hypotheses: hypothesesRaw
      .map((item) => ({
        title: line(item?.title || item?.trend || '', 220),
        why: clean(item?.why || item?.reasoning || '', 1200),
        format: line(item?.format || '', 100),
        signalBasis: line(item?.signalBasis || item?.signal_basis || '', 400),
        confidence: 'speculative',
      }))
      .filter((item) => item.title)
      .slice(0, 12),
    recommendations: recommendationsRaw
      .map((item) =>
        typeof item === 'string'
          ? { action: line(item, 300), detail: '', platform: '' }
          : {
              action: line(item?.action || item?.title || '', 300),
              detail: clean(item?.detail || item?.description || '', 1200),
              platform: line(item?.platform || '', 80),
            },
      )
      .filter((item) => item.action)
      .slice(0, 12),
  };
}

function normalizeOptimize(parsed) {
  const hooks = sentenceArray(parsed?.hooks || parsed?.hookOptions, { max: 8, maxLength: 600 });
  const caption = clean(parsed?.caption || parsed?.captions || '', 5000);
  if (!hooks.length && !caption) {
    throw new AppError(
      502,
      'invalid_ai_response',
      'The AI response did not contain usable hooks or captions. Please regenerate.',
      { retryable: true },
    );
  }
  const tags = hashtags(parsed?.hashtags, 20);
  const postPreview =
    clean(parsed?.postPreview || parsed?.post_preview || '', 6000) ||
    [caption, tags.join(' ')].filter(Boolean).join('\n\n');
  return {
    hooks,
    caption,
    hashtags: tags,
    keywords: textArray(parsed?.keywords || parsed?.searchKeywords, { max: 15, maxLength: 80 }),
    cta: clean(parsed?.cta || parsed?.callToAction || '', 600),
    postPreview,
    postingNotes: sentenceArray(parsed?.postingNotes || parsed?.notes, { max: 8, maxLength: 500 }),
    visualRead: clean(parsed?.visualRead || parsed?.visual_read || '', 1200),
  };
}

function normalizeImagePayload(result) {
  const raw = String(result?.base64 || '').replace(/\s+/g, '');
  if (!raw) {
    throw new AppError(502, 'invalid_image_payload', 'The image provider returned an empty image.');
  }
  const buffer = Buffer.from(raw, 'base64');
  if (buffer.length < 24) {
    throw new AppError(502, 'invalid_image_payload', 'The image provider returned an invalid image payload.');
  }
  // Only accept raster formats this app can safely preview, crop and download.
  // The magic bytes are authoritative; a provider-declared MIME type is not
  // trusted on its own (for example, an SVG or HTML payload is rejected).
  const mimeType = sniffImageMime(buffer);
  if (!mimeType) {
    throw new AppError(
      502,
      'invalid_image_payload',
      'The image provider returned an unsupported image format. PNG, JPEG or WebP is required.',
    );
  }
  return { image: buffer.toString('base64'), mimeType };
}

function deriveHeadline(script) {
  const plain = script
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_>`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const first = plain.split(/[.!?।\n]/)[0]?.trim() || plain;
  if (first.length <= 48) return first;
  const cut = first.slice(0, 48);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 20 ? lastSpace : 48).trim()}…`;
}

async function generateThumbnail({ fields, file, providers, config }) {
  const assetInput = readString(fields.assetType || fields.asset, 'assetType', {
    max: 100,
    fallback: 'youtube-thumbnail',
  });
  const asset = findAsset(assetInput);
  if (!asset) {
    throw new AppError(
      400,
      'validation_error',
      `assetType must be one of: ${ASSET_TYPES.map((item) => item.label).join(', ')}.`,
    );
  }

  const ratioInput = readString(fields.ratio, 'ratio', { max: 20, fallback: asset.ratio });
  if (!findRatio(ratioInput)) {
    throw new AppError(
      400,
      'validation_error',
      `ratio must be one of: ${['16:9', '9:16', '1:1', '4:5', '2.63:1', '3:2'].join(', ')}.`,
    );
  }

  const brand = readString(fields.brand, 'brand', { max: 120 });
  let headline = readString(fields.headline, 'headline', { max: 140 });
  let subtext = readString(fields.subtext, 'subtext', { max: 80 });
  let visualPrompt = '';
  const script = readString(fields.script, 'script', { max: 12000 });
  const brief = readString(fields.prompt || fields.brief, 'prompt', { max: 2500 });
  const style = readString(fields.style, 'style', { max: 80, fallback: 'Cinematic premium' });
  const palette = readString(fields.palette, 'palette', { max: 80, fallback: 'Deep green and gold' });
  const qualityInput = readString(fields.quality, 'quality', { max: 20, fallback: 'high' }).toLowerCase();
  const quality = ['high', 'medium', 'draft', 'low'].includes(qualityInput)
    ? qualityInput === 'low'
      ? 'draft'
      : qualityInput
    : 'high';
  const language = readLanguage(fields.language || 'English');
  const transparent = readBoolean(fields.transparent, false) && asset.logo;
  const autoHeadline = readBoolean(fields.autoHeadline, false);

  if (!script && !brief && !headline && !brand) {
    throw new AppError(
      400,
      'validation_error',
      'Add a script, creative brief, headline or brand name before generating.',
    );
  }

  // Fail fast before any text-AI call if the image provider is missing.
  const provider = providers.requireImage();

  const warnings = [];
  let copySource = 'user';
  if (autoHeadline && script && !headline) {
    try {
      const copy = await providers.generateJson({
        task: 'thumbnail-copy',
        ...thumbnailCopyPrompt({ script, assetType: asset.label, language }),
        maxTokens: 700,
        temperature: 0.7,
      });
      headline = line(copy?.headline, 90);
      subtext = subtext || line(copy?.subtext, 60);
      visualPrompt = clean(copy?.visualPrompt || copy?.visual_prompt || '', 700);
      copySource = headline ? 'ai' : 'derived';
      if (!headline) {
        headline = deriveHeadline(script);
        copySource = 'derived';
      }
    } catch (error) {
      headline = deriveHeadline(script);
      copySource = 'derived';
      warnings.push(
        `Automatic headline generation was skipped: ${mapProviderError(error).message} A headline was derived from your script instead.`,
      );
    }
  }

  if (asset.logo) {
    if (!brand && !headline) {
      throw new AppError(400, 'validation_error', 'A brand name or logo wording is required for a logo.');
    }
    if (headline && brand && headline.toLowerCase() === brand.toLowerCase()) {
      headline = '';
    }
    // The logo UI has no subtext field; do not leak stale subtext into a logo.
    subtext = '';
  }

  const reference = file
    ? validateImageFile(file, {
        maxBytes: config.limits.maxImageUploadMb * MB,
        label: 'reference image',
      })
    : null;

  const prompt = thumbnailImagePrompt({
    asset,
    ratio: ratioInput,
    brand,
    headline,
    subtext,
    script,
    brief: [brief, visualPrompt].filter(Boolean).join(' '),
    style,
    palette,
    transparent,
    referenceAttached: Boolean(reference),
  });

  const result = await provider.generate({
    prompt,
    ratio: ratioInput,
    quality,
    transparent,
    reference,
  });
  const payload = normalizeImagePayload(result);
  const targetSize = targetSizeFor(asset, ratioInput);

  return {
    image: payload.image,
    mimeType: payload.mimeType,
    assetType: asset.label,
    assetId: asset.id,
    ratio: ratioInput,
    targetSize,
    headline: headline || null,
    subtext: subtext || null,
    prompt,
    provider: result.provider || provider.name,
    model: result.model || provider.model,
    referenceUsed: Boolean(result.referenceUsed),
    transparent: Boolean(result.transparent),
    notes: Array.isArray(result.notes) ? result.notes : [],
    warnings,
    copySource,
    basis: 'AI-generated image',
    generatedAt: new Date().toISOString(),
  };
}

export function createAiRouter({ config, providers, limiters, db }) {
  const router = Router();
  const textQuota = requireQuota({ db, config, kind: 'text' });
  const imageQuota = requireQuota({ db, config, kind: 'image' });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.limits.maxImageUploadMb * MB, files: 1 },
    fileFilter(req, file, callback) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
        callback(new AppError(415, 'unsupported_file_type', 'Reference image must be PNG, JPEG or WebP.'));
        return;
      }
      callback(null, true);
    },
  });

  router.post(
    '/creator-ideas',
    limiters.ai,
    textQuota,
    wrap(async (req, res) => {
      const body = req.body || {};
      const niche = readString(body.niche, 'niche', { required: true, max: 160 });
      const platform = readPlatform(body.platform, 'YouTube');
      const audience = readString(body.audience, 'audience', { max: 400 });
      const language = readLanguage(body.language);
      const count = readInteger(body.count, 'count', { min: 3, max: 15, fallback: 10 });
      const parsed = await providers.generateJson({
        task: 'creator-ideas',
        ...creatorIdeasPrompt({ niche, platform, audience, language, count }),
        maxTokens: 3200,
        temperature: 0.9,
      });
      const ideas = normalizeIdeas(parsed, count);
      res.json({
        ideas,
        requestedCount: count,
        returnedCount: ideas.length,
        niche,
        platform,
        language,
        basis: 'AI-generated hypotheses — not verified live trend data',
        provider: providerMeta(providers, 'text'),
        generatedAt: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/story-generate',
    limiters.ai,
    textQuota,
    wrap(async (req, res) => {
      const body = req.body || {};
      const idea = readString(body.idea || body.topic, 'idea', { required: true, max: 5000 });
      const language = readLanguage(body.language);
      const tone = readString(body.tone, 'tone', { max: 80, fallback: 'Cinematic' });
      const duration = readString(body.duration, 'duration', { max: 40, fallback: '60 seconds' });
      const platform = readPlatform(body.platform, 'YouTube');
      const extraContext = readString(body.context || body.extraContext, 'context', { max: 2000 });
      const parsed = await providers.generateJson({
        task: 'story-generate',
        ...storyPrompt({ idea, language, tone, duration, platform, extraContext }),
        maxTokens: 5200,
        temperature: 0.8,
      });
      const script = normalizeStory(parsed, idea);
      res.json({
        script,
        language,
        tone,
        duration,
        platform,
        basis: 'AI-written draft — review before publishing',
        provider: providerMeta(providers, 'text'),
        generatedAt: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/storyfinder-topics',
    limiters.ai,
    textQuota,
    wrap(async (req, res) => {
      const body = req.body || {};
      const niche = readString(body.niche, 'niche', { required: true, max: 160 });
      const audience = readString(body.audience, 'audience', { max: 400 });
      const language = readLanguage(body.language);
      const count = readInteger(body.count, 'count', { min: 3, max: 12, fallback: 8 });
      const parsed = await providers.generateJson({
        task: 'storyfinder-topics',
        ...topicsPrompt({ niche, audience, language, count }),
        maxTokens: 2800,
        temperature: 0.9,
      });
      const topics = normalizeTopics(parsed, count);
      res.json({
        topics,
        requestedCount: count,
        returnedCount: topics.length,
        niche,
        language,
        basis: 'AI-generated topic suggestions — not verified live trends',
        provider: providerMeta(providers, 'text'),
        generatedAt: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/storyfinder-ideas',
    limiters.ai,
    textQuota,
    wrap(async (req, res) => {
      const body = req.body || {};
      const niche = readString(body.niche, 'niche', { required: true, max: 160 });
      const topic = readString(body.topic, 'topic', { max: 300 });
      const language = readLanguage(body.language);
      const count = readInteger(body.count, 'count', { min: 3, max: 15, fallback: 10 });
      const parsed = await providers.generateJson({
        task: 'storyfinder-ideas',
        ...ideasLabPrompt({ niche, topic, language, count }),
        maxTokens: 3200,
        temperature: 0.95,
      });
      const ideas = normalizeIdeas(parsed, count);
      res.json({
        ideas,
        requestedCount: count,
        returnedCount: ideas.length,
        niche,
        topic,
        language,
        basis: 'AI-generated ideas — not verified live trends',
        provider: providerMeta(providers, 'text'),
        generatedAt: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/storyfinder-social-trends',
    limiters.ai,
    textQuota,
    wrap(async (req, res) => {
      const body = req.body || {};
      const niche = readString(body.niche, 'niche', { required: true, max: 160 });
      const platform = readPlatform(body.platform, 'YouTube');
      const language = readLanguage(body.language);
      const verified = await collectVerifiedSignals(config, { niche, platform });

      if (!providers.text) {
        if (!verified.available) providers.requireText();
        res.json({
          mode: 'verified-only',
          aiAvailable: false,
          summary:
            'Verified public signals were retrieved, but AI analysis is not configured on this server. Review the sources directly.',
          verified,
          hypotheses: [],
          recommendations: [],
          notice:
            'No AI provider is configured. Only retrieved source data is shown; no AI hypotheses were generated.',
          provider: null,
          generatedAt: new Date().toISOString(),
        });
        return;
      }

      let analysis;
      try {
        const parsed = await providers.generateJson({
          task: 'storyfinder-social-trends',
          ...trendsPrompt({ niche, platform, language, verified }),
          maxTokens: 3200,
          temperature: 0.8,
        });
        analysis = normalizeTrends(parsed);
        if (!analysis.summary && !analysis.hypotheses.length && !analysis.recommendations.length) {
          throw new AppError(
            502,
            'invalid_ai_response',
            'The AI response did not contain a usable trend analysis. Please regenerate.',
            { retryable: true },
          );
        }
      } catch (error) {
        if (!verified.available) throw error;
        // Graceful fallback: keep usable retrieved data visible even when the
        // AI analysis fails or the provider is temporarily unavailable.
        const mapped = mapProviderError(error);
        res.json({
          mode: 'verified-only',
          aiAvailable: true,
          aiError: mapped.message,
          summary:
            'Verified public signals were retrieved, but the AI interpretation could not be completed. Review the retrieved sources directly.',
          niche,
          platform,
          language,
          verified,
          hypotheses: [],
          recommendations: [],
          notice: `Verified source data is shown below, but AI analysis failed: ${mapped.message}`,
          provider: providerMeta(providers, 'text'),
          generatedAt: new Date().toISOString(),
        });
        return;
      }
      res.json({
        mode: verified.available ? 'verified+ai' : 'ai-only',
        aiAvailable: true,
        niche,
        platform,
        language,
        verified,
        ...analysis,
        notice: verified.available
          ? 'Verified items came from the listed public APIs. The hypotheses are AI interpretation, not platform-certified trends.'
          : 'No live platform API was available or returned data. Everything below is an AI hypothesis, not verified trend data.',
        provider: providerMeta(providers, 'text'),
        generatedAt: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/optimize',
    limiters.ai,
    textQuota,
    wrap(async (req, res) => {
      const body = req.body || {};
      const platform = readString(body.platform, 'platform', { max: 40, fallback: 'Instagram' });
      if (!VIDEO_PLATFORMS.includes(platform)) {
        throw new AppError(400, 'validation_error', `platform must be one of: ${VIDEO_PLATFORMS.join(', ')}.`);
      }
      const language = readLanguage(body.language);
      const goal = readString(body.goal, 'goal', { max: 300, fallback: 'maximize qualified views and saves' });
      const transcript = readString(body.transcript, 'transcript', { max: 30000 });
      const frames = readFrames(body.frames, {
        maxFrames: config.limits.maxFrames,
        maxBytes: config.limits.maxFrameMb * MB,
      });
      if (!transcript && !frames.length) {
        throw new AppError(
          400,
          'validation_error',
          'Upload a video to sample frames or paste a transcript before optimizing.',
        );
      }
      const parsed = await providers.generateJson({
        task: 'optimize',
        ...optimizePrompt({ platform, language, goal, transcript, frames }),
        images: frames.map((frame) => ({ mime: frame.mime, base64: frame.base64 })),
        maxTokens: 3000,
        temperature: 0.85,
      });
      const pack = normalizeOptimize(parsed);
      res.json({
        ...pack,
        platform,
        language,
        goal,
        framesAnalyzed: frames.length,
        publishing: false,
        publishingNote:
          'VelCapHash does not publish or schedule posts. Copy this pack into your own platform app.',
        basis: 'AI optimization draft based on supplied material',
        provider: providerMeta(providers, 'text'),
        generatedAt: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/thumbnail-generate',
    limiters.image,
    imageQuota,
    upload.single('reference'),
    wrap(async (req, res) => {
      const result = await generateThumbnail({
        fields: req.body || {},
        file: req.file,
        providers,
        config,
      });
      res.json(result);
    }),
  );

  // Backwards-compatible endpoint from the original scaffold.
  router.post(
    '/generate-image',
    limiters.image,
    imageQuota,
    upload.single('reference'),
    wrap(async (req, res) => {
      const fields = req.body || {};
      const result = await generateThumbnail({
        fields: {
          ...fields,
          assetType: fields.assetType || 'YouTube Thumbnail',
          prompt: fields.prompt,
          transparent: fields.transparent,
        },
        file: req.file,
        providers,
        config,
      });
      res.json(result);
    }),
  );

  router.get(
    '/thumbnail-assets',
    wrap(async (req, res) => {
      res.json({
        assets: ASSET_TYPES,
        languages: ['English', 'Telugu', 'Telugu-English', 'Hindi-English'],
        maxUploadMb: config.limits.maxImageUploadMb,
        quality: ['high', 'medium', 'draft'],
        imageProvider: providerMeta(providers, 'image'),
        note: 'Images are centre-cropped to the selected ratio on download.',
      });
    }),
  );

  return router;
}
