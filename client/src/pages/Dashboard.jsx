import { useStudio } from '../lib/context.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  Notice,
  SectionHeader,
} from '../components/ui.jsx';

const FEATURES = [
  {
    id: 'viral',
    icon: 'search',
    label: 'Viral Finder',
    description: 'Generate ten specific, filmable ideas with hooks and search keywords.',
    tag: 'Research + ideas',
  },
  {
    id: 'story',
    icon: 'spark',
    label: 'Story Studio',
    description: 'Scripts, scenes, eight topic angles, ten ideas and social trend analysis.',
    tag: 'Four workflows',
  },
  {
    id: 'thumbnails',
    icon: 'image',
    label: 'Thumbnail Studio',
    description: 'Thumbnails, Reel covers, Shorts covers, social covers and brand logos.',
    tag: 'Image generation',
  },
  {
    id: 'reel',
    icon: 'film',
    label: 'Reel Optimizer',
    description: 'Sample video frames, then get hooks, captions, hashtags and keywords.',
    tag: 'Video analysis',
  },
  {
    id: 'vault',
    icon: 'bookmark',
    label: 'Ideas Vault',
    description: 'Save ideas and scripts, add your own, and send anything into Script Studio.',
    tag: 'Stored locally',
  },
  {
    id: 'setup',
    icon: 'settings',
    label: 'AI Setup',
    description: 'See which providers are connected and exactly which environment variables are needed.',
    tag: 'Owner controls',
  },
];

function typeLabel(type) {
  const labels = {
    idea: 'Idea',
    topic: 'Topic',
    script: 'Script',
    trend: 'Trend note',
    optimization: 'Reel pack',
    custom: 'Custom',
  };
  return labels[type] || 'Idea';
}

function shortDate(value) {
  try {
    return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(new Date(value));
  } catch {
    return '';
  }
}

