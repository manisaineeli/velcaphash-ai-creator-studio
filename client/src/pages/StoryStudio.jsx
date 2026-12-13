import { useEffect, useState } from 'react';
import { useStudio } from '../lib/context.js';
import { api, errorMessage } from '../lib/api.js';
import { DURATIONS, LANGUAGES, PLATFORMS, TONES } from '../../../shared/catalog.js';
import { downloadBlob, safeFileName } from '../lib/media.js';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorBanner,
  Icon,
  LoadingPanel,
  Notice,
  ProviderLine,
  SectionHeader,
  Tabs,
  TagList,
} from '../components/ui.jsx';

const TABS = [
  { id: 'script', label: 'Script Studio', icon: 'text' },
  { id: 'topics', label: 'Topic Finder', icon: 'search' },
  { id: 'ideas', label: 'Ideas Lab', icon: 'spark' },
  { id: 'trends', label: 'Social Trends', icon: 'layers' },
];

function storyToText(story) {
  return [
    story.title ? `TITLE: ${story.title}` : '',
    story.hook ? `HOOK:\n${story.hook}` : '',
    story.summary ? `SUMMARY:\n${story.summary}` : '',
    story.scenes?.length
      ? `SCENES:\n${story.scenes
          .map((scene) => `[${scene.time}]\nVisual: ${scene.visual}\nNarration: ${scene.narration}`)
          .join('\n\n')}`
      : '',
    story.script ? `SCRIPT:\n${story.script}` : '',
    story.narration && story.narration !== story.script ? `NARRATION:\n${story.narration}` : '',
    story.cta ? `CTA:\n${story.cta}` : '',
    story.hashtags?.length ? `HASHTAGS:\n${story.hashtags.join(' ')}` : '',
    story.seo ? `SEO TITLE: ${story.seo.title}\nSEO DESCRIPTION: ${story.seo.description}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function topicToText(topic) {
  return [
    `Topic: ${topic.title}`,
    topic.angle ? `Angle: ${topic.angle}` : '',
    topic.audiencePromise ? `Audience promise: ${topic.audiencePromise}` : '',
    topic.keywords?.length ? `Keywords: ${topic.keywords.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function ideaToText(idea) {
  return [
    `Idea: ${idea.title}`,
    idea.hook ? `Hook: ${idea.hook}` : '',
    idea.format ? `Format: ${idea.format}` : '',
    idea.angle ? `Angle: ${idea.angle}` : '',
    idea.why ? `Why: ${idea.why}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function ScriptStudio({ seed, onSeedConsumed }) {
  const { notify, saveIdea, recordStat, status } = useStudio();
  const [form, setForm] = useState({
    idea: '',
    language: 'English',
    tone: 'Storytelling',
    duration: '60 seconds',
    platform: 'YouTube',
    context: '',
  });
  const [result, setResult] = useState(null);
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [seededTitle, setSeededTitle] = useState('');

  useEffect(() => {
    if (!seed?.idea) return;
    setForm((current) => ({ ...current, idea: seed.idea }));
    setSeededTitle(seed.title || seed.source || 'Idea Vault');
    setResult(null);
    onSeedConsumed?.();
  }, [seed, onSeedConsumed]);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function generate(event) {
    event?.preventDefault();
    if (!form.idea.trim()) {
      setError('Add the idea, topic or rough story first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.storyGenerate({ ...form, idea: form.idea.trim() });
      setResult(data.script);
      setMeta(data);
      recordStat('scriptsGenerated');
      notify('Script draft generated');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function saveScript() {
    if (!result) return;
    saveIdea({
      type: 'script',
      title: result.title || form.idea.slice(0, 80),
      summary: result.hook || result.summary,
      body: storyToText(result),
      payload: result,
      source: 'Script Studio',
    });
  }

  function downloadScript() {
    if (!result) return;
    const blob = new Blob([storyToText(result)], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `${safeFileName(result.title || 'velcaphash-script', 'velcaphash-script')}.txt`);
  }

  return (
    <div className="studio-split">
      <Card className="form-card">
        <form onSubmit={generate}>
          <div className="card-heading">
            <div>
              <div className="eyebrow">SCRIPT STUDIO</div>
              <h2>Turn the idea into a script</h2>
            </div>
            <Icon name="text" size={20} className="heading-icon" />
          </div>
          {seededTitle ? (
            <div className="seed-chip">
              <Icon name="bookmark" size={14} />
              Loaded from {seededTitle}
            </div>
          ) : null}
          <label className="field">
            <span>Idea, topic or rough story <em>*</em></span>
            <textarea
              rows={5}
              value={form.idea}
              onChange={(event) => update('idea', event.target.value)}
              placeholder="Example: The one habit that changed how I read mythology — and why most people miss it."
              maxLength={5000}
            />
          </label>
          <div className="two-col">
            <label className="field">
              <span>Language</span>
              <select value={form.language} onChange={(event) => update('language', event.target.value)}>
                {LANGUAGES.map((language) => (
                  <option key={language}>{language}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Platform</span>
              <select value={form.platform} onChange={(event) => update('platform', event.target.value)}>
                {PLATFORMS.map((platform) => (
                  <option key={platform}>{platform}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="two-col">
            <label className="field">
              <span>Tone</span>
              <select value={form.tone} onChange={(event) => update('tone', event.target.value)}>
                {TONES.map((tone) => (
                  <option key={tone}>{tone}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Target duration</span>
              <select value={form.duration} onChange={(event) => update('duration', event.target.value)}>
                {DURATIONS.map((duration) => (
                  <option key={duration}>{duration}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Extra direction <small>optional</small></span>
            <textarea
              rows={3}
              value={form.context}
              onChange={(event) => update('context', event.target.value)}
              placeholder="e.g. open on a temple at dawn, keep the language simple, include a personal story"
              maxLength={2000}
            />
          </label>
          <ErrorBanner message={error} onDismiss={() => setError('')} />
          <Button type="submit" icon="spark" loading={busy} full>
            {result ? 'Regenerate script' : 'Generate script'}
          </Button>
          <p className="fine-print">
            This produces a draft with scenes, narration and a CTA. Review facts and claims before
            recording.{status && !status.ai?.text?.configured ? ' Text AI is not configured yet.' : ''}
          </p>
        </form>
      </Card>

      <div className="result-column" aria-live="polite">
        {busy ? (
          <LoadingPanel
            title="Writing your script…"
            description="Building a hook, scene-by-scene direction, narration, CTA and SEO fields."
          />
        ) : result ? (
          <Card className="script-result">
            <div className="script-head">
              <div>
                <div className="eyebrow">AI-WRITTEN DRAFT</div>
                <h2>{result.title || 'Untitled script'}</h2>
                <div className="script-badges">
                  <Badge tone="gold">Draft · review before publishing</Badge>
                  {meta?.language ? <Badge tone="neutral">{meta.language}</Badge> : null}
                  {meta?.duration ? <Badge tone="neutral">{meta.duration}</Badge> : null}
                </div>
              </div>
              <div className="script-actions">
                <CopyButton text={storyToText(result)} label="Copy all" />
                <Button variant="ghost" size="sm" icon="download" onClick={downloadScript}>
                  .txt
                </Button>
                <Button variant="ghost" size="sm" icon="bookmark" onClick={saveScript}>
                  Save
                </Button>
              </div>
            </div>

            {result.hook ? (
              <div className="hook-callout">
                <span className="callout-label">HOOK</span>
                <p>{result.hook}</p>
                <CopyButton text={result.hook} />
              </div>
            ) : null}

            {result.summary ? <p className="script-summary">{result.summary}</p> : null}

            {result.scenes?.length ? (
              <section className="script-section">
                <div className="section-line">
                  <h3>Scene breakdown</h3>
                  <Badge tone="neutral">{result.scenes.length} scenes</Badge>
                </div>
                <div className="scene-timeline">
                  {result.scenes.map((scene, index) => (
                    <div className="scene" key={`${scene.time}-${index}`}>
                      <div className="scene-time">{scene.time}</div>
                      <div className="scene-body">
                        {scene.visual ? (
                          <p>
                            <span className="scene-label">Visual</span> {scene.visual}
                          </p>
                        ) : null}
                        {scene.narration ? (
                          <p>
                            <span className="scene-label">Narration</span> {scene.narration}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {result.script ? (
              <section className="script-section">
                <div className="section-line">
                  <h3>Full script</h3>
                  <CopyButton text={result.script} />
                </div>
                <pre className="script-block">{result.script}</pre>
              </section>
            ) : null}

            {result.narration && result.narration !== result.script ? (
              <details className="script-details">
                <summary>Narration-only version</summary>
                <pre className="script-block">{result.narration}</pre>
                <CopyButton text={result.narration} label="Copy narration" />
              </details>
            ) : null}

            <div className="script-lower-grid">
              {result.cta ? (
                <div className="mini-panel">
                  <div className="section-line">
                    <h3>Call to action</h3>
                    <CopyButton text={result.cta} />
                  </div>
                  <p>{result.cta}</p>
                </div>
              ) : null}
              {result.thumbnailText ? (
                <div className="mini-panel">
                  <div className="section-line">
                    <h3>Thumbnail text</h3>
                    <CopyButton text={result.thumbnailText} />
                  </div>
                  <p className="thumb-text">{result.thumbnailText}</p>
                </div>
              ) : null}
            </div>

            {result.hashtags?.length ? (
              <section className="script-section">
                <div className="section-line">
                  <h3>Hashtags</h3>
                  <CopyButton text={result.hashtags.join(' ')} />
                </div>
                <TagList items={result.hashtags} />
              </section>
            ) : null}

            {result.seo ? (
              <section className="script-section seo-panel">
                <div className="section-line">
                  <h3>SEO</h3>
                  <CopyButton text={`${result.seo.title}\n\n${result.seo.description}`} />
                </div>
                <strong>{result.seo.title}</strong>
                <p>{result.seo.description}</p>
              </section>
            ) : null}

            <ProviderLine provider={meta?.provider} basis={meta?.basis} />

            <div className="result-footer-actions">
              <Button variant="secondary" size="sm" icon="refresh" onClick={() => generate()} loading={busy}>
                Create another draft
              </Button>
              <Button variant="ghost" size="sm" icon="bookmark" onClick={saveScript}>
                Save to Ideas Vault
              </Button>
            </div>
          </Card>
        ) : (
          <EmptyState
            icon="text"
            title="Your script will appear here"
            description="Add an idea on the left, then generate. You'll get a hook, scenes, narration, CTA, hashtags and SEO copy."
          />
        )}
      </div>
    </div>
  );
}

function TopicFinder() {
  const { notify, saveIdea, openStory, status } = useStudio();
  const [form, setForm] = useState({ niche: '', audience: '', language: 'English', count: 8 });
  const [topics, setTopics] = useState([]);
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate(event) {
    event?.preventDefault();
    if (!form.niche.trim()) {
      setError('Add a niche to find topics.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.storyTopics({ ...form, count: Number(form.count) });
      setTopics(data.topics || []);
      setMeta(data);
      notify(`${data.topics?.length || 0} niche topics generated`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function save(topic) {
    saveIdea({
      type: 'topic',
      title: topic.title,
      summary: topic.angle || topic.audiencePromise,
      body: topicToText(topic),
      payload: topic,
      source: 'Topic Finder',
    });
  }

  return (
    <div className="tab-layout">
      <Card className="form-card wide-form">
        <form onSubmit={generate} className="inline-form">
          <div className="inline-form-fields">
            <label className="field">
              <span>Niche <em>*</em></span>
              <input
                value={form.niche}
                onChange={(event) => setForm({ ...form, niche: event.target.value })}
                placeholder="e.g. personal finance for first-jobbers in India"
                maxLength={160}
              />
            </label>
            <label className="field">
              <span>Audience <small>optional</small></span>
              <input
                value={form.audience}
                onChange={(event) => setForm({ ...form, audience: event.target.value })}
                placeholder="Who is this for?"
                maxLength={400}
              />
            </label>
            <label className="field field-narrow">
              <span>Language</span>
              <select
                value={form.language}
                onChange={(event) => setForm({ ...form, language: event.target.value })}
              >
                {LANGUAGES.map((language) => (
                  <option key={language}>{language}</option>
                ))}
              </select>
            </label>
          </div>
          <ErrorBanner message={error} onDismiss={() => setError('')} />
          <Button type="submit" icon="search" loading={busy}>
            Find 8 niche topics
          </Button>
        </form>
        <p className="fine-print">
          Eight editable topic angles per run. These are suggestions, not verified search-volume data.
          {status && !status.ai?.text?.configured ? ' Text AI is not configured yet.' : ''}
        </p>
      </Card>

      {busy ? (
        <LoadingPanel title="Finding niche topic angles…" description="Generating eight distinct topics with audience promises." />
      ) : topics.length ? (
        <>
          <div className="results-heading">
            <div>
              <div className="eyebrow">AI TOPIC SUGGESTIONS</div>
              <h2>Topics for your niche</h2>
            </div>
            {meta ? <span className="result-meta">{meta.returnedCount} topics · {meta.language}</span> : null}
          </div>
          <div className="topic-grid">
            {topics.map((topic, index) => (
              <Card className="topic-card" key={topic.id}>
                <div className="idea-number">#{String(index + 1).padStart(2, '0')}</div>
                <h3>{topic.title}</h3>
                {topic.angle ? <p>{topic.angle}</p> : null}
                {topic.audiencePromise ? (
                  <div className="promise">
                    <span>Audience promise</span>
                    <p>{topic.audiencePromise}</p>
                  </div>
                ) : null}
                <TagList items={topic.keywords} />
                <div className="card-actions">
                  <CopyButton text={topicToText(topic)} />
                  <Button variant="ghost" size="sm" icon="bookmark" onClick={() => save(topic)}>
                    Save
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="spark"
                    onClick={() =>
                      openStory('script', {
                        idea: [topic.title, topic.angle, topic.audiencePromise].filter(Boolean).join('\n\n'),
                        title: topic.title,
                        source: 'Topic Finder',
                      })
                    }
                  >
                    Build script
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          icon="search"
          title="No topics yet"
          description="Enter a niche and find eight specific angles you can turn into scripts."
        />
      )}
    </div>
  );
}

function IdeasLab() {
  const { notify, saveIdea, openStory, status } = useStudio();
  const [form, setForm] = useState({ niche: '', topic: '', language: 'English', count: 10 });
  const [ideas, setIdeas] = useState([]);
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate(event) {
    event?.preventDefault();
    if (!form.niche.trim()) {
      setError('Add a niche to generate ideas.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.storyIdeas({ ...form, count: Number(form.count) });
      setIdeas(data.ideas || []);
      setMeta(data);
      notify(`${data.ideas?.length || 0} original ideas generated`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function save(idea) {
    saveIdea({
      type: 'idea',
      title: idea.title,
      summary: idea.hook || idea.why,
      body: ideaToText(idea),
      payload: idea,
      source: 'Ideas Lab',
    });
  }

  return (
    <div className="tab-layout">
      <Card className="form-card wide-form">
        <form onSubmit={generate} className="inline-form">
          <div className="inline-form-fields">
            <label className="field">
              <span>Niche <em>*</em></span>
              <input
                value={form.niche}
                onChange={(event) => setForm({ ...form, niche: event.target.value })}
                placeholder="e.g. beginner fitness at home"
                maxLength={160}
              />
            </label>
            <label className="field">
              <span>Topic focus <small>optional</small></span>
              <input
                value={form.topic}
                onChange={(event) => setForm({ ...form, topic: event.target.value })}
                placeholder="A narrower angle, if you have one"
                maxLength={300}
              />
            </label>
            <label className="field field-narrow">
              <span>Language</span>
              <select
                value={form.language}
                onChange={(event) => setForm({ ...form, language: event.target.value })}
              >
                {LANGUAGES.map((language) => (
                  <option key={language}>{language}</option>
                ))}
              </select>
            </label>
          </div>
          <ErrorBanner message={error} onDismiss={() => setError('')} />
          <Button type="submit" icon="spark" loading={busy}>
            Generate 10 original ideas
          </Button>
        </form>
        <p className="fine-print">
          Ten distinct formats per run. AI ideas are hypotheses, not verified live trends.
          {status && !status.ai?.text?.configured ? ' Text AI is not configured yet.' : ''}
        </p>
      </Card>

      {busy ? (
        <LoadingPanel title="Brainstorming original ideas…" description="Varying formats, hooks and angles so you don't get ten versions of the same video." />
      ) : ideas.length ? (
        <>
          <div className="results-heading">
            <div>
              <div className="eyebrow">AI IDEA LAB</div>
              <h2>Ten ways in</h2>
            </div>
            {meta ? <span className="result-meta">{meta.returnedCount} ideas · {meta.language}</span> : null}
          </div>
          <div className="idea-grid">
            {ideas.map((idea, index) => (
              <Card className="idea-card" key={idea.id}>
                <div className="idea-number">#{String(index + 1).padStart(2, '0')}</div>
                <h3>{idea.title}</h3>
                {idea.hook ? (
                  <p className="idea-hook">
                    <Icon name="spark" size={14} /> {idea.hook}
                  </p>
                ) : null}
                {idea.why ? <p className="idea-why">{idea.why}</p> : null}
                <div className="idea-meta">
                  {idea.format ? <Badge tone="neutral">{idea.format}</Badge> : null}
                  <Badge tone="gold">Hypothesis</Badge>
                </div>
                <div className="card-actions">
                  <CopyButton text={ideaToText(idea)} />
                  <Button variant="ghost" size="sm" icon="bookmark" onClick={() => save(idea)}>
                    Save
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="spark"
                    onClick={() =>
                      openStory('script', {
                        idea: [idea.title, idea.hook, idea.why].filter(Boolean).join('\n\n'),
                        title: idea.title,
                        source: 'Ideas Lab',
                      })
                    }
                  >
                    Build script
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          icon="spark"
          title="Your ideas lab is empty"
          description="Enter a niche and generate ten distinct, filmable ideas with hooks."
        />
      )}
    </div>
  );
}

function SocialTrends() {
  const { notify, saveIdea, openStory, status } = useStudio();
  const [form, setForm] = useState({ niche: '', platform: 'YouTube', language: 'English' });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function research(event) {
    event?.preventDefault();
    if (!form.niche.trim()) {
      setError('Add a niche to research.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.socialTrends(form);
      setResult(data);
      if (data.mode === 'verified+ai') notify('Verified signals retrieved and analysed');
      else if (data.mode === 'verified-only') notify('Verified signals retrieved; AI analysis is off', 'info');
      else notify('Trend hypotheses generated — no live API data was available', 'info');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function saveHypothesis(hypothesis) {
    saveIdea({
      type: 'trend',
      title: hypothesis.title,
      summary: hypothesis.why,
      body: [
        `Hypothesis: ${hypothesis.title}`,
        hypothesis.why ? `Reasoning: ${hypothesis.why}` : '',
        hypothesis.format ? `Format: ${hypothesis.format}` : '',
        hypothesis.signalBasis ? `Signal basis: ${hypothesis.signalBasis}` : '',
        'Status: speculative AI hypothesis',
      ]
        .filter(Boolean)
        .join('\n'),
      payload: hypothesis,
      source: 'Social Trends',
    });
  }

  const verified = result?.verified;

  return (
    <div className="tab-layout">
      <Card className="form-card wide-form">
        <form onSubmit={research} className="inline-form">
          <div className="inline-form-fields">
            <label className="field">
              <span>Niche <em>*</em></span>
              <input
                value={form.niche}
                onChange={(event) => setForm({ ...form, niche: event.target.value })}
                placeholder="e.g. devotional storytelling, finance, fitness"
                maxLength={160}
              />
            </label>
            <label className="field field-narrow">
              <span>Platform</span>
              <select
                value={form.platform}
                onChange={(event) => setForm({ ...form, platform: event.target.value })}
              >
                {PLATFORMS.map((platform) => (
                  <option key={platform}>{platform}</option>
                ))}
              </select>
            </label>
            <label className="field field-narrow">
              <span>Language</span>
              <select
                value={form.language}
                onChange={(event) => setForm({ ...form, language: event.target.value })}
              >
                {LANGUAGES.map((language) => (
                  <option key={language}>{language}</option>
                ))}
              </select>
            </label>
          </div>
          <ErrorBanner message={error} onDismiss={() => setError('')} />
          <Button type="submit" icon="layers" loading={busy}>
            Research with public signals + AI
          </Button>
        </form>
        <p className="fine-print">
          One click makes one AI research call and, when configured, a public YouTube/Reddit API scan.
          Verified data is separated from AI hypotheses below.
          {status && !status.ai?.text?.configured ? ' Text AI is not configured; only retrieved data can be shown.' : ''}
        </p>
      </Card>

      {busy ? (
        <LoadingPanel
          title="Scouting signals and building hypotheses…"
          description="Public API results, if available, are retrieved once. No private content or rate limits are bypassed."
        />
      ) : result ? (
        <div className="trend-results">
          <div className="mode-banner">
            <Badge tone={result.mode === 'verified+ai' ? 'ok' : 'gold'}>
              {result.mode === 'verified+ai'
                ? 'Verified signals + AI analysis'
                : result.mode === 'verified-only'
                  ? 'Verified signals only'
                  : 'AI hypotheses only'}
            </Badge>
            <span>{result.notice}</span>
          </div>

          {result.aiError ? (
            <ErrorBanner message={`AI analysis failed: ${result.aiError} The retrieved sources below are still usable.`} />
          ) : null}

          {result.summary ? (
            <Card className="summary-card">
              <div className="eyebrow">HONEST SUMMARY</div>
              <p>{result.summary}</p>
            </Card>
          ) : null}

          <Card className={`verified-panel ${verified?.available ? 'is-verified' : 'is-empty'}`}>
            <div className="card-heading">
              <div>
                <div className="eyebrow">RETRIEVED DATA · NOT AI</div>
                <h2>Verified public signals</h2>
              </div>
              <Badge tone={verified?.available ? 'ok' : 'warn'}>
                {verified?.available ? 'Retrieved' : 'Unavailable'}
              </Badge>
            </div>
            {verified ? (
              <>
                <p className="muted-copy">{verified.note}</p>
                <div className="source-grid">
                  {verified.sources?.map((source) => (
                    <div className="source-chip" key={source.name}>
                      <strong>{source.name}</strong>
                      <span>{source.note || (source.verified ? 'Data retrieved' : 'No data')}</span>
                    </div>
                  ))}
                </div>
                {verified.items?.length ? (
                  <ul className="signal-list">
                    {verified.items.map((item) => (
                      <li key={item.url || item.title}>
                        <div className="signal-title">
                          {item.url ? (
                            <a href={item.url} target="_blank" rel="noreferrer noopener">
                              {item.title} <Icon name="external" size={12} />
                            </a>
                          ) : (
                            item.title
                          )}
                        </div>
                        <div className="signal-meta">
                          <span>{item.platform}</span>
                          {item.channel ? <span>{item.channel}</span> : null}
                          {item.metrics?.views ? <span>{item.metrics.views.toLocaleString()} views</span> : null}
                          {item.metrics?.score ? <span>{item.metrics.score.toLocaleString()} score</span> : null}
                          {item.publishedAt ? (
                            <span>{new Date(item.publishedAt).toLocaleDateString()}</span>
                          ) : null}
                          <span>{item.relevance}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Notice tone="warning" title="No live data" icon="info">
                    No verified public data was retrieved. Everything in the next section is a clearly
                    labelled AI hypothesis, not a trend report.
                  </Notice>
                )}
                {verified.errors?.length ? (
                  <details className="source-details">
                    <summary>Source warnings ({verified.errors.length})</summary>
                    <ul>
                      {verified.errors.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </>
            ) : null}
          </Card>

          <section>
            <div className="results-heading">
              <div>
                <div className="eyebrow">AI INTERPRETATION</div>
                <h2>Trend hypotheses</h2>
              </div>
              <Badge tone="gold">Speculative</Badge>
            </div>
            {result.hypotheses?.length ? (
              <div className="idea-grid">
                {result.hypotheses.map((hypothesis, index) => (
                  <Card className="idea-card trend-card" key={`${hypothesis.title}-${index}`}>
                    <div className="idea-number">#{String(index + 1).padStart(2, '0')}</div>
                    <h3>{hypothesis.title}</h3>
                    {hypothesis.why ? <p className="idea-why">{hypothesis.why}</p> : null}
                    {hypothesis.signalBasis ? (
                      <p className="signal-basis">
                        <span>Signal basis</span> {hypothesis.signalBasis}
                      </p>
                    ) : null}
                    <div className="idea-meta">
                      {hypothesis.format ? <Badge tone="neutral">{hypothesis.format}</Badge> : null}
                      <Badge tone="gold">Speculative</Badge>
                    </div>
                    <div className="card-actions">
                      <CopyButton text={`${hypothesis.title}\n\n${hypothesis.why || ''}`} />
                      <Button variant="ghost" size="sm" icon="bookmark" onClick={() => saveHypothesis(hypothesis)}>
                        Save
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="spark"
                        onClick={() =>
                          openStory('script', {
                            idea: [hypothesis.title, hypothesis.why, hypothesis.signalBasis]
                              .filter(Boolean)
                              .join('\n\n'),
                            title: hypothesis.title,
                            source: 'Social Trends',
                          })
                        }
                      >
                        Build script
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon="layers"
                title="No AI hypotheses"
                description="AI analysis is unavailable or disabled. Retrieved source data above is still usable."
              />
            )}
          </section>

          {result.recommendations?.length ? (
            <Card className="recommendations">
              <div className="card-heading">
                <div>
                  <div className="eyebrow">ACTIONS THIS WEEK</div>
                  <h2>Recommendations</h2>
                </div>
                <Icon name="target" size={20} className="heading-icon" />
              </div>
              <ol>
                {result.recommendations.map((recommendation, index) => (
                  <li key={`${recommendation.action}-${index}`}>
                    <strong>{recommendation.action}</strong>
                    {recommendation.detail ? <p>{recommendation.detail}</p> : null}
                    {recommendation.platform ? <Badge tone="neutral">{recommendation.platform}</Badge> : null}
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}

          <ProviderLine provider={result.provider} basis="AI analysis is interpretation, not platform certification" />
        </div>
      ) : (
        <EmptyState
          icon="layers"
          title="Research on demand"
          description="Run a scan to retrieve verified public signals when keys are configured, then get separated AI hypotheses and recommendations."
        />
      )}
    </div>
  );
}

export function StoryStudio({ request }) {
  const [tab, setTab] = useState(request?.tab || 'script');
  const [seed, setSeed] = useState(request?.seed || null);

  useEffect(() => {
    if (!request) return;
    if (request.tab) setTab(request.tab);
    if (request.seed) setSeed({ ...request.seed, nonce: request.nonce });
  }, [request]);

  const panels = {
    script: <ScriptStudio seed={seed} onSeedConsumed={() => setSeed(null)} />,
    topics: <TopicFinder />,
    ideas: <IdeasLab />,
    trends: <SocialTrends />,
  };

  return (
    <div className="page">
      <SectionHeader
        eyebrow="STORY STUDIO"
        title="From idea to camera-ready"
        description="Four connected workflows: draft a script, find niche topics, generate original ideas, or scout trends with honest labels."
        actions={<Badge tone="gold">4 workflows</Badge>}
      />
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Story Studio workflows" />
      {TABS.map((entry) => (
        <div
          key={entry.id}
          role="tabpanel"
          id={`panel-${entry.id}`}
          aria-labelledby={`tab-${entry.id}`}
          className="tab-panel"
          hidden={tab !== entry.id}
        >
          {panels[entry.id]}
        </div>
      ))}
    </div>
  );
}
