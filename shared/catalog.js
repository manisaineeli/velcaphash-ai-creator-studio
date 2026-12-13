export const LANGUAGES = ['English', 'Telugu', 'Telugu-English', 'Hindi-English'];

export const PLATFORMS = ['YouTube', 'Instagram', 'TikTok', 'YouTube Shorts', 'Facebook', 'Reddit'];

export const TONES = [
  'Cinematic',
  'Motivational',
  'Storytelling',
  'Educational',
  'Funny',
  'Devotional',
  'Documentary',
  'Bold creator',
];

export const DURATIONS = ['30 seconds', '45 seconds', '60 seconds', '90 seconds', '3 minutes', '5 minutes'];

export const QUALITY_OPTIONS = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'draft', label: 'Draft' },
];

export const STYLE_OPTIONS = [
  'Cinematic premium',
  'Minimal modern',
  'Photorealistic',
  'Illustrated comic',
  '3D animation',
  'Devotional classic',
  'Bold creator style',
  'Vector logo',
];

export const PALETTE_OPTIONS = [
  'Deep green and gold',
  'Black and electric cyan',
  'Warm saffron and gold',
  'Purple neon',
  'Red and black',
  'Pastel minimal',
  'Use prompt colors',
];

export const ASSET_TYPES = [
  {
    id: 'youtube-thumbnail',
    label: 'YouTube Thumbnail',
    ratio: '16:9',
    target: { width: 1280, height: 720 },
    description: 'High-contrast 1280×720 YouTube thumbnail.',
    logo: false,
  },
  {
    id: 'instagram-reel-cover',
    label: 'Instagram Reel Cover',
    ratio: '9:16',
    target: { width: 1080, height: 1920 },
    description: 'Vertical 1080×1920 Reel cover with UI-safe margins.',
    logo: false,
  },
  {
    id: 'youtube-shorts-cover',
    label: 'YouTube Shorts Cover',
    ratio: '9:16',
    target: { width: 1080, height: 1920 },
    description: 'Vertical 1080×1920 Shorts cover.',
    logo: false,
  },
  {
    id: 'social-square',
    label: 'Square Social Post',
    ratio: '1:1',
    target: { width: 1080, height: 1080 },
    description: 'Square 1080×1080 post or cover photo.',
    logo: false,
  },
  {
    id: 'portrait-post',
    label: 'Portrait Post (4:5)',
    ratio: '4:5',
    target: { width: 1080, height: 1350 },
    description: 'Portrait 1080×1350 feed post.',
    logo: false,
  },
  {
    id: 'youtube-banner',
    label: 'YouTube Channel Banner',
    ratio: '16:9',
    target: { width: 2560, height: 1440 },
    description: 'Channel art with a central safe area.',
    logo: false,
  },
  {
    id: 'facebook-cover',
    label: 'Facebook Cover',
    ratio: '2.63:1',
    target: { width: 1640, height: 624 },
    description: 'Wide 1640×624 Facebook cover photo.',
    logo: false,
  },
  {
    id: 'social-cover',
    label: 'Social Cover Photo',
    ratio: '16:9',
    target: { width: 1920, height: 1080 },
    description: 'General-purpose 1920×1080 cover photo.',
    logo: false,
  },
  {
    id: 'brand-logo',
    label: 'Brand Logo',
    ratio: '1:1',
    target: { width: 1024, height: 1024 },
    description: 'Centered logo or brand mark, optionally transparent.',
    logo: true,
  },
];

export const RATIOS = [
  { value: '16:9', label: '16:9 · Landscape', target: { width: 1600, height: 900 } },
  { value: '9:16', label: '9:16 · Vertical', target: { width: 1080, height: 1920 } },
  { value: '1:1', label: '1:1 · Square', target: { width: 1080, height: 1080 } },
  { value: '4:5', label: '4:5 · Portrait', target: { width: 1080, height: 1350 } },
  { value: '2.63:1', label: '2.63:1 · Facebook cover', target: { width: 1640, height: 624 } },
  { value: '3:2', label: '3:2 · Photo', target: { width: 1500, height: 1000 } },
];

const ASSET_ALIASES = {
  'instagram square post': 'social-square',
  'instagram portrait': 'portrait-post',
  'instagram portrait post': 'portrait-post',
  'square post': 'social-square',
  'facebook cover photo': 'facebook-cover',
  'social media cover': 'social-cover',
  'youtube shorts': 'youtube-shorts-cover',
};

export function findAsset(value) {
  const normalized = String(value || '').trim().toLowerCase();
  const alias = ASSET_ALIASES[normalized];
  const target = alias || normalized;
  return (
    ASSET_TYPES.find((asset) => asset.id === target) ||
    ASSET_TYPES.find((asset) => asset.label.toLowerCase() === normalized) ||
    ASSET_TYPES.find((asset) => asset.id === normalized) ||
    null
  );
}

export function findRatio(value) {
  return RATIOS.find((ratio) => ratio.value === value) || null;
}

export function targetSizeFor(asset, ratio) {
  if (!asset) {
    return findRatio(ratio)?.target || { width: 1024, height: 1024 };
  }
  if (!ratio || ratio === asset.ratio) return asset.target;
  return findRatio(ratio)?.target || asset.target;
}
