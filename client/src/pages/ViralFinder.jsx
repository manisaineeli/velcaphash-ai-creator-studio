import { useState } from 'react';
import { useStudio } from '../lib/context.js';
import { api, errorMessage } from '../lib/api.js';
import { LANGUAGES, PLATFORMS } from '../../../shared/catalog.js';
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
  SectionHeader,
  TagList,
} from '../components/ui.jsx';

function ideaText(idea) {
  return [
    `Title: ${idea.title}`,
    idea.hook ? `Hook: ${idea.hook}` : '',
    idea.format ? `Format: ${idea.format}` : '',
    idea.why ? `Why it could work: ${idea.why}` : '',
    idea.keywords?.length ? `Keywords: ${idea.keywords.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function VerifiedPanel({ verified, scanning, onScan, error }) {
  return (
    <Card className="verified-panel">
      <div className="card-heading">
        <div>
          <div className="eyebrow">RETRIEVED FROM PUBLIC APIS</div>
          <h2>Verified public signals</h2>
        </div>
        <Button variant="secondary" size="sm" icon="search" onClick={onScan} loading={scanning}>
          Scan signals
        </Button>
      </div>
      <p className="muted-copy">
        Optional and explicit. This scans public YouTube Data API results and public Reddit discussions
        when configured. It never scrapes private content or bypasses platform limits.
      </p>
      <ErrorBanner message={error} />
      {verified ? (
        verified.available ? (
          <>
            <div className="verified-meta">
              <Badge tone="ok">Verified retrieval</Badge>
              <span>{verified.items.length} items</span>
              <span>{new Date(verified.retrievedAt).toLocaleString()}</span>
            </div>
            <ul className="signal-list">
              {verified.items.map((item) => (
                <li key={item.url || item.title}>
                  <div className="signal-title">
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noreferrer noopener">
                        {item.title} <Icon name="external" size={12} />
                      </a>
                    ) : (
                      <span>{item.title}</span>
                    )}
                  </div>
                  <div className="signal-meta">
                    <span>{item.platform}</span>
                    {item.channel ? <span>{item.channel}</span> : null}
                    {item.metrics?.views ? <span>{item.metrics.views.toLocaleString()} views</span> : null}
                    {item.metrics?.score ? <span>{item.metrics.score.toLocaleString()} score</span> : null}
                    {item.metrics?.comments ? <span>{item.metrics.comments.toLocaleString()} comments</span> : null}
                    <span>{item.relevance}</span>
                  </div>
                </li>
              ))}
            </ul>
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
        ) : (
          <Notice tone="warning" title="No verified data retrieved" icon="info">
            {verified.note} You can still generate AI hypotheses below; they will be labelled as unverified.
          </Notice>
        )
      ) : (
        <div className="signal-placeholder">
          <Icon name="layers" size={20} />
          <span>Run a scan when you want fresh public signals. Nothing is fetched automatically.</span>
        </div>
      )}
    </Card>
  );
}

export function ViralFinder() {
  const { notify, saveIdea, openStory, recordStat, status } = useStudio();
  const [form, setForm] = useState({
    niche: '',
    platform: 'YouTube',
    audience: '',
    language: 'English',
    count: 10,
  });
  const [ideas, setIdeas] = useState([]);
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState('');

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function generate(event) {
    event?.preventDefault();
    if (!form.niche.trim()) {
      setError('Add the niche or topic you want ideas for.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.creatorIdeas({ ...form, count: Number(form.count) });
      setIdeas(data.ideas || []);
      setMeta(data);
      recordStat('ideasGenerated');
      notify(`${data.ideas?.length || 0} ideas generated`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function scan() {
    if (!form.niche.trim()) {
      setScanError('Add a niche before scanning public signals.');
      return;
    }
    setScanBusy(true);
    setScanError('');
    try {
      const data = await api.verifiedTrends({ niche: form.niche, platform: form.platform });
      setVerified(data);
      if (!data.available) notify('No verified source data was returned. You can still use AI ideas.', 'info');
      else notify(`${data.items.length} verified public signals retrieved`);
    } catch (requestError) {
      setScanError(errorMessage(requestError));
    } finally {
      setScanBusy(false);
    }
  }

  function save(idea) {
    saveIdea({
      type: 'idea',
      title: idea.title,
      summary: idea.hook || idea.why,
      body: ideaText(idea),
      payload: idea,
      source: 'Viral Finder',
    });
  }

  function buildScript(idea) {
    openStory('script', {
      idea: [idea.title, idea.hook, idea.why].filter(Boolean).join('\n\n'),
      title: idea.title,
      source: 'Viral Finder',
    });
  }

  return (
    <div className="page">
      <SectionHeader
        eyebrow="RESEARCH & IDEATION"
        title="Viral Finder"
        description="Turn a niche into ten specific, filmable ideas. Ideas are AI hypotheses — not a claim about what is trending today."
        actions={<Badge tone="gold">AI ideas</Badge>}
      />

      {status && !status.ai?.text?.configured ? (
        <Notice tone="warning" title="Text AI is not configured" icon="alert">
          Generation will return a setup error until the server owner adds a text provider key. See AI Setup.
        </Notice>
      ) : null}

      <div className="split-grid">
        <Card className="form-card">
          <form onSubmit={generate}>
            <div className="card-heading">
              <div>
                <div className="eyebrow">IDEA BRIEF</div>
                <h2>What should we explore?</h2>
              </div>
              <Icon name="search" size={20} className="heading-icon" />
            </div>
            <label className="field">
              <span>Niche or topic <em>*</em></span>
              <input
                value={form.niche}
                onChange={(event) => update('niche', event.target.value)}
                placeholder="e.g. Indian mythology storytelling for young professionals"
                maxLength={160}
              />
            </label>
            <div className="two-col">
              <label className="field">
                <span>Platform</span>
                <select value={form.platform} onChange={(event) => update('platform', event.target.value)}>
                  {PLATFORMS.map((platform) => (
                    <option key={platform}>{platform}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Language</span>
                <select value={form.language} onChange={(event) => update('language', event.target.value)}>
                  {LANGUAGES.map((language) => (
                    <option key={language}>{language}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span>Audience <small>optional</small></span>
              <input
                value={form.audience}
                onChange={(event) => update('audience', event.target.value)}
                placeholder="e.g. 22–35, Telugu-speaking, urban, curious about history"
                maxLength={400}
              />
            </label>
            <label className="field">
              <span>Number of ideas</span>
              <select value={form.count} onChange={(event) => update('count', event.target.value)}>
                {[8, 10, 12].map((count) => (
                  <option key={count} value={count}>
                    {count} ideas
                  </option>
                ))}
              </select>
            </label>
            <ErrorBanner message={error} onDismiss={() => setError('')} />
            <Button type="submit" icon="spark" loading={busy} full>
              Find {form.count} content ideas
            </Button>
            <p className="fine-print">
              Each run calls your configured AI provider and may be billed by that provider. Nothing runs
              until you press this button.
            </p>
          </form>
        </Card>

        <div className="stack">
          <VerifiedPanel
            verified={verified}
            scanning={scanBusy}
            onScan={scan}
            error={scanError}
          />
          <Notice tone="info" title="How to read this page" icon="info">
            <strong>Verified signals</strong> appear only after a scan retrieves real public data.{' '}
            <strong>AI ideas</strong> are creative hypotheses generated from your brief. Neither is a
            guarantee of reach.
          </Notice>
        </div>
      </div>

      <section className="results-section" aria-live="polite">
        <div className="results-heading">
          <div>
            <div className="eyebrow">AI-GENERATED HYPOTHESES</div>
            <h2>Idea lab</h2>
          </div>
          {meta ? (
            <span className="result-meta">
              {meta.returnedCount} of {meta.requestedCount} · {meta.language} · {meta.provider?.name}
            </span>
          ) : null}
        </div>

        {busy ? (
          <LoadingPanel
            title="Finding ideas that fit your niche…"
            description="The model is building hooks, formats and search keywords from your brief."
          />
        ) : ideas.length ? (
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
                  <Badge tone="gold">AI hypothesis</Badge>
                </div>
                <TagList items={idea.keywords} />
                <div className="card-actions">
                  <CopyButton text={ideaText(idea)} />
                  <Button variant="ghost" size="sm" icon="bookmark" onClick={() => save(idea)}>
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" icon="spark" onClick={() => buildScript(idea)}>
                    Build script
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="search"
            title="Your idea lab is empty"
            description="Describe a niche and generate ideas, or scan public signals first. Nothing is fetched or generated automatically."
          />
        )}
      </section>
    </div>
  );
}
