import { useStudio } from '../lib/context.js';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Icon,
  LoadingPanel,
  Notice,
  SectionHeader,
} from '../components/ui.jsx';

function EnvList({ items }) {
  return (
    <div className="env-list">
      {items.map((item) => (
        <code key={item}>{item}</code>
      ))}
    </div>
  );
}

function ProviderCard({ kind, provider, env, icon }) {
  const configured = Boolean(provider?.configured);
  return (
    <Card className="provider-card">
      <div className="card-heading">
        <div className="provider-title">
          <span className="provider-icon">
            <Icon name={icon} size={18} />
          </span>
          <div>
            <div className="eyebrow">{kind}</div>
            <h2>{configured ? `${provider.name} connected` : 'Not configured'}</h2>
          </div>
        </div>
        <Badge tone={configured ? 'ok' : 'warn'}>{configured ? 'Ready' : 'Setup'}</Badge>
      </div>
      {configured ? (
        <dl className="status-dl">
          <div>
            <dt>Provider</dt>
            <dd>{provider.name}</dd>
          </div>
          <div>
            <dt>Model</dt>
            <dd>{provider.model}</dd>
          </div>
          {provider.vision ? (
            <div>
              <dt>Vision</dt>
              <dd>Supported for frame analysis</dd>
            </div>
          ) : null}
          {kind === 'Image provider' ? (
            <>
              <div>
                <dt>Reference images</dt>
                <dd>{provider.referenceImages ? 'Supported' : 'Not supported by this provider'}</dd>
              </div>
              <div>
                <dt>Transparent logos</dt>
                <dd>{provider.transparentBackgrounds ? 'Supported' : 'Not supported by this provider'}</dd>
              </div>
            </>
          ) : null}
          <div>
            <dt>Available</dt>
            <dd>{provider.available?.join(', ') || '—'}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted-copy">{provider?.note}</p>
      )}
      <div className="env-block">
        <span className="env-label">Server environment variables</span>
        <EnvList items={env} />
      </div>
    </Card>
  );
}

