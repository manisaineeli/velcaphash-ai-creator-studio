import http from 'node:http';
import { existsSync } from 'node:fs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../config.js';
import { createProviders } from '../ai/index.js';
import { createApp } from '../app.js';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlS8AAAAASUVORK5CYII=';

const FIXTURES = {
  'creator-ideas': {
    ideas: [
      { title: 'The hidden cost of a habit', hook: 'You are paying for this habit twice.', format: 'Short', why: 'Relatable and specific.', keywords: ['habits', 'money'] },
      { title: 'A myth everyone repeats', hook: 'This story is older than you think.', format: 'Reel', why: 'Curiosity with a clear payoff.', keywords: ['mythology'] },
      { title: 'One-minute experiment', hook: 'Try this for sixty seconds.', format: 'Short', why: 'Actionable and easy to film.', keywords: ['experiment'] },
    ],
  },
  'story-generate': {
    title: 'The Habit That Changed Everything',
    hook: 'What if the smallest habit was the one that mattered?',
    summary: 'A short story about a tiny habit with a big payoff.',
    script: 'What if the smallest habit was the one that mattered?\n\nHere is what changed.',
    scenes: [
      { time: '0-3s', visual: 'Close-up of a notebook', narration: 'What if the smallest habit mattered?' },
      { time: '3-15s', visual: 'Morning routine', narration: 'Here is what changed.' },
    ],
    narration: 'What if the smallest habit mattered? Here is what changed.',
    cta: 'Save this and try it tomorrow.',
    hashtags: ['#habits', '#creators'],
    seo: { title: 'The habit that changed everything', description: 'A practical story about small habits.' },
    thumbnailText: 'SMALL HABIT, BIG SHIFT',
  },
  'storyfinder-topics': {
    topics: [
      { title: 'Why small budgets win', angle: 'Contrarian take', audiencePromise: 'A simpler plan', keywords: ['budget'] },
      { title: 'The myth of motivation', angle: 'Myth-busting', audiencePromise: 'A better system', keywords: ['motivation'] },
      { title: 'A 7-day reset', angle: 'Challenge', audiencePromise: 'A repeatable routine', keywords: ['reset'] },
    ],
  },
  'storyfinder-ideas': {
    ideas: [
      { title: 'The ₹100 experiment', hook: 'I tried this with ₹100.', format: 'Short', angle: 'Experiment', why: 'Specific constraint.' },
      { title: 'A story from my grandfather', hook: 'He never told me this part.', format: 'Story', angle: 'Personal story', why: 'Emotional hook.' },
      { title: 'Three myths, one truth', hook: 'Two of these will surprise you.', format: 'List', angle: 'Myth-busting', why: 'Clear payoff.' },
    ],
  },
  'storyfinder-social-trends': {
    summary: 'The niche rewards specific story-led formats, but there is no verified live data in this test.',
    hypotheses: [
      { title: 'Short story-led explainers', why: 'Specific stories create retention.', format: 'Reel', signalBasis: 'no live signal — informed hypothesis' },
      { title: 'Myth-busting carousels', why: 'Saveable format.', format: 'Carousel', signalBasis: 'no live signal — informed hypothesis' },
    ],
    recommendations: [
      { action: 'Publish one story-led short', detail: 'Open with a specific moment.', platform: 'YouTube' },
      { action: 'Test a carousel', detail: 'Use three myths.', platform: 'Instagram' },
    ],
  },
  optimize: {
    hooks: [
      'The one edit, the one setting, that fixed my retention',
      'Stop posting before you do this',
      'This took me 30 seconds',
    ],
    caption: 'A practical reel about retention.',
    hashtags: ['#reels', '#creators', '#editing'],
    keywords: ['reel retention', 'video editing'],
    cta: 'Save this for your next edit.',
    postPreview: 'A practical reel about retention.\n\n#reels #creators #editing',
    postingNotes: ['Cut the first pause.', 'Verify the claim on screen.'],
    visualRead: 'The frames show a person speaking to the camera.',
  },
  'thumbnail-copy': {
    headline: 'SMALL HABIT, BIG SHIFT',
    subtext: 'Start today',
    visualPrompt: 'A creator in warm morning light holding a notebook.',
  },
};