export function Dashboard() {
  const { navigate, openStory, status, statusError, statusLoading, refreshStatus, vault, stats } = useStudio();
  const textReady = Boolean(status?.ai?.text?.configured);
  const imageReady = Boolean(status?.ai?.image?.configured);
  const fullyReady = textReady && imageReady;
  const recent = vault.items.slice(0, 4);

  const statCards = [
    { label: 'Saved ideas', value: vault.items.length, icon: 'bookmark', tint: 'gold' },
    { label: 'Scripts drafted', value: stats.scriptsGenerated, icon: 'text', tint: 'green' },
    { label: 'Images generated', value: stats.imagesGenerated, icon: 'image', tint: 'gold' },
    { label: 'Reels optimized', value: stats.reelsOptimized, icon: 'film', tint: 'green' },
  ];

  return (
    <div className="page dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-copy">
          <div className="eyebrow">CREATE · RESEARCH · PUBLISH ON YOUR TERMS</div>
          <h1>
            Make the next one <em>count.</em>
          </h1>
          <p>
            One studio for ideas, scripts, reels and visuals. AI drafts are clearly labelled, verified
            signals are separated from hypotheses, and nothing is published without you.
          </p>
          <div className="hero-actions">
            <Button icon="spark" onClick={() => openStory('script')}>
              Start a script
            </Button>
            <Button variant="secondary" icon="image" onClick={() => navigate('thumbnails')}>
              Design a thumbnail
            </Button>
          </div>
          <div className="hero-proof">
            <span>
              <Icon name="shield" size={14} /> Keys stay server-side
            </span>
            <span>
              <Icon name="eye" size={14} /> Honest, labelled output
            </span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orb orb-one" />
          <div className="orb orb-two" />
          <div className="hero-mark">
            <span className="hero-mark-star">✦</span>
            <strong>
              VEL
              <br />
              CAP
              <br />
              HASH
            </strong>
            <small>AI CREATOR STUDIO</small>
          </div>
        </div>
      </section>

      <div className="stats-grid">
        {statCards.map((stat) => (
          <Card className="stat-card" key={stat.label}>
            <span className={`stat-icon ${stat.tint}`}>
              <Icon name={stat.icon} size={18} />
            </span>
            <div>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </div>
          </Card>
        ))}
      </div>

      {statusError ? (
        <Notice tone="warning" title="Could not read AI setup" icon="alert">
          {statusError}{' '}
          <button type="button" className="inline-link" onClick={refreshStatus} disabled={statusLoading}>
            Retry
          </button>
        </Notice>
      ) : null}

      <div className="dashboard-columns">
        <Card className="ai-readiness">
          <div className="card-heading">
            <div>
              <div className="eyebrow">CONFIGURATION</div>
              <h2>{fullyReady ? 'Your AI studio is connected' : 'Finish connecting AI'}</h2>
            </div>
            <span className={`status-dot status-dot-${fullyReady ? 'ok' : 'warn'}`} />
          </div>
          <div className="provider-grid">
            <div className="provider-cell">
              <span className="provider-icon">
                <Icon name="text" size={17} />
              </span>
              <div>
                <strong>Text generation</strong>
                <small>
                  {textReady ? `${status.ai.text.name} · ${status.ai.text.model}` : 'Not configured'}
                </small>
              </div>
              <Badge tone={textReady ? 'ok' : 'warn'}>{textReady ? 'Ready' : 'Setup'}</Badge>
            </div>
            <div className="provider-cell">
              <span className="provider-icon">
                <Icon name="image" size={17} />
              </span>
              <div>
                <strong>Image generation</strong>
                <small>
                  {imageReady ? `${status.ai.image.name} · ${status.ai.image.model}` : 'Not configured'}
                </small>
              </div>
              <Badge tone={imageReady ? 'ok' : 'warn'}>{imageReady ? 'Ready' : 'Setup'}</Badge>
            </div>
          </div>
          <p className="muted-copy">
            Generation is billed by your chosen provider and depends on that account&apos;s quota. VelCapHash
            does not provide unlimited AI credits.
          </p>
          <div className="ai-readiness-actions">
            <Button variant="secondary" size="sm" icon="settings" onClick={() => navigate('setup')}>
              {fullyReady ? 'Manage setup' : 'Open AI Setup'}
            </Button>
            <Button variant="ghost" size="sm" icon="refresh" onClick={refreshStatus} loading={statusLoading}>
              Refresh status
            </Button>
          </div>
        </Card>

        <Card className="recent-vault">
          <div className="card-heading">
            <div>
              <div className="eyebrow">IDEAS VAULT</div>
              <h2>Recent saves</h2>
            </div>
            <Button variant="ghost" size="sm" icon="arrow" onClick={() => navigate('vault')}>
              View all
            </Button>
          </div>
          {recent.length ? (
            <ul className="recent-list">
              {recent.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => navigate('vault')}>
                    <span className={`vault-type vault-type-${item.type}`}>{typeLabel(item.type)}</span>
                    <span className="recent-title">{item.title}</span>
                    <span className="recent-date">{shortDate(item.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="bookmark"
              compact
              title="Nothing saved yet"
              description="Save an AI idea or add your own. The vault lives in this browser and can be exported anytime."
              action={
                <Button size="sm" variant="secondary" onClick={() => navigate('viral')}>
                  Find your first idea
                </Button>
              }
            />
          )}
        </Card>
      </div>

      <section className="feature-section" aria-labelledby="tools-title">
        <div className="feature-heading">
          <div>
            <div className="eyebrow">EVERYTHING IN ONE PLACE</div>
            <h2 id="tools-title">Your creator workflow</h2>
          </div>
          <p>No dead buttons. Each tool below opens a working workflow.</p>
        </div>
        <div className="feature-grid">
          {FEATURES.map((feature) => (
            <button
              type="button"
              className="feature-card"
              key={feature.id}
              onClick={() => (feature.id === 'story' ? openStory('script') : navigate(feature.id))}
            >
              <span className="feature-icon">
                <Icon name={feature.icon} size={21} />
              </span>
              <span className="feature-tag">{feature.tag}</span>
              <strong>{feature.label}</strong>
              <span className="feature-desc">{feature.description}</span>
              <span className="feature-link">
                Open <Icon name="arrow" size={15} />
              </span>
            </button>
          ))}
        </div>
      </section>

      <Notice tone="info" title="What “verified” means here" icon="shield">
        Viral Finder and Story Studio ideas are AI hypotheses. Social Trends shows a separate{' '}
        <strong>Verified retrieved data</strong> section only when YouTube or Reddit data was actually
        fetched with configured API keys.
      </Notice>
    </div>
  );
}
