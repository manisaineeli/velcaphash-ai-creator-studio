import { findAsset, targetSizeFor } from '../shared/catalog.js';

const LANGUAGE_RULES = {
  English: 'Write every user-facing value in clear, natural English.',
  Telugu:
    'Write every user-facing value in natural Telugu script (తెలుగు). Keep widely used platform names and technical terms in English.',
  'Telugu-English':
    'Write every user-facing value in natural Telugu-English code-mixing — Telugu words in Telugu script with common English creator terms — the way Telugu creators actually speak.',
  'Hindi-English':
    'Write every user-facing value in natural Hindi-English code-mixing — Hindi in Devanagari with common English creator terms — the way Indian creators actually speak.',
};

export function languageInstruction(language) {
  return LANGUAGE_RULES[language] || LANGUAGE_RULES.English;
}

const SHARED_SYSTEM = `You are the senior content strategist inside VelCapHash AI Creator Growth Studio, a premium creator-growth tool for Indian and global video creators.
You are honest about uncertainty. AI output is a hypothesis or a draft, never verified live platform data. Never invent view counts, follower numbers, dates, URLs, quotes or "trending now" claims. If verified data is supplied, use only that data and cite its source; otherwise describe ideas as hypotheses.
Keep advice practical, specific and free of filler. Follow the requested output language exactly. JSON keys stay in English.`;

export function creatorIdeasPrompt({ niche, platform, audience, language, count }) {
  return {
    basis: 'AI-generated ideas (not verified trend data)',
    system: `${SHARED_SYSTEM}
You are generating original content ideas for one niche. You are NOT browsing the internet and you do NOT know today's live trends. Do not claim that an idea is trending.`,
    user: `Niche: ${niche}
Primary platform: ${platform}
Audience: ${audience || 'general viewers interested in this niche'}
Language: ${language}
${languageInstruction(language)}

Generate exactly ${count} distinct, original content ideas. Each idea must be specific enough to film this week, with a strong hook and a clear payoff. Avoid generic topics, clickbait promises and duplicate angles.

Return this JSON shape:
{
  "ideas": [
    {
      "title": "specific working title",
      "hook": "the first spoken line or on-screen hook",
      "format": "Short / Reel / long-form / carousel / live",
      "why": "why this could work for this audience (a hypothesis)",
      "keywords": ["3 to 6 search keywords"]
    }
  ]
}`,
  };
}

export function storyPrompt({ idea, language, tone, duration, platform, extraContext }) {
  return {
    basis: 'AI-written draft script',
    system: `${SHARED_SYSTEM}
You are a scriptwriter and story editor. Write a production-ready script with a strong hook, escalating value, and a natural call to action. Do not pad the script with generic filler. The narration must sound spoken, not like an essay.`,
    user: `Content idea / topic: ${idea}
Platform: ${platform}
Target duration: ${duration}
Tone: ${tone}
Language: ${language}
${extraContext ? `Additional direction: ${extraContext}` : ''}
${languageInstruction(language)}

Build the script around one clear promise. The first 3 seconds must earn attention. Every scene needs a concrete visual and narration that fits the target duration. Include a CTA that is honest and relevant (subscribe, save, comment, follow) and do not promise results you cannot guarantee.

Return this JSON shape:
{
  "title": "video title",
  "hook": "opening hook, 1-2 sentences",
  "summary": "one-sentence summary",
  "script": "the complete spoken script as one readable text block",
  "scenes": [
    { "time": "0-3s", "visual": "what the viewer sees", "narration": "what is spoken" }
  ],
  "narration": "clean narration-only version without scene labels",
  "cta": "the closing call to action",
  "hashtags": ["8 to 15 relevant hashtags without spaces, each starting with #"],
  "seo": { "title": "search-friendly title", "description": "2-3 sentence description" },
  "thumbnailText": "2-6 punchy words for a thumbnail, no quotes"
}`,
  };
}

export function topicsPrompt({ niche, audience, language, count }) {
  return {
    basis: 'AI-generated topic suggestions',
    system: `${SHARED_SYSTEM}
You are a research editor creating topic options, not verified trend reports.`,
    user: `Niche: ${niche}
Audience: ${audience || 'general viewers in this niche'}
Language: ${language}
${languageInstruction(language)}

Suggest exactly ${count} niche-specific topic ideas that are useful, searchable and distinct. For each, explain the angle and the audience promise. Do not claim any topic is trending.

Return this JSON shape:
{
  "topics": [
    {
      "title": "topic title",
      "angle": "the specific angle or contrarian point of view",
      "audiencePromise": "what the viewer gets by watching",
      "keywords": ["3 to 6 search keywords"]
    }
  ]
}`,
  };
}