const state = {
  mode: 'normal',
  chatCalls: 0,
  imageCalls: 0,
  tasks: [],
  lastBody: null,
  lastAuth: null,
};

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const mockServer = http.createServer(async (req, res) => {
  const body = await readBody(req);
  state.lastAuth = req.headers.authorization || null;
  const isChat = req.url.endsWith('/chat/completions');
  if (isChat) state.chatCalls += 1;

  if (state.mode === '401') {
    sendJson(res, 401, { error: { code: 'invalid_api_key', message: 'Incorrect API key provided: sk-test-secret-value' } });
    return;
  }
  if (state.mode === 'quota') {
    sendJson(res, 429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota.' } });
    return;
  }
  if (state.mode === '500') {
    sendJson(res, 500, { error: { code: 'server_error', message: 'Temporary upstream failure.' } });
    return;
  }

  if (req.url.endsWith('/chat/completions')) {
    try {
      const parsed = JSON.parse(body.toString('utf8'));
      state.lastBody = parsed;
      const system = String(parsed.messages?.[0]?.content || '');
      const task = /TASK:\s*([a-z0-9-]+)/i.exec(system)?.[1];
      state.tasks.push(task);
      const fixture = FIXTURES[task];
      if (!fixture) {
        sendJson(res, 400, { error: { code: 'unknown_task', message: `No fixture for ${task}` } });
        return;
      }
      sendJson(res, 200, {
        choices: [{ message: { content: JSON.stringify(fixture) }, finish_reason: 'stop' }],
      });
    } catch (error) {
      sendJson(res, 400, { error: { code: 'bad_json', message: error.message } });
    }
    return;
  }

  if (req.url.endsWith('/images/generations') || req.url.endsWith('/images/edits')) {
    state.imageCalls += 1;
    sendJson(res, 200, { data: [{ b64_json: PNG_BASE64 }] });
    return;
  }

  sendJson(res, 404, { error: { message: 'Not found' } });
});

let mockBase = '';
let mainServer;
let mainBase;
let mainApp;

function makeConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    // These are the pre-account API tests: run as the single local account
    // against an in-memory database. server/test/auth.test.js covers the
    // signed-in multi-user flows.
    AUTH_REQUIRED: '0',
    DATABASE_FILE: ':memory:',
    OPENAI_API_KEY: 'test-key',
    OPENAI_BASE_URL: `${mockBase}/v1`,
    TEXT_PROVIDER: 'openai',
    IMAGE_PROVIDER: 'openai',
    AI_MAX_RETRIES: '0',
    GENERAL_RATE_MAX: '10000',
    AI_RATE_MAX: '10000',
    IMAGE_RATE_MAX: '10000',
    REDDIT_PUBLIC_FALLBACK: '0',
    ALLOWED_ORIGINS: 'https://allowed.example',
    ...overrides,
  });
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function startTestApp(overrides = {}) {
  const config = makeConfig(overrides);
  const providers = createProviders(config);
  const app = createApp({ config, providers });
  const instance = await listen(app);
  return { ...instance, app, config, providers };
}

async function stopTestApp(instance) {
  await new Promise((resolve) => instance.server.close(resolve));
  try {
    instance.app?.locals?.db?.close();
  } catch {
    // Already closed.
  }
}

async function request(base, path, options = {}) {
  const response = await fetch(`${base}${path}`, options);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { response, data };
}

