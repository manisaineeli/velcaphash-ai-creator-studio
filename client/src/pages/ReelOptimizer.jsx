import { useRef, useState } from 'react';
import { useStudio } from '../lib/context.js';
import { api, errorMessage } from '../lib/api.js';
import { LANGUAGES } from '../../../shared/catalog.js';
import {
  dataUrlToBase64,
  extractVideoFrames,
  formatBytes,
  formatTime,
  validateVideoFile,
} from '../lib/media.js';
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
  TagList,
} from '../components/ui.jsx';

const REEL_PLATFORMS = ['Instagram', 'YouTube Shorts', 'TikTok', 'YouTube', 'Facebook'];
const GOALS = [
  'Maximize watch time',
  'Get saves and shares',
  'Drive profile visits',
  'Generate comments',
  'Promote a product or service',
];

function packToText(result) {
  return [
    result.hooks?.length ? `HOOKS:\n${result.hooks.map((hook, index) => `${index + 1}. ${hook}`).join('\n')}` : '',
    result.caption ? `CAPTION:\n${result.caption}` : '',
    result.hashtags?.length ? `HASHTAGS:\n${result.hashtags.join(' ')}` : '',
    result.keywords?.length ? `KEYWORDS:\n${result.keywords.join(', ')}` : '',
    result.cta ? `CTA:\n${result.cta}` : '',
    result.postingNotes?.length ? `NOTES:\n${result.postingNotes.map((note) => `- ${note}`).join('\n')}` : '',
    'Not published by VelCapHash. Copy this pack into your platform app.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function ReelOptimizer() {
  const { notify, saveIdea, recordStat, status } = useStudio();
  const fileInput = useRef(null);
  const [file, setFile] = useState(null);
  const [meta, setMeta] = useState(null);
  const [frames, setFrames] = useState([]);
  const [sampling, setSampling] = useState(false);
  const [sampleError, setSampleError] = useState('');
  const [form, setForm] = useState({
    transcript: '',
    platform: 'Instagram',
    language: 'English',
    goal: GOALS[0],
  });
  const [result, setResult] = useState(null);
  const [metaResult, setMetaResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function chooseVideo(event) {
    const selected = event.target.files?.[0];
    if (!selected) return;
    const validation = validateVideoFile(selected);
    if (validation) {
      setSampleError(validation);
      event.target.value = '';
      return;
    }
    setFile(selected);
    setMeta(null);
    setFrames([]);
    setSampleError('');
    setResult(null);
    setSampling(true);
    try {
      const extracted = await extractVideoFrames(selected, { count: 4, maxWidth: 960, quality: 0.72 });
      setFrames(extracted.frames);
      setMeta(extracted.meta);
      notify(`Sampled ${extracted.frames.length} frames locally — only stills are sent to the server`);
    } catch (extractError) {
      setSampleError(
        `${extractError.message} Try an MP4 (H.264) file, or skip the video and paste a transcript.`,
      );
    } finally {
      setSampling(false);
    }
  }

  function clearVideo() {
    setFile(null);
    setMeta(null);
    setFrames([]);
    setSampleError('');
    if (fileInput.current) fileInput.current.value = '';
  }

  async function analyze(event) {
    event?.preventDefault();
    if (!form.transcript.trim() && !frames.length) {
      setError('Upload a video to sample frames or paste a transcript before analyzing.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.optimize({
        ...form,
        frames: frames.map((frame) => ({
          mime: frame.mime,
          data: dataUrlToBase64(frame.dataUrl),
          atSeconds: frame.atSeconds,
        })),
        video: meta
          ? {
              name: meta.name,
              duration: meta.duration,
              size: meta.size,
              width: meta.width,
              height: meta.height,
            }
          : null,
      });
      setResult(data);
      setMetaResult(data);
      recordStat('reelsOptimized');
      notify('Reel optimization pack ready');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function savePack() {
    if (!result) return;
    saveIdea({
      type: 'optimization',
      title: `Reel pack · ${result.platform}${meta?.name ? ` · ${meta.name}` : ''}`,
      summary: result.caption,
      body: packToText(result),
      payload: result,
      source: 'Reel Optimizer',
    });
  }

  const canAnalyze = Boolean(form.transcript.trim() || frames.length);

  return (
    <div className="page">
      <SectionHeader
        eyebrow="SHORT-FORM PERFORMANCE"
        title="Reel Optimizer"
        description="Upload a video or paste a transcript to get hooks, captions, hashtags, keywords and a ready-to-paste preview. VelCapHash does not publish to Instagram or any platform."
        actions={<Badge tone="gold">Draft pack</Badge>}
      />

      <Notice tone="warning" title="No auto-publishing" icon="shield">
        This tool prepares copy only. It does not connect to Instagram, upload, schedule or post. Videos are
        not uploaded to the server — frame stills are sampled locally in your browser and sent for analysis.
      </Notice>

      <div className="split-grid reel-grid">
        <Card className="form-card">
          <form onSubmit={analyze}>
            <div className="card-heading">
              <div>
                <div className="eyebrow">VIDEO INPUT</div>
                <h2>Upload and sample</h2>
              </div>
              <Icon name="film" size={20} className="heading-icon" />
            </div>

            <label className={`upload-zone ${sampling ? 'is-busy' : ''}`}>
              <input
                ref={fileInput}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg"
                onChange={chooseVideo}
                disabled={sampling}
              />
              <span className="upload-icon">
                <Icon name={file ? 'refresh' : 'upload'} size={22} />
              </span>
              <strong>{file ? 'Choose a different video' : 'Choose a video'}</strong>
              <small>MP4, WebM, MOV · up to 100MB · 4 frames sampled in your browser</small>
            </label>

            {sampling ? (
              <div className="sampling-row">
                <span className="spinner spinner-sm" />
                <span>Reading video and sampling four frames locally…</span>
              </div>
            ) : null}

            {sampleError ? <ErrorBanner message={sampleError} onDismiss={() => setSampleError('')} /> : null}

            {file ? (
              <div className="video-file">
                <div className="video-file-info">
                  <Icon name="film" size={18} />
                  <div>
                    <strong>{file.name}</strong>
                    <small>
                      {formatBytes(file.size)}
                      {meta ? ` · ${formatTime(meta.duration)} · ${meta.width}×${meta.height}` : ''}
                    </small>
                  </div>
                </div>
                <button type="button" className="icon-btn" onClick={clearVideo} aria-label="Remove video">
                  <Icon name="close" size={16} />
                </button>
              </div>
            ) : null}

            {frames.length ? (
              <div className="frame-strip" aria-label="Sampled video frames">
                {frames.map((frame, index) => (
                  <figure key={`${frame.atSeconds}-${index}`}>
                    <img src={frame.dataUrl} alt={`Sampled frame at ${frame.atSeconds} seconds`} />
                    <figcaption>{formatTime(frame.atSeconds)}</figcaption>
                  </figure>
                ))}
              </div>
            ) : null}

            <label className="field">
              <span>Transcript or spoken content <small>optional but recommended</small></span>
              <textarea
                rows={6}
                value={form.transcript}
                onChange={(event) => update('transcript', event.target.value)}
                placeholder="Paste what is said in the video. With a transcript, hooks and captions are far more accurate."
                maxLength={30000}
              />
              <span className="char-count">{form.transcript.length.toLocaleString()} / 30,000</span>
            </label>

            <div className="two-col">
              <label className="field">
                <span>Platform</span>
                <select value={form.platform} onChange={(event) => update('platform', event.target.value)}>
                  {REEL_PLATFORMS.map((platform) => (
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
              <span>Primary goal</span>
              <select value={form.goal} onChange={(event) => update('goal', event.target.value)}>
                {GOALS.map((goal) => (
                  <option key={goal}>{goal}</option>
                ))}
              </select>
            </label>

            <ErrorBanner message={error} onDismiss={() => setError('')} />
            <Button type="submit" icon="spark" loading={busy} disabled={!canAnalyze} full>
              Optimize this reel
            </Button>
            {!canAnalyze ? (
              <p className="fine-print">Add a video or transcript to enable optimization.</p>
            ) : (
              <p className="fine-print">
                Sends {frames.length ? `${frames.length} still frame${frames.length === 1 ? '' : 's'}` : 'the transcript'} to your
                configured AI provider. No publishing integration is active.
                {status && !status.ai?.text?.configured ? ' Text AI is not configured yet.' : ''}
              </p>
            )}
          </form>
        </Card>

        <div className="result-column" aria-live="polite">
          {busy ? (
            <LoadingPanel
              title="Analyzing the reel…"
              description="Writing alternative hooks, a paste-ready caption, hashtags, search keywords and practical notes."
            />
          ) : result ? (
            <Card className="reel-result">
              <div className="card-heading">
                <div>
                  <div className="eyebrow">OPTIMIZATION PACK</div>
                  <h2>Ready for your caption box</h2>
                  <div className="script-badges">
                    <Badge tone="gold">Draft · not published</Badge>
                    <Badge tone="neutral">{result.platform}</Badge>
                    <Badge tone="neutral">{result.language}</Badge>
                  </div>
                </div>
                <div className="script-actions">
                  <CopyButton text={packToText(result)} label="Copy pack" />
                  <Button variant="ghost" size="sm" icon="bookmark" onClick={savePack}>
                    Save
                  </Button>
                </div>
              </div>

              <section className="script-section">
                <div className="section-line">
                  <h3>Hook options</h3>
                  <Badge tone="neutral">{result.hooks?.length || 0}</Badge>
                </div>
                <div className="hook-list">
                  {(result.hooks || []).map((hook, index) => (
                    <div className="hook-option" key={`${hook}-${index}`}>
                      <span className="hook-index">{index + 1}</span>
                      <p>{hook}</p>
                      <CopyButton text={hook} />
                    </div>
                  ))}
                </div>
              </section>

              {result.caption ? (
                <section className="script-section">
                  <div className="section-line">
                    <h3>Caption</h3>
                    <CopyButton text={result.caption} />
                  </div>
                  <p className="copy-block">{result.caption}</p>
                </section>
              ) : null}

              <div className="script-lower-grid">
                {result.hashtags?.length ? (
                  <div className="mini-panel">
                    <div className="section-line">
                      <h3>Hashtags</h3>
                      <CopyButton text={result.hashtags.join(' ')} />
                    </div>
                    <TagList items={result.hashtags} />
                  </div>
                ) : null}
                {result.keywords?.length ? (
                  <div className="mini-panel">
                    <div className="section-line">
                      <h3>Search keywords</h3>
                      <CopyButton text={result.keywords.join(', ')} />
                    </div>
                    <TagList items={result.keywords} />
                  </div>
                ) : null}
              </div>

              {result.cta ? (
                <div className="mini-panel">
                  <div className="section-line">
                    <h3>Call to action</h3>
                    <CopyButton text={result.cta} />
                  </div>
                  <p>{result.cta}</p>
                </div>
              ) : null}

              <section className="script-section">
                <div className="section-line">
                  <h3>Post preview</h3>
                  <CopyButton text={result.postPreview} label="Copy preview" />
                </div>
                <div className="post-preview">
                  <div className="phone-frame">
                    <div className="phone-head">
                      <span className="avatar">V</span>
                      <div>
                        <strong>your_channel</strong>
                        <small>{result.platform} · draft preview</small>
                      </div>
                      <Icon name="layers" size={15} />
                    </div>
                    <div className="phone-media">
                      {frames[0] ? (
                        <img src={frames[0].dataUrl} alt="Sampled cover frame" />
                      ) : (
                        <div className="phone-media-empty">
                          <Icon name="film" size={26} />
                          <span>No frame sampled</span>
                        </div>
                      )}
                      <span className="draft-ribbon">DRAFT</span>
                    </div>
                    <div className="phone-body">
                      <p>{result.caption || result.postPreview}</p>
                      <div className="phone-tags">{(result.hashtags || []).slice(0, 12).join(' ')}</div>
                    </div>
                  </div>
                  <div className="preview-notes">
                    <strong>Not publishing</strong>
                    <p>
                      This is a visual preview of the copy. Copy it into Instagram, YouTube or TikTok
                      yourself.
                    </p>
                    {result.postingNotes?.length ? (
                      <ul>
                        {result.postingNotes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              </section>

              {result.visualRead ? (
                <details className="script-details">
                  <summary>What the AI observed in the frames</summary>
                  <p>{result.visualRead}</p>
                </details>
              ) : null}

              <ProviderLine provider={metaResult?.provider} basis={metaResult?.basis} />
              <div className="result-footer-actions">
                <Button variant="secondary" size="sm" icon="refresh" onClick={() => analyze()} loading={busy}>
                  Regenerate pack
                </Button>
                <CopyButton text={packToText(result)} label="Copy everything" variant="ghost" />
              </div>
            </Card>
          ) : (
            <EmptyState
              icon="film"
              title="Your optimization pack appears here"
              description="Add a video or transcript, choose a platform, then optimize. You'll get hooks, captions, tags, keywords and a post preview."
            />
          )}
        </div>
      </div>
    </div>
  );
}