export function ideasLabPrompt({ niche, topic, language, count }) {
  return {
    basis: 'AI-generated content ideas',
    system: `${SHARED_SYSTEM}
You are an idea generator. Originality matters more than volume.`,
    user: `Niche: ${niche}
Topic focus: ${topic || 'anything useful inside this niche'}
Language: ${language}
${languageInstruction(language)}

Generate exactly ${count} original, filmable content ideas. Vary the format (story, list, experiment, reaction, tutorial, myth-busting, interview, challenge). Each idea needs a distinct hook and a reason it fits the niche. Do not present them as verified trends.

Return this JSON shape:
{
  "ideas": [
    {
      "title": "idea title",
      "hook": "opening line",
      "format": "format",
      "angle": "the unique angle",
      "why": "why it can work (hypothesis)"
    }
  ]
}`,
  };
}

export function trendsPrompt({ niche, platform, language, verified }) {
  const hasVerified = Boolean(verified?.items?.length);
  const verifiedBlock = hasVerified
    ? `VERIFIED DATA RETRIEVED FROM APIs (this is the ONLY live data you may reference):
${JSON.stringify(verified.items.slice(0, 20), null, 2)}

Sources: ${JSON.stringify(verified.sources)}`
    : `NO VERIFIED LIVE DATA WAS RETRIEVED. You must not claim or imply that any trend is currently happening on ${platform}. Frame everything as hypotheses based on the niche.`;

  return {
    basis: hasVerified ? 'Verified API signals + AI analysis' : 'AI hypotheses only',
    system: `${SHARED_SYSTEM}
You are a trend analyst. Your job is to separate evidence from speculation. You must not turn a hypothesis into a fact. Do not invent engagement metrics, URLs or source names.`,
    user: `Niche: ${niche}
Platform: ${platform}
Language: ${language}
${languageInstruction(language)}

${verifiedBlock}

Analyze what could work for this niche and platform. Hypotheses are allowed, but label them as speculative in the content and ground them in the verified data when it exists. Recommendations must be concrete actions the creator can take this week.

Return this JSON shape:
{
  "summary": "2-3 sentence honest overview of the opportunity",
  "hypotheses": [
    {
      "title": "trend or content hypothesis",
      "why": "reasoning for this niche",
      "format": "suggested format",
      "signalBasis": "which verified signal inspired this, or 'no live signal — informed hypothesis'"
    }
  ],
  "recommendations": [
    { "action": "short action", "detail": "how to execute it", "platform": "${platform}" }
  ]
}`,
  };
}

export function optimizePrompt({ platform, language, goal, transcript, frames }) {
  const frameNote = frames.length
    ? `The user supplied ${frames.length} sampled video frame(s).${frames
        .map((frame, index) => ` Frame ${index + 1}${frame.atSeconds !== null ? ` at ${frame.atSeconds}s` : ''}.`)
        .join('')} Use them only for visual observations; do not invent dialogue that is not in the transcript.`
    : 'No video frames were supplied. Work only from the transcript.';
  return {
    basis: 'AI optimization draft',
    system: `${SHARED_SYSTEM}
You are a short-form video editor and growth strategist. You cannot publish, schedule or access platform analytics. Do not claim that a post was published or that a prediction is guaranteed.`,
    user: `Platform: ${platform}
Language: ${language}
Goal: ${goal || 'maximize qualified views and saves'}
${frameNote}

${transcript ? `Transcript / spoken content:\n"""${transcript}"""` : 'No transcript was provided. Base the caption only on observable visuals and clearly say when context is missing.'}

Create a complete optimization pack. Hooks must be usable as the first spoken line or opening text. Captions must be ready to paste. Hashtags should be relevant, not a wall of generic tags.

Return this JSON shape:
{
  "hooks": ["3-5 alternative hooks"],
  "caption": "ready-to-post caption",
  "hashtags": ["10-15 hashtags, each starting with #"],
  "keywords": ["8-12 search terms"],
  "cta": "one natural call to action",
  "postPreview": "the full preview: caption, line breaks and hashtags",
  "postingNotes": ["3-6 practical notes about pacing, on-screen text or what to verify"],
  "visualRead": "what the frames show, or 'No frames supplied'"
}`,
  };
}