async function postJson(base, path, body) {
  return request(base, path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

before(async () => {
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  mockBase = `http://127.0.0.1:${mockServer.address().port}`;
  const instance = await startTestApp();
  mainServer = instance.server;
  mainBase = instance.base;
  mainApp = instance;
});

after(async () => {
  await stopTestApp(mainApp);
  await new Promise((resolve) => mockServer.close(resolve));
});

test('health and status expose configuration without secrets', async () => {
  const health = await request(mainBase, '/api/health');
  assert.equal(health.response.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.ai.textConfigured, true);

  const status = await request(mainBase, '/api/status');
  assert.equal(status.response.status, 200);
  assert.equal(status.data.ai.text.name, 'openai');
  assert.equal(status.data.ai.image.name, 'openai');
  assert.equal(status.data.capabilities.publishing, false);
  assert.equal(status.data.capabilities.languages.length, 4);
  const serialized = JSON.stringify(status.data);
  assert.equal(serialized.includes('test-key'), false);
  assert.equal(serialized.includes('sk-'), false);
});

test('creator ideas returns normalized ideas with a hypothesis label', async () => {
  const { response, data } = await postJson(mainBase, '/api/creator-ideas', {
    niche: 'mythology storytelling',
    platform: 'YouTube',
    language: 'English',
    count: 3,
  });
  assert.equal(response.status, 200);
  assert.equal(data.ideas.length, 3);
  assert.equal(data.provider.name, 'openai');
  assert.match(data.basis, /hypotheses/i);
  assert.ok(data.ideas[0].id);
});

test('validation rejects missing niche before calling AI', async () => {
  const beforeCalls = state.chatCalls;
  const { response, data } = await postJson(mainBase, '/api/creator-ideas', { platform: 'YouTube' });
  assert.equal(response.status, 400);
  assert.equal(data.code, 'validation_error');
  assert.equal(state.chatCalls, beforeCalls);
});

test('story generation returns script, scenes, narration, CTA and hashtags', async () => {
  const { response, data } = await postJson(mainBase, '/api/story-generate', {
    idea: 'A small habit with a big payoff',
    language: 'Telugu-English',
    tone: 'Storytelling',
    duration: '60 seconds',
    platform: 'YouTube',
  });
  assert.equal(response.status, 200);
  assert.equal(data.script.scenes.length, 2);
  assert.ok(data.script.script.length > 10);
  assert.ok(data.script.narration.length > 10);
  assert.ok(data.script.cta.length > 5);
  assert.ok(data.script.hashtags.every((tag) => tag.startsWith('#')));
  assert.equal(data.script.hashtags[0], '#habits');
  assert.equal(data.language, 'Telugu-English');
});

test('topic finder returns eight-capable normalized topics', async () => {
  const { response, data } = await postJson(mainBase, '/api/storyfinder-topics', {
    niche: 'personal finance',
    language: 'English',
    count: 8,
  });
  assert.equal(response.status, 200);
  assert.equal(data.topics.length, 3);
  assert.equal(data.requestedCount, 8);
  assert.ok(data.topics[0].audiencePromise);
});

test('ideas lab returns normalized ideas', async () => {
  const { response, data } = await postJson(mainBase, '/api/storyfinder-ideas', {
    niche: 'fitness',
    language: 'Hindi-English',
    count: 10,
  });
  assert.equal(response.status, 200);
  assert.equal(data.ideas.length, 3);
  assert.equal(data.language, 'Hindi-English');
});

test('social trends separates unavailable verified data from AI hypotheses', async () => {
  const { response, data } = await postJson(mainBase, '/api/storyfinder-social-trends', {
    niche: 'mythology',
    platform: 'YouTube',
    language: 'English',
  });
  assert.equal(response.status, 200);
  assert.equal(data.mode, 'ai-only');
  assert.equal(data.verified.available, false);
  assert.equal(data.verified.items.length, 0);
  assert.ok(data.verified.sources.some((source) => source.name === 'YouTube Data API v3'));
  assert.equal(data.hypotheses.length, 2);
  assert.ok(data.hypotheses.every((item) => item.confidence === 'speculative'));
  assert.match(data.notice, /hypothesis|hypotheses/i);
});

test('reel optimizer works with a transcript and refuses empty or invalid input', async () => {
  const ok = await postJson(mainBase, '/api/optimize', {
    platform: 'Instagram',
    language: 'English',
    goal: 'Get saves and shares',
    transcript: 'This is the spoken content of the reel.',
  });
  assert.equal(ok.response.status, 200);
  assert.equal(ok.data.hooks.length, 3);
  assert.equal(ok.data.hooks[0], 'The one edit, the one setting, that fixed my retention');
  assert.equal(ok.data.publishing, false);
  assert.match(ok.data.publishingNote, /does not publish/i);

  const empty = await postJson(mainBase, '/api/optimize', {
    platform: 'Instagram',
    language: 'English',
  });
  assert.equal(empty.response.status, 400);
  assert.equal(empty.data.code, 'validation_error');

  const badFrame = await postJson(mainBase, '/api/optimize', {
    platform: 'Instagram',
    language: 'English',
    frames: [{ mime: 'image/png', data: 'not-a-real-image' }],
  });
  assert.equal(badFrame.response.status, 415);
  assert.equal(badFrame.data.code, 'invalid_image_data');
});

test('reel optimizer accepts valid sampled frame payloads', async () => {
  const { response, data } = await postJson(mainBase, '/api/optimize', {
    platform: 'Instagram',
    language: 'English',
    frames: [{ mime: 'image/png', data: PNG_BASE64, atSeconds: 4.2 }],
  });
  assert.equal(response.status, 200);
  assert.equal(data.framesAnalyzed, 1);
});

test('thumbnail generation returns a real image payload and exact target size', async () => {
  const { response, data } = await postJson(mainBase, '/api/thumbnail-generate', {
    assetType: 'youtube-thumbnail',
    ratio: '16:9',
    brand: 'VelCapHash',
    headline: 'MAKE IT COUNT',
    script: 'A script about making every video count.',
    prompt: 'cinematic forest light',
    quality: 'high',
  });
  assert.equal(response.status, 200);
  assert.equal(data.mimeType, 'image/png');
  assert.ok(data.image.length > 20);
  assert.equal(data.ratio, '16:9');
  assert.deepEqual(data.targetSize, { width: 1280, height: 720 });
  assert.equal(data.assetType, 'YouTube Thumbnail');
  assert.equal(data.provider, 'openai');
});

test('thumbnail auto-headline uses the text provider and still generates an image', async () => {
  const beforeChat = state.chatCalls;
  const beforeImages = state.imageCalls;
  const { response, data } = await postJson(mainBase, '/api/thumbnail-generate', {
    assetType: 'instagram-reel-cover',
    ratio: '9:16',
    brand: 'VelCapHash',
    script: 'A video about a small habit that changed everything.',
    autoHeadline: 'true',
    quality: 'draft',
  });
  assert.equal(response.status, 200);
  assert.equal(data.copySource, 'ai');
  assert.equal(data.headline, 'SMALL HABIT, BIG SHIFT');
  assert.equal(state.chatCalls, beforeChat + 1);
  assert.equal(state.imageCalls, beforeImages + 1);
});

test('brand logo supports transparency and rejects an invalid ratio', async () => {
  const logo = await postJson(mainBase, '/api/thumbnail-generate', {
    assetType: 'brand-logo',
    ratio: '1:1',
    brand: 'VelCapHash',
    transparent: 'true',
  });
  assert.equal(logo.response.status, 200);
  assert.equal(logo.data.transparent, true);
  assert.deepEqual(logo.data.targetSize, { width: 1024, height: 1024 });

  const invalid = await postJson(mainBase, '/api/thumbnail-generate', {
    assetType: 'brand-logo',
    ratio: '7:3',
    brand: 'VelCapHash',
  });
  assert.equal(invalid.response.status, 400);
  assert.equal(invalid.data.code, 'validation_error');
});

test('legacy generate-image endpoint still works with old asset labels', async () => {
  const { response, data } = await postJson(mainBase, '/api/generate-image', {
    assetType: 'Instagram Square Post',
    brand: 'VelCapHash',
    headline: 'CREATE',
    prompt: 'premium gold and green',
  });
  assert.equal(response.status, 200);
  assert.equal(data.ratio, '1:1');
  assert.equal(data.assetId, 'social-square');
});

test('CORS rejects unknown origins and allows configured origins', async () => {
  const blocked = await request(mainBase, '/api/health', {
    headers: { origin: 'https://evil.example' },
  });
  assert.equal(blocked.response.status, 403);
  assert.equal(blocked.data.code, 'origin_not_allowed');

  const allowed = await request(mainBase, '/api/health', {
    headers: { origin: 'https://allowed.example' },
  });
  assert.equal(allowed.response.status, 200);
  assert.equal(allowed.response.headers.get('access-control-allow-origin'), 'https://allowed.example');
});

test('CORS allows same-origin browser POSTs and preflight requests', async () => {
  const same = await request(mainBase, '/api/health', {
    headers: { origin: mainBase },
  });
  assert.equal(same.response.status, 200);
  assert.equal(same.response.headers.get('access-control-allow-origin'), mainBase);

  const preflight = await request(mainBase, '/api/creator-ideas', {
    method: 'OPTIONS',
    headers: {
      origin: mainBase,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  });
  assert.equal(preflight.response.status, 204);
  assert.equal(preflight.response.headers.get('access-control-allow-origin'), mainBase);
  assert.match(preflight.response.headers.get('access-control-allow-methods') || '', /POST/);
});

test('ALLOWED_ORIGINS strips paths and trailing slashes', () => {
  const config = makeConfig({
    ALLOWED_ORIGINS: 'https://allowed.example/app/, https://second.example/',
  });
  assert.deepEqual(config.allowedOrigins, ['https://allowed.example', 'https://second.example']);
});

test('rate limiting returns a clear 429 after the configured AI limit', async () => {
  const limited = await startTestApp({ AI_RATE_MAX: '2' });
  try {
    const payload = { niche: 'mythology', language: 'English', count: 3 };
    const first = await postJson(limited.base, '/api/creator-ideas', payload);
    const second = await postJson(limited.base, '/api/creator-ideas', payload);
    const third = await postJson(limited.base, '/api/creator-ideas', payload);
    assert.equal(first.response.status, 200);
    assert.equal(second.response.status, 200);
    assert.equal(third.response.status, 429);
    assert.equal(third.data.code, 'rate_limited');
    assert.ok(Number(third.data.retryAfter) > 0);
  } finally {
    await stopTestApp(limited);
  }
});

test('invalid provider keys map to a safe 502 message', async () => {
  state.mode = '401';
  const app = await startTestApp();
  try {
    const { response, data } = await postJson(app.base, '/api/creator-ideas', {
      niche: 'mythology',
      language: 'English',
      count: 3,
    });
    assert.equal(response.status, 502);
    assert.equal(data.code, 'invalid_provider_key');
    assert.equal(JSON.stringify(data).includes('sk-test-secret'), false);
  } finally {
    state.mode = 'normal';
    await stopTestApp(app);
  }
});

test('quota exhaustion is not retried', async () => {
  state.mode = 'quota';
  state.chatCalls = 0;
  const app = await startTestApp({ AI_MAX_RETRIES: '2' });
  try {
    const { response, data } = await postJson(app.base, '/api/creator-ideas', {
      niche: 'mythology',
      language: 'English',
      count: 3,
    });
    assert.equal(response.status, 429);
    assert.equal(data.code, 'quota_exhausted');
    assert.equal(state.chatCalls, 1);
  } finally {
    state.mode = 'normal';
    await stopTestApp(app);
  }
});

test('transient 5xx errors are retried and then reported clearly', async () => {
  state.mode = '500';
  state.chatCalls = 0;
  const app = await startTestApp({ AI_MAX_RETRIES: '1' });
  try {
    const { response, data } = await postJson(app.base, '/api/creator-ideas', {
      niche: 'mythology',
      language: 'English',
      count: 3,
    });
    assert.equal(response.status, 502);
    assert.equal(data.code, 'provider_unavailable');
    assert.equal(state.chatCalls, 2);
  } finally {
    state.mode = 'normal';
    await stopTestApp(app);
  }
});

test('built frontend is served when client/dist exists', async (t) => {
  if (!existsSync(new URL('../../client/dist/index.html', import.meta.url))) {
    t.skip('Run npm run build first to test static serving.');
    return;
  }
  const { response, data } = await request(mainBase, '/');
  assert.equal(response.status, 200);
  assert.match(String(data), /VelCapHash/);
});