export function Setup() {
  const { status, statusError, statusLoading, refreshStatus } = useStudio();
  const ai = status?.ai;
  const social = status?.social;

  return (
    <div className="page setup-page">
      <SectionHeader
        eyebrow="OWNER CONTROLS"
        title="AI Setup"
        description="VelCapHash reads provider keys only on the Express server. This page never displays a secret, and no key is ever sent to the browser."
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={refreshStatus} loading={statusLoading}>
            Refresh status
          </Button>
        }
      />

      <ErrorBanner message={statusError} />

      {!status && statusLoading ? (
        <LoadingPanel title="Reading server configuration…" description="Checking which providers are available without exposing any keys." />
      ) : status ? (
        <>
          <div className="status-banner">
            <div className={`status-orb ${ai?.text?.configured && ai?.image?.configured ? 'ok' : 'warn'}`}>
              <Icon name={ai?.text?.configured && ai?.image?.configured ? 'check' : 'alert'} size={22} />
            </div>
            <div>
              <h2>
                {ai?.text?.configured && ai?.image?.configured
                  ? 'Text and image AI are connected'
                  : 'Some AI features are not configured'}
              </h2>
              <p>
                {ai?.text?.configured && ai?.image?.configured
                  ? 'All seven AI workflows can run when the provider account has available quota.'
                  : 'You can still browse the studio and use saved ideas. Generation will show a clear setup error until keys are added.'}
              </p>
            </div>
          </div>

          <div className="setup-grid">
            <ProviderCard
              kind="Text provider"
              provider={ai?.text}
              icon="text"
              env={[
                'TEXT_PROVIDER=auto | openai | anthropic | gemini',
                'OPENAI_API_KEY',
                'ANTHROPIC_API_KEY',
                'GEMINI_API_KEY',
                'TEXT_MODEL / ANTHROPIC_MODEL / GEMINI_TEXT_MODEL',
              ]}
            />
            <ProviderCard
              kind="Image provider"
              provider={ai?.image}
              icon="image"
              env={[
                'IMAGE_PROVIDER=auto | openai | gemini | stability',
                'OPENAI_API_KEY',
                'GEMINI_API_KEY',
                'STABILITY_API_KEY',
                'IMAGE_MODEL / GEMINI_IMAGE_MODEL',
              ]}
            />
          </div>

          <Card className="setup-card">
            <div className="card-heading">
              <div>
                <div className="eyebrow">OPTIONAL RESEARCH SOURCES</div>
                <h2>Verified trend APIs</h2>
              </div>
              <Badge tone={social?.youtube || social?.reddit ? 'ok' : 'neutral'}>
                {social?.youtube || social?.reddit ? 'Partially configured' : 'Optional'}
              </Badge>
            </div>
            <div className="source-status-grid">
              <div className={`source-status ${social?.youtube ? 'ok' : ''}`}>
                <Icon name={social?.youtube ? 'check' : 'info'} size={17} />
                <div>
                  <strong>YouTube Data API</strong>
                  <span>{social?.youtube ? 'Configured — public searches and statistics.' : 'Not configured.'}</span>
                </div>
              </div>
              <div className={`source-status ${social?.reddit ? 'ok' : ''}`}>
                <Icon name={social?.reddit ? 'check' : 'info'} size={17} />
                <div>
                  <strong>Reddit API</strong>
                  <span>
                    {social?.reddit
                      ? 'OAuth configured — public posts only.'
                      : 'OAuth not configured. Public JSON may be attempted once; it can be unavailable.'}
                  </span>
                </div>
              </div>
            </div>
            <p className="muted-copy">
              Without these keys, Social Trends still works but clearly labels everything as AI
              hypotheses. It never claims live trends were verified.
            </p>
            <div className="env-block">
              <span className="env-label">Optional verified-source variables</span>
              <EnvList
                items={[
                  'YOUTUBE_API_KEY',
                  'REDDIT_CLIENT_ID',
                  'REDDIT_CLIENT_SECRET',
                  'REDDIT_USER_AGENT',
                ]}
              />
            </div>
          </Card>

          <div className="setup-columns">
            <Card className="steps-card">
              <div className="eyebrow">DEPLOYMENT</div>
              <h2>Connect keys in four steps</h2>
              <ol className="steps-list">
                <li>
                  <span>1</span>
                  <div>
                    <strong>Deploy the backend</strong>
                    <p>
                      Use Render, Railway or Docker. GitHub Pages cannot run Express or protect an API key.
                      See the README for the included <code>render.yaml</code> and <code>Dockerfile</code>.
                    </p>
                  </div>
                </li>
                <li>
                  <span>2</span>
                  <div>
                    <strong>Add environment variables</strong>
                    <p>
                      In the host dashboard, add <code>OPENAI_API_KEY</code> (or another provider) and set{' '}
                      <code>NODE_ENV=production</code>. Never commit <code>.env</code>.
                    </p>
                  </div>
                </li>
                <li>
                  <span>3</span>
                  <div>
                    <strong>Choose providers</strong>
                    <p>
                      Set <code>TEXT_PROVIDER</code> and <code>IMAGE_PROVIDER</code>. A text-only account
                      can use a separate image provider such as Stability.
                    </p>
                  </div>
                </li>
                <li>
                  <span>4</span>
                  <div>
                    <strong>Refresh this page</strong>
                    <p>Provider names and models appear here after the server restarts with the new keys.</p>
                  </div>
                </li>
              </ol>
            </Card>

            <Card className="security-card">
              <div className="eyebrow">SECURITY POSTURE</div>
              <h2>What is protected</h2>
              <ul className="check-list">
                <li>
                  <Icon name="check" size={15} /> Keys exist only in server environment variables.
                </li>
                <li>
                  <Icon name="check" size={15} /> No secrets in React, Vite variables or API responses.
                </li>
                <li>
                  <Icon name="check" size={15} /> Per-IP rate limits for general, text and image requests.
                </li>
                <li>
                  <Icon name="check" size={15} /> Upload type, magic-byte, size and frame-count validation.
                </li>
                <li>
                  <Icon name="check" size={15} /> CORS allow-list via <code>ALLOWED_ORIGINS</code>.
                </li>
                <li>
                  <Icon name="check" size={15} /> Helmet security headers and no stack traces in responses.
                </li>
                <li>
                  <Icon name="check" size={15} /> React escapes AI text; no unsafe HTML rendering.
                </li>
              </ul>
              <Notice tone="info" title="Public endpoints" icon="shield">
                AI endpoints are public to anyone who can open the site, protected by rate limits. For a
                high-traffic public launch, add authentication or a server-side access gate.
              </Notice>
            </Card>
          </div>

          <Card className="setup-card">
            <div className="eyebrow">HONEST LIMITS</div>
            <h2>What this studio does not do</h2>
            <div className="limits-grid">
              <div>
                <Icon name="alert" size={17} />
                <strong>No unlimited AI</strong>
                <p>Every generation uses your provider account and its quota. Quota errors are not retried forever.</p>
              </div>
              <div>
                <Icon name="alert" size={17} />
                <strong>No auto-publishing</strong>
                <p>There is no Instagram or YouTube posting integration. You copy the prepared content and publish manually.</p>
              </div>
              <div>
                <Icon name="alert" size={17} />
                <strong>No guaranteed trends</strong>
                <p>Without verified APIs, trend output is a hypothesis. With APIs, retrieved metrics are a snapshot.</p>
              </div>
              <div>
                <Icon name="alert" size={17} />
                <strong>Imperfect image text</strong>
                <p>Image models can misspell lettering. The headline is supplied exactly, but regeneration may be needed.</p>
              </div>
            </div>
          </Card>

          <div className="setup-footnote">
            <span>Backend version {status.version}</span>
            <span>{status.capabilities?.publishing ? '' : 'Publishing disabled'}</span>
            <span>{status.capabilities?.languages?.join(' · ')}</span>
          </div>
        </>
      ) : (
        <Notice tone="warning" title="Backend not reachable" icon="alert">
          The frontend could not read <code>/api/status</code>. Check that the backend is running and that{' '}
          <code>VITE_API_BASE_URL</code> points to it for split deployments. {statusError}
        </Notice>
      )}
    </div>
  );
}