export function thumbnailCopyPrompt({ script, assetType, language }) {
  return {
    basis: 'AI-generated thumbnail copy',
    system: `${SHARED_SYSTEM}
You write extremely short, high-contrast thumbnail copy. Thumbnail text is not a sentence.`,
    user: `Asset type: ${assetType}
Language: ${language}
${languageInstruction(language)}

Script / content:
"""${script}"""

Create thumbnail copy that creates curiosity without lying about the content.
- headline: 2-6 words, ideally under 42 characters, no quotation marks, no emoji.
- subtext: optional 1-4 words, or an empty string.
- visualPrompt: one vivid sentence describing the main subject, setting and focal point.

Return this JSON shape:
{ "headline": "", "subtext": "", "visualPrompt": "" }`,
  };
}

function assetComposition(asset) {
  switch (asset.id) {
    case 'youtube-thumbnail':
      return 'YouTube thumbnail composition: one dominant subject occupying the right or centre-right, bold headline in the left third, exaggerated but clear focal point, strong rim light, readable at 320px wide, keep a 5% safe margin.';
    case 'instagram-reel-cover':
    case 'youtube-shorts-cover':
      return 'Vertical cover composition: subject centred in the middle 60% of the frame, critical text inside the middle safe zone, leave the top 12% and bottom 18% visually quiet for platform UI overlays.';
    case 'youtube-banner':
      return 'Ultra-wide channel banner: all critical branding and text inside the central 50% safe area because television and mobile crops vary. Extend the background art across the full width.';
    case 'facebook-cover':
      return 'Wide Facebook cover: focal point and text in the central area; keep edges free of important details because profile UI can overlap.';
    case 'social-cover':
      return 'Social cover photo: cinematic, premium, centred focal point, uncluttered composition that survives centre-cropping.';
    case 'brand-logo':
      return 'Logo design: one distinctive symbol plus the exact brand wordmark, flat vector-clean shapes, strong silhouette, balanced negative space, centred lockup, no photographic scene, no device mockup, no background props, legible at 32px.';
    default:
      return 'Social graphic composition: strong focal point, mobile-first hierarchy, bold and uncluttered.';
  }
}

export function thumbnailImagePrompt({
  asset,
  ratio,
  brand,
  headline,
  subtext,
  script,
  brief,
  style,
  palette,
  transparent,
  referenceAttached,
}) {
  const target = targetSizeFor(asset, ratio);
  const suppliedText = [
    brand ? { kind: asset.logo ? 'brand wordmark' : 'brand name', text: brand } : null,
    headline ? { kind: asset.logo ? 'tagline' : 'headline', text: headline } : null,
    subtext ? { kind: 'subtext', text: subtext } : null,
  ].filter(Boolean);
  const exactText = suppliedText
    .map((item) => `the ${item.kind} "${item.text}"`)
    .join(', ');
  const lines = [
    `Create a finished, production-ready ${asset.label} at ${ratio} aspect ratio. Final crop target: ${target.width}×${target.height}px.`,
    assetComposition(asset),
    `Visual style: ${style}. Color palette: ${palette}. Premium, professional finish.`,
    brand
      ? `Use this exact brand name with correct spelling wherever branding appears: "${brand}".`
      : 'Do not invent a brand name or logo.',
    exactText
      ? `Render ONLY these exact supplied words, spelled character-for-character: ${exactText}. No other words, no gibberish, no fake letters, no lorem ipsum. Use bold, highly legible display typography with strong contrast and clean safe margins.`
      : 'Do not render any text overlays, captions, letters, numbers or wordmarks.',
    script
      ? `Content context for an accurate visual (do not render this as body text): ${script.slice(0, 1200)}`
      : '',
    brief ? `Creative brief: ${brief.slice(0, 1200)}` : '',
    referenceAttached
      ? 'A reference image is attached. Use its subject, framing and mood as visual guidance, but create an original finished graphic rather than copying it literally.'
      : '',
    asset.logo
      ? transparent
        ? 'Output a transparent-background PNG with a clean isolated logo mark.'
        : 'Use a clean, simple, uncluttered background that supports the logo.'
      : 'No mockups, no device frames, no platform UI, no watermarks, no signatures, no extra logos.',
    'Deliver one polished image that matches the requested asset type and aspect ratio.',
  ];
  return lines.filter(Boolean).join('\n');
}
