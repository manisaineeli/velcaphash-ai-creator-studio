import { useMemo, useRef, useState } from 'react';
import { useStudio } from '../lib/context.js';
import { api, errorMessage } from '../lib/api.js';
import {
  ASSET_TYPES,
  LANGUAGES,
  PALETTE_OPTIONS,
  QUALITY_OPTIONS,
  RATIOS,
  STYLE_OPTIONS,
  targetSizeFor,
} from '../../../shared/catalog.js';
import {
  dataUrlToFile,
  downloadGeneratedImage,
  extractVideoFrames,
  formatBytes,
  validateImageFile,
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
} from '../components/ui.jsx';

function fileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The selected image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function ratioCss(ratio) {
  const [width, height] = String(ratio || '1:1').split(':').map(Number);
  return width && height ? `${width} / ${height}` : '1 / 1';
}

export function ThumbnailStudio() {
  const { notify, recordStat, status } = useStudio();
  const imageInput = useRef(null);
  const videoInput = useRef(null);
  const [assetId, setAssetId] = useState('youtube-thumbnail');
  const [ratio, setRatio] = useState('16:9');
  const [form, setForm] = useState({
    brand: 'VelCapHash',
    headline: '',
    subtext: '',
    script: '',
    brief: '',
    style: 'Cinematic premium',
    palette: 'Deep green and gold',
    quality: 'high',
    language: 'English',
    autoHeadline: true,
  });
  const [transparent, setTransparent] = useState(false);
  const [reference, setReference] = useState(null);
  const [refBusy, setRefBusy] = useState(false);
  const [refError, setRefError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [downloadBusy, setDownloadBusy] = useState('');

  const asset = useMemo(() => ASSET_TYPES.find((item) => item.id === assetId) || ASSET_TYPES[0], [assetId]);
  const target = useMemo(() => targetSizeFor(asset, ratio), [asset, ratio]);
  const isLogo = Boolean(asset.logo);
  const resultIsLogo = result?.assetId === 'brand-logo';

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function chooseAsset(nextId) {
    const next = ASSET_TYPES.find((item) => item.id === nextId) || ASSET_TYPES[0];
    setAssetId(next.id);
    setRatio(next.ratio);
    if (!next.logo) setTransparent(false);
  }

  async function handleImageReference(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const validation = validateImageFile(file);
    if (validation) {
      setRefError(validation);
      return;
    }
    setRefError('');
    setRefBusy(true);
    try {
      const dataUrl = await fileAsDataUrl(file);
      setReference({ kind: 'image', file, preview: dataUrl, name: file.name, note: 'Image reference' });
    } catch (readError) {
      setRefError(readError.message);
    } finally {
      setRefBusy(false);
    }
  }

  async function handleVideoReference(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const validation = validateVideoFile(file);
    if (validation) {
      setRefError(validation);
      return;
    }
    setRefError('');
    setRefBusy(true);
    try {
      const { frames, meta } = await extractVideoFrames(file, {
        fractions: [0.32],
        maxWidth: 1280,
        quality: 0.85,
      });
      const frame = frames[0];
      const frameFile = dataUrlToFile(frame.dataUrl, 'video-reference-frame.jpg');
      setReference({
        kind: 'video',
        file: frameFile,
        preview: frame.dataUrl,
        name: file.name,
        note: `Frame at ${frame.atSeconds}s from your video · ${formatBytes(file.size)}`,
        meta,
      });
      notify('Reference frame extracted in your browser');
    } catch (extractError) {
      setRefError(`${extractError.message} Try an MP4 (H.264) file or upload a still image instead.`);
    } finally {
      setRefBusy(false);
    }
  }

  async function generate(event) {
    event?.preventDefault();
    if (!form.script.trim() && !form.brief.trim() && !form.headline.trim() && !form.brand.trim()) {
      setError('Add a script, headline, creative brief or brand name before generating.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('assetType', asset.id);
      body.append('ratio', ratio);
      body.append('brand', form.brand);
      body.append('headline', form.headline);
      body.append('subtext', form.subtext);
      body.append('script', form.script);
      body.append('prompt', form.brief);
      body.append('style', form.style);
      body.append('palette', form.palette);
      body.append('quality', form.quality);
      body.append('language', form.language);
      body.append('transparent', String(isLogo && transparent));
      body.append('autoHeadline', String(form.autoHeadline));
      if (reference?.file) body.append('reference', reference.file);
      const data = await api.generateThumbnail(body);
      setResult(data);
      recordStat('imagesGenerated');
      notify('Image generated');
      if (data.warnings?.length) notify(data.warnings[0], 'info');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function download(format) {
    if (!result) return;
    setDownloadBusy(format);
    setError('');
    try {
      const filename = await downloadGeneratedImage(result, format);
      notify(`Downloaded ${filename}`);
    } catch (downloadError) {
      setError(downloadError.message);
    } finally {
      setDownloadBusy('');
    }
  }

  return (
    <div className="page">
      <SectionHeader
        eyebrow="VISUAL STUDIO"
        title="Thumbnail Studio"
        description="Generate YouTube thumbnails, Reel and Shorts covers, social cover photos and brand logos. Images are centre-cropped to the exact ratio you choose on download."
        actions={<Badge tone="gold">Image generation</Badge>}
      />

      {status && !status.ai?.image?.configured ? (
        <Notice tone="warning" title="Image AI is not configured" icon="alert">
          Generation will return a setup error until the server owner adds an image provider key. Text
          providers are separate — see AI Setup.
        </Notice>
      ) : null}

      <div className="studio-split thumbnail-split">
        <Card className="form-card thumbnail-form">
          <form onSubmit={generate}>
            <div className="card-heading">
              <div>
                <div className="eyebrow">ASSET BRIEF</div>
                <h2>Design your asset</h2>
              </div>
              <Icon name="image" size={20} className="heading-icon" />
            </div>

            <div className="two-col">
              <label className="field">
                <span>Asset type</span>
                <select value={assetId} onChange={(event) => chooseAsset(event.target.value)}>
                  {ASSET_TYPES.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Output ratio</span>
                <select value={ratio} onChange={(event) => setRatio(event.target.value)}>
                  {RATIOS.map((item) => (
                    <option value={item.value} key={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="format-strip">
              <span>OUTPUT</span>
              <strong>
                {ratio} · {target.width}×{target.height}px
              </strong>
              <span className="format-note">Cropped on download</span>
            </div>

            <div className="form-subhead">
              <span>Copy & identity</span>
            </div>
            <div className="two-col">
              <label className="field">
                <span>{isLogo ? 'Brand name / wordmark' : 'Brand or channel name'}</span>
                <input
                  value={form.brand}
                  onChange={(event) => update('brand', event.target.value)}
                  placeholder="VelCapHash"
                  maxLength={120}
                />
              </label>
              <label className="field">
                <span>Headline / logo wording</span>
                <input
                  value={form.headline}
                  onChange={(event) => update('headline', event.target.value)}
                  placeholder={isLogo ? 'Optional if the brand name is enough' : 'Big thumbnail words'}
                  maxLength={140}
                />
              </label>
            </div>
            {!isLogo ? (
              <div className="two-col">
                <label className="field">
                  <span>Subtext <small>optional</small></span>
                  <input
                    value={form.subtext}
                    onChange={(event) => update('subtext', event.target.value)}
                    placeholder="Small supporting words"
                    maxLength={80}
                  />
                </label>
                <label className="field">
                  <span>Text language</span>
                  <select value={form.language} onChange={(event) => update('language', event.target.value)}>
                    {LANGUAGES.map((language) => (
                      <option key={language}>{language}</option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}

            <label className="field">
              <span>Script or video content <small>recommended</small></span>
              <textarea
                rows={5}
                value={form.script}
                onChange={(event) => update('script', event.target.value)}
                placeholder="Paste the script so the image matches the actual content. If you leave the headline empty, the studio can create one."
                maxLength={12000}
              />
              <span className="char-count">{form.script.length.toLocaleString()} / 12,000</span>
            </label>

            <label className="check-field">
              <input
                type="checkbox"
                checked={form.autoHeadline}
                onChange={(event) => update('autoHeadline', event.target.checked)}
              />
              <span>
                <strong>Generate a short headline from the script</strong>
                <small>
                  Uses your text provider. If text AI is unavailable, a headline is derived from the
                  script instead.
                </small>
              </span>
            </label>

            <div className="form-subhead">
              <span>Visual direction</span>
            </div>
            <label className="field">
              <span>Creative brief <small>optional</small></span>
              <textarea
                rows={3}
                value={form.brief}
                onChange={(event) => update('brief', event.target.value)}
                placeholder="e.g. mythological warrior in a torch-lit temple, dramatic side light, strong focal point"
                maxLength={2500}
              />
            </label>
            <div className="two-col">
              <label className="field">
                <span>Visual style</span>
                <select value={form.style} onChange={(event) => update('style', event.target.value)}>
                  {STYLE_OPTIONS.map((style) => (
                    <option key={style}>{style}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Palette</span>
                <select value={form.palette} onChange={(event) => update('palette', event.target.value)}>
                  {PALETTE_OPTIONS.map((palette) => (
                    <option key={palette}>{palette}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="two-col">
              <label className="field">
                <span>Quality</span>
                <select value={form.quality} onChange={(event) => update('quality', event.target.value)}>
                  {QUALITY_OPTIONS.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {isLogo ? (
                <label className="check-field inline-check">
                  <input
                    type="checkbox"
                    checked={transparent}
                    onChange={(event) => setTransparent(event.target.checked)}
                  />
                  <span>
                    <strong>Transparent PNG</strong>
                    <small>When the image provider supports it</small>
                  </span>
                </label>
              ) : (
                <div className="field-slot">
                  <span className="slot-label">Text accuracy</span>
                  <p className="slot-note">AI lettering can vary. Regenerate if a word is misspelled.</p>
                </div>
              )}
            </div>

            <div className="form-subhead">
              <span>Reference (optional)</span>
            </div>
            <div className="reference-actions">
              <button
                type="button"
                className="upload-mini"
                onClick={() => imageInput.current?.click()}
                disabled={refBusy}
              >
                <Icon name="image" size={18} />
                <span>Image reference</span>
                <small>PNG, JPEG, WebP · max 10MB</small>
              </button>
              <button
                type="button"
                className="upload-mini"
                onClick={() => videoInput.current?.click()}
                disabled={refBusy}
              >
                <Icon name="film" size={18} />
                <span>Video reference frame</span>
                <small>Sample one frame · max 100MB</small>
              </button>
              <input
                ref={imageInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageReference}
                hidden
              />
              <input
                ref={videoInput}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-m4v"
                onChange={handleVideoReference}
                hidden
              />
            </div>
            {refBusy ? (
              <div className="sampling-row">
                <span className="spinner spinner-sm" />
                <span>Reading reference in your browser…</span>
              </div>
            ) : null}
            {refError ? <ErrorBanner message={refError} onDismiss={() => setRefError('')} /> : null}
            {reference ? (
              <div className="reference-preview">
                <img src={reference.preview} alt="Reference preview" />
                <div>
                  <Badge tone="neutral">{reference.kind === 'video' ? 'Video frame' : 'Image'}</Badge>
                  <strong>{reference.name}</strong>
                  <small>{reference.note}</small>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setReference(null)}
                  aria-label="Remove reference"
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ) : null}

            <ErrorBanner message={error} onDismiss={() => setError('')} />
            <Button type="submit" icon="spark" loading={busy} full>
              {result ? 'Generate another version' : 'Generate image'}
            </Button>
            <p className="fine-print">
              One click makes one image request and is billed by your image provider. Full videos are never
              uploaded; only the sampled reference frame is sent.
            </p>
          </form>
        </Card>

        <div className="result-column" aria-live="polite">
          {busy ? (
            <LoadingPanel
              title="Creating your visual…"
              description="Interpreting the brief, composing the focal point and rendering the final ratio."
            />
          ) : result ? (
            <Card className="image-result">
              <div className="card-heading">
                <div>
                  <div className="eyebrow">GENERATED IMAGE</div>
                  <h2>{result.assetType}</h2>
                  <div className="script-badges">
                    <Badge tone="gold">AI-generated</Badge>
                    <Badge tone="neutral">{result.ratio}</Badge>
                    <Badge tone="neutral">
                      {result.targetSize?.width}×{result.targetSize?.height}
                    </Badge>
                    {result.copySource === 'ai' ? <Badge tone="ok">AI headline</Badge> : null}
                  </div>
                </div>
                <div className="script-actions">
                  <CopyButton text={result.prompt} label="Copy prompt" />
                </div>
              </div>

              {result.warnings?.length ? (
                <Notice tone="warning" title="Generation note" icon="info">
                  {result.warnings.map((warning) => (
                    <span key={warning}>{warning}</span>
                  ))}
                </Notice>
              ) : null}

              <div
                className={`generated-frame ${resultIsLogo ? 'is-logo' : ''} ${
                  resultIsLogo && result.transparent ? 'is-transparent' : ''
                }`}
                style={{ aspectRatio: ratioCss(result.ratio) }}
              >
                <img
                  src={`data:${result.mimeType};base64,${result.image}`}
                  alt={`Generated ${result.assetType}`}
                />
              </div>

              <div className="image-meta">
                <div>
                  <span>Headline</span>
                  <strong>{result.headline || 'No headline text'}</strong>
                </div>
                <div>
                  <span>Provider</span>
                  <strong>{result.provider}</strong>
                </div>
                <div>
                  <span>Model</span>
                  <strong>{result.model}</strong>
                </div>
                <div>
                  <span>Reference</span>
                  <strong>{result.referenceUsed ? 'Used' : 'Not used'}</strong>
                </div>
              </div>

              <div className="download-row">
                <Button icon="download" loading={downloadBusy === 'png'} onClick={() => download('png')}>
                  Download PNG
                </Button>
                <Button
                  variant="secondary"
                  icon="download"
                  loading={downloadBusy === 'jpeg'}
                  onClick={() => download('jpeg')}
                >
                  Download JPG
                </Button>
                <Button variant="ghost" icon="refresh" onClick={() => generate()} loading={busy}>
                  Variation
                </Button>
              </div>
              <p className="fine-print">
                Downloads are centre-cropped to exactly {result.targetSize?.width}×
                {result.targetSize?.height}px at the selected {result.ratio} ratio.
              </p>

              {result.notes?.length ? (
                <details className="script-details">
                  <summary>Provider notes</summary>
                  <ul className="notes-list">
                    {result.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </details>
              ) : null}

              <details className="script-details">
                <summary>Image prompt used</summary>
                <pre className="prompt-block">{result.prompt}</pre>
              </details>

              <ProviderLine provider={{ name: result.provider, model: result.model }} basis={result.basis} />
            </Card>
          ) : (
            <div className="canvas-empty">
              <EmptyState
                icon="image"
                title="Your canvas is ready"
                description="Fill in the brief and generate. Your image will appear here with PNG and JPG downloads at the exact ratio."
              />
              <div className="canvas-art" aria-hidden="true">
                <span>✦</span>
                <strong>
                  VEL
                  <br />
                  CAP
                  <br />
                  HASH
                </strong>
                <small>IMAGE STUDIO</small>
                <span>✧</span>
              </div>
              <div className="canvas-presets">
                <span>16:9 Thumbnail</span>
                <span>9:16 Reel</span>
                <span>1:1 Logo</span>
                <span>4:5 Post</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
