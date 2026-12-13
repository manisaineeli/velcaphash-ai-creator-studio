# VelCapHash AI Creator Growth Studio

A full-stack creator workspace for **idea research, scripts, reels, thumbnails and a local ideas vault**.
It keeps AI output honestly labelled, keeps provider keys on the server, and never pretends to publish for you.

- **Frontend:** React 19 + Vite 6
- **Backend:** Node.js 20+ / Express 4
- **AI:** OpenAI-compatible, Anthropic or Gemini for text; OpenAI, Gemini or Stability for images
- **Optional research:** YouTube Data API v3 and Reddit (OAuth or public JSON fallback)
- **Storage:** browser `localStorage` for the Ideas Vault; no database and no account system

> AI drafts are hypotheses, not verified facts or guaranteed reach. Verified research data is shown
> separately and only when a real public API returned it.

---

## Features

| Area | What works |
| --- | --- |
| **Dashboard** | Live provider status, saved-idea counts, recent vault items and links into every workflow |
| **Viral Finder** | 8/10/12 filmable idea hypotheses with hooks, formats and keywords; optional verified public-signal scan |
| **Story Studio** | Script Studio, Topic Finder (8 topics), Ideas Lab (10 ideas) and Social Trends |
| **Script Studio** | Hook, scene breakdown, narration, full script, CTA, hashtags, SEO title/description, copy, `.txt` download, save, regenerate |
| **Topic Finder** | Eight niche topic angles with audience promises; copy, save, or send straight to Script Studio |
| **Ideas Lab** | Ten distinct idea formats; copy, save, or build a script |
| **Social Trends** | Optional verified YouTube/Reddit signals, kept separate from AI hypotheses and recommendations |
| **Reel Optimizer** | Upload a video (frames sampled in-browser), optional transcript, hooks, caption, hashtags, keywords, CTA, post preview, copy and regenerate |
| **Thumbnail Studio** | YouTube thumbnails, Reel/Shorts covers, square/portrait posts, channel banners, Facebook/social covers, brand logos; ratio presets; script, image or video-frame reference; PNG/JPG download |
| **Ideas Vault** | Save AI output, add custom ideas, search/filter, delete with confirmation, use in Script Studio, JSON export/import, legacy localStorage migration |
| **AI Setup** | Shows which server-side providers are connected and which environment variables are missing, without exposing secrets |
| **Languages** | English, Telugu, Telugu-English and Hindi-English across Story Studio workflows |

The app does **not** auto-publish, schedule posts, bypass platform limits, provide “unlimited” AI,
or fabricate a successful image when no provider is configured. Missing configuration returns a
clear setup error.

---

## Architecture

```text
Browser (React/Vite)
  ├─ sign-in screen + account menu (httpOnly session cookie)
  ├─ Ideas Vault synced to the signed-in account (JSON export/import)
  ├─ image preview, centre-crop and PNG/JPG download
  └─ video frame sampling (canvas, local only)
          │  JSON / multipart HTTPS + session cookie
          ▼
Express API (Node >= 24)
  ├─ accounts: scrypt passwords, hashed session tokens, invite-only registration,
  │   per-user + global daily AI quotas, admin team/invite management (SQLite)
  ├─ validation, rate limiting, CORS, Helmet, upload magic-byte checks
  ├─ AI provider adapters (server-only API keys)
  │    ├─ text: OpenAI-compatible | Anthropic | Gemini
  │    └─ image: OpenAI | Gemini | Stability
  └─ optional verified research: YouTube Data API / Reddit
```

### Why the app is split this way

API keys must never reach the browser. Vite embeds every `VITE_*` value into public JavaScript, so
**provider keys are server environment variables only**.

For the simplest deployment, Express serves both the API and the built React app on one origin.
For a split deployment, the React build can live on GitHub Pages while Express runs on Render,
Railway, Fly.io, a VPS or Docker. **GitHub Pages cannot host Express or protect an API key.**

---

## Requirements

- Node.js **24 or newer** (required for the built-in `node:sqlite` account store; `.nvmrc` is included)
- npm
- At least one AI provider key for generation (optional for browsing the UI)
- Optional: YouTube/Reddit credentials for verified trend data

No real API keys are included in this repository or its ZIP archive.

---

## Local setup

```bash
# 1. Install exact locked dependencies
npm ci

# 2. Create the server environment file
cp .env.example .env
# Edit .env: add at least one text key and one image key, plus the first
# administrator (used once, on first boot with an empty database):
#   ADMIN_EMAIL=you@example.com
#   ADMIN_PASSWORD=at-least-10-characters
# For throwaway local browsing without accounts, set AUTH_REQUIRED=0 instead.

# 3. Run API on :8787 and Vite on :5173
npm run dev
```

Open <http://localhost:5173>. The Vite dev server proxies `/api` to `http://localhost:8787`.
Sign in with the bootstrap admin, then use the **Team** page to create invite
codes for your members (20+ accounts are fine — quotas below keep the shared
provider key safe).

Production-style local run:

```bash
npm run build
npm start
# Open http://localhost:8787
```

Useful commands:

```bash
npm test        # Node test runner: API/provider/vault tests
npm run build   # production React build into client/dist
npm run check   # tests + build
```

---

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

### Server basics

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | Express port |
| `NODE_ENV` | `development` | `production` disables localhost CORS auto-allow and tightens behavior |
| `ALLOWED_ORIGINS` | empty | Comma-separated exact browser origins allowed to call a split-deployment API, e.g. `https://you.github.io` |
| `TRUST_PROXY` | empty | Set `1` only behind a trusted reverse proxy (Render/Railway/nginx) so per-IP rate limits work |

`ALLOWED_ORIGINS` entries must be **origins only**, not paths: `https://name.github.io`, not
`https://name.github.io/repo/`. Same-origin deployments do not need this variable.

### Text providers

`TEXT_PROVIDER=auto` selects the first configured provider in this order: **OpenAI → Anthropic → Gemini**.
Set it explicitly to `openai`, `anthropic` or `gemini` to pin one. An explicit provider that is not
configured reports a clear “not configured” status rather than silently using another account.

| Variable | Notes |
| --- | --- |
| `OPENAI_API_KEY` | Text and/or image, depending on which provider is selected |
| `OPENAI_BASE_URL` | Default `https://api.openai.com/v1`; can point at an OpenAI-compatible gateway |
| `TEXT_MODEL` | OpenAI text model (default `gpt-4o-mini`) |
| `ANTHROPIC_API_KEY` | Anthropic text + vision |
| `ANTHROPIC_MODEL` | Default `claude-sonnet-4-20250514` |
| `GEMINI_API_KEY` or `GOOGLE_API_KEY` | Gemini text + vision and/or image |
| `GEMINI_TEXT_MODEL` | Default `gemini-2.5-flash` |
| `AI_TIMEOUT_MS` | Text request timeout (default 90s) |
| `AI_MAX_RETRIES` | Transient retries, 0–4 (default 2); quota/auth/validation errors are never retried |

### Image providers

`IMAGE_PROVIDER=auto` selects the first configured provider in this order: **OpenAI → Gemini → Stability**.
Text and image providers are independent; for example, Anthropic can write scripts while Stability
renders images.

| Variable | Notes |
| --- | --- |
| `IMAGE_MODEL` | OpenAI image model (default `gpt-image-1`; `dall-e-3` also supported) |
| `GEMINI_IMAGE_MODEL` | Default `gemini-2.5-flash-image` |
| `STABILITY_API_KEY` | Stability Core image generation |
| `STABILITY_ENDPOINT` | Default Stability Core endpoint |
| `AI_IMAGE_TIMEOUT_MS` | Image timeout (default 180s) |

Provider capability differences are reported by `/api/status` and in generation notes:

- **OpenAI `gpt-image-1`:** reference images and transparent logo backgrounds where supported.
- **OpenAI DALL·E 3:** no reference-image input and no transparent background.
- **Gemini image:** reference image supported; transparent output is not reliable.
- **Stability Core:** no reference image and no transparency; approximate ratios may be centre-cropped.

The server verifies returned bytes are real PNG/JPEG/WebP data. SVG/HTML or an empty response is an
error, never a “successful placeholder”.

### Optional verified research

| Variable | Notes |
| --- | --- |
| `YOUTUBE_API_KEY` | YouTube Data API v3 public search/statistics |
| `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` | Reddit OAuth client-credentials flow |
| `REDDIT_PUBLIC_FALLBACK` | `1` by default; set `0` to disable unauthenticated Reddit JSON requests |
| `REDDIT_USER_AGENT` | Identify your app; replace the example contact |

Without these, Social Trends and Viral Finder scans still run but clearly show
**“No verified live data”** and label all interpretation as AI hypotheses.

### Limits and rates

| Variable | Default | Purpose |
| --- | --- | --- |
| `GENERAL_RATE_MAX` | `300` | General API requests per IP per 15 minutes |
| `AI_RATE_WINDOW_MINUTES` / `AI_RATE_MAX` | `10` / `40` | Text-AI requests per IP per window |
| `IMAGE_RATE_WINDOW_MINUTES` / `IMAGE_RATE_MAX` | `60` / `12` | Image requests per IP per window |
| `MAX_IMAGE_UPLOAD_MB` | `10` | Reference-image limit |
| `MAX_FRAMES` | `6` | Maximum sampled frames accepted by Reel Optimizer |
| `MAX_FRAME_MB` | `3` | Per-frame decoded limit |
| `JSON_LIMIT` | `12mb` | Express JSON body limit |

### Frontend build variables

Only needed for split deployments. Vite reads them from the repo-root `.env` or the CI process
environment.

| Variable | Example | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `https://velcaphash-api.onrender.com` | Backend origin **without** `/api`; client appends `/api/...` |
| `VITE_BASE_PATH` | `/my-repo/` | Public base path; GitHub project Pages needs a trailing slash |
| `VITE_DEV_API_URL` | `http://localhost:8787` | Optional Vite dev proxy target |

Never put `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `STABILITY_API_KEY` or any other
secret in a `VITE_*` variable.

---

## API endpoints

All endpoints return JSON except the generated image, which is returned as base64 inside JSON.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness + whether text/image providers are configured |
| `GET` | `/api/status` | Provider names/models/capabilities, social sources, limits, languages/assets (public) |
| `GET` | `/api/auth/config` | Whether sign-in is required (public) |
| `POST` | `/api/auth/login` | Sign in with email + password; sets the session cookie |
| `POST` | `/api/auth/register` | Create an account with an admin invite code |
| `POST` | `/api/auth/logout` | End the session |
| `GET` | `/api/auth/me` | Current user + today's usage/limits |
| `POST` | `/api/auth/password` | Change own password (signed-in) |
| `GET/POST` | `/api/vault` | List / add an item in the signed-in user's vault |
| `POST` | `/api/vault/import` | Import up to 500 items into the caller's vault |
| `DELETE` | `/api/vault/:id` · `/api/vault` | Delete one item / clear the caller's vault |
| `GET` | `/api/admin/users` | Admin: all accounts with today's usage |
| `PATCH` | `/api/admin/users/:id` | Admin: change role or disable/enable an account |
| `POST` | `/api/admin/users/:id/password` | Admin: reset a member's password |
| `GET/POST` | `/api/admin/invites` | Admin: list / create invite codes |
| `DELETE` | `/api/admin/invites/:code` | Admin: delete an invite code |
| `POST` | `/api/creator-ideas` | Viral Finder ideas (`niche`, `platform`, `audience`, `language`, `count`) |
| `POST` | `/api/story-generate` | Script, scenes, narration, CTA, hashtags and SEO |
| `POST` | `/api/storyfinder-topics` | Topic Finder (`count` default 8) |
| `POST` | `/api/storyfinder-ideas` | Ideas Lab (`count` default 10) |
| `POST` | `/api/storyfinder-social-trends` | Verified signals + separated AI hypotheses/recommendations |
| `POST` | `/api/optimize` | Reel pack from transcript and/or sampled frames |
| `POST` | `/api/thumbnail-generate` | Multipart image generation with optional reference |
| `GET` | `/api/thumbnail-assets` | Asset types, ratios, quality options |
| `GET/POST` | `/api/trends/verified` | Explicit verified-source scan (`niche`, `platform`) |
| `GET` | `/api/trends/sources` | Which optional research sources are configured |
| `POST` | `/api/generate-image` | Backwards-compatible alias for the original scaffold endpoint |

Errors use a consistent shape and do not leak stack traces or provider keys:

```json
{
  "error": "A helpful message.",
  "code": "provider_unavailable",
  "retryable": true
}
```

Transient network/5xx/timeout errors are retried with backoff. Quota exhaustion, invalid keys and
validation errors are **not** retried. Rate-limited responses include `Retry-After` and `retryAfter`.

---

## How the honest-data split works

**Viral Finder ideas and all Story Studio creative output** are AI hypotheses. They are labelled as
such in the API response (`basis`) and in the UI.

**Social Trends** always returns:

- `verified` — items actually retrieved from configured public APIs, plus source notes/errors
- `hypotheses` — AI interpretation, always marked speculative
- `recommendations` — suggested actions, not verified facts

Modes are explicit: `verified+ai`, `verified-only` or `ai-only`. If a public API is unavailable or
unconfigured, the app does not claim that a trend was verified. If AI analysis fails while verified
data exists, the endpoint still returns the retrieved sources with a visible warning.

---

## Security notes

- Provider keys are read only by Express; `/api/status` exposes provider names/models, never keys.
- Helmet security headers and a restrictive Content Security Policy are enabled.
- CORS defaults to same-origin; split deployments require an exact `ALLOWED_ORIGINS` allow-list.
- Every AI request is validated and length-limited. Unknown fields are ignored.
- Reference images: MIME allow-list, magic-byte check and size limit. Video frames: count, per-frame
  base64 size and magic-byte checks. Videos are not uploaded; only sampled JPEG stills are sent.
- Per-IP rate limits protect general, text and image routes.
- Provider errors are sanitized; stack traces are logged server-side but never returned.
- React renders all AI text as text (no `dangerouslySetInnerHTML`).
- **Accounts are required by default** (`AUTH_REQUIRED=1`): invite-only registration, scrypt-hashed
  passwords, hashed session tokens in `httpOnly` cookies, and per-user + global daily AI quotas so
  one member cannot drain the shared provider key. The first administrator is bootstrapped from
  `ADMIN_EMAIL`/`ADMIN_PASSWORD` on first boot. `AUTH_REQUIRED=0` (single local account) is for
  development/tests only — never production.

---

## Data, privacy and the Ideas Vault

Accounts, sessions, invites, usage events and vault items live in one SQLite file
(`DATA_DIR/velcaphash.sqlite`, default `./data/`). **Point `DATA_DIR` at persistent storage**
in production (Railway volume, Render disk, VPS folder) or accounts reset on redeploy.

The vault is **server-synced per account**: sign in on any device and the same Ideas Vault is
there. Only the signed-in owner can read or delete their items (enforced by `user_id` on every
query and covered by tests). Changes are optimistic in the UI and rolled back with a sync error
if the server rejects them.

Pre-account browser vaults are handled safely:

- Ideas from the old local-only version (`velcaphash.vault.v2` and legacy keys `velcaphash-ideas`,
  `velcaphash_ideas`, `velcaphashIdeas`, `vc_ideas_vault`, `ideasVault`, `velocityhash.ideas`) are
  **never uploaded automatically**. The Vault page offers an explicit “Import into my account”
  button, so one person's leftovers on a shared browser cannot silently land in another account.
- After a successful import the browser copies are removed.
- Imports are capped at 500 items (file ≤ 5MB in the UI). Export is capped at 500 items.
- Identical copies are skipped; two saves with the same title but different notes are both kept.

AI requests send only the fields visible in the form (brief, transcript, sampled frames, reference
image) to the selected provider. Review each provider’s data policy for your use case.

---

## Testing

The included test suite uses Node’s built-in test runner and a local mock provider server, so it does
not need real API keys or network access.

```bash
npm test
npm run build
```

Verified on **2026-12-13** (Node 26.13.1 in the build environment):

- **36 tests passed, 0 failed** in ~3.2s
- Production Vite build succeeded
- Production smoke test with a real on-disk database: bootstrap admin created, bad login 401,
  good login + `/api/auth/me` 200, unauthenticated AI call 401, vault add/list persisted across
  a server restart, admin users/invites endpoints 200

The tests cover all seven AI endpoints, missing-provider setup errors, validation, same-origin and
allow-list CORS, preflight handling, rate-limit responses, invalid provider keys, quota errors not
being retried, transient 5xx retry, thumbnail generation/legacy alias, static serving, vault
export/import/migration, and the multi-user flows: invite registration, duplicate-email and
bad-invite rejection, vault isolation between accounts, admin-only endpoints, per-user daily
quotas, disable/reset revoking sessions, password change, logout and self-lockout protection.

**Not tested here:** calls to real OpenAI/Anthropic/Gemini/Stability accounts (no credentials in the
build environment), real browser click-through or screenshot testing (no browser automation), actual
video decoding in a specific browser, GitHub Actions execution, Render deployment and Docker image
build. Those require the target environment and provider keys; see “Known limitations”.

---

## Deployment

### Option A — single origin on Render (recommended)

`render.yaml` deploys one Node web service that serves both the API and the built frontend.

1. Push this project to GitHub.
2. In Render: **New → Blueprint**, select the repository. Render reads `render.yaml`.
3. Fill the prompted secrets: at minimum `OPENAI_API_KEY` (text + image) or a text key plus
   `GEMINI_API_KEY`/`STABILITY_API_KEY` for images, and `ADMIN_EMAIL` + `ADMIN_PASSWORD`
   (10+ characters) for the first administrator account.
4. Leave `ALLOWED_ORIGINS` blank for this single-origin setup.
5. Deploy and open `https://<service>.onrender.com`, sign in as the bootstrap admin, and create
   invite codes from the **Team** page.

Render runs `npm ci --include=dev && npm run build` then `npm start`; `/api/health` is the health check.
The free plan may spin down when idle, so the first request can be slow. **Persistent accounts need
persistent storage:** on a paid Render plan add a disk and set `DATA_DIR` to its mount path;
without it the SQLite file (accounts, invites, vaults) resets on redeploy/restart.

### Option A2 — Railway (Docker)

`railway.json` builds the included `Dockerfile` and uses `/api/health` as the health check.

1. Create a Railway project from the repository, or run `railway init` and `railway up`.
2. Set `NODE_ENV=production` and `TRUST_PROXY=1` (Railway terminates TLS).
3. Add the AI/research keys from `.env.example` in the service variables, including
   `ADMIN_EMAIL` + `ADMIN_PASSWORD` for the first administrator.
4. Add a **volume** mounted at `/app/data` (the Dockerfile's `DATA_DIR`) so accounts and vaults
   survive redeploys.
5. Generate a public domain under **Settings → Networking**.

The container builds the frontend and serves it from the same Express origin, so
`ALLOWED_ORIGINS` is not needed.

### Option B — Docker / any Node host

```bash
docker build -t velcaphash-studio .
docker run --rm -p 8787:8787 --env-file .env velcaphash-studio
# http://localhost:8787
```

Or on a VPS/build host:

```bash
npm ci --include=dev
npm run build
NODE_ENV=production npm start
```

Set the environment variables in the host dashboard, not in the image. `PORT` is respected if the
host assigns one. Behind nginx/Render/Railway, set `TRUST_PROXY=1`.

### Option C — split deployment: frontend on GitHub Pages + backend elsewhere

This is supported, but **only the static frontend goes to Pages**. Express must run on Render,
Railway, Fly.io, a VPS, etc.

1. Deploy the backend first using Option A/B. Note its public URL (no `/api` suffix).
2. In the GitHub repository: **Settings → Pages → Source: GitHub Actions**.
3. Add repository **Variables** under **Settings → Secrets and variables → Actions**:
   - `VITE_API_BASE_URL` = `https://your-backend.onrender.com`
   - optional `VITE_BASE_PATH` = `/repo-name/` (defaults to the repository name; a repository named
     `YOURNAME.github.io` defaults to `/`). Use `/` for a custom domain at the root.
4. On the backend set
   `ALLOWED_ORIGINS=https://YOURNAME.github.io` (origin only, no repository path).
5. Push to `main` or run **Deploy frontend to GitHub Pages** manually. The workflow builds
   `client/dist` only and adds `.nojekyll`.

Do **not** deploy `server/` or a start command for Express to Pages. Do **not** put provider keys in
`VITE_*` variables. If the Pages workflow reports missing `VITE_API_BASE_URL`, set the repository
variable before rerunning.

Hash routing (`#/story`, `#/thumbnails`, …) is used, so Pages does not need a rewrite fallback.

### Option D — any other Node host

```bash
npm ci --include=dev
npm run build
NODE_ENV=production node server/index.js
```

Requires Node 20+. The host must allow outbound HTTPS to the AI/research providers and assign either
`PORT` or the default `8787`.

---

## First push to GitHub

```bash
git init
git add .
git commit -m "VelCapHash AI Creator Growth Studio"
git branch -M main
git remote add origin https://github.com/YOURNAME/YOUR-REPO.git
git push -u origin main
```

`.gitignore` excludes `node_modules`, `.env`, build output, logs and ZIP files. Commit `.env.example`
so other deployers know which variables are required. Never commit real keys.

---

## Project structure

```text
client/                 React app (Vite root)
  src/
    components/         layout, UI primitives, icons
    lib/                API client, media/video helpers, localStorage vault
    pages/              Dashboard, Viral Finder, Story Studio, Reel Optimizer,
                        Thumbnail Studio, Ideas Vault, AI Setup
    styles.css          responsive dark green/gold design system
server/
  ai/                   provider adapters, HTTP retries, JSON parsing
  lib/                  errors, validation, rate limits
  routes/               AI, metadata and verified-trends endpoints
  test/                 Node API/provider/vault tests
  app.js                Express security, static serving, error handling
  config.js             validated environment configuration
  index.js              server bootstrap
shared/catalog.js       asset types, ratios, languages, platforms, tones
Dockerfile              multi-stage production image
render.yaml             one-service Render blueprint
.github/workflows/      CI and GitHub Pages frontend-only deployment
.env.example            every supported environment variable
```

---

## Known limitations

- **AI is not fact-checked.** Scripts, claims, hashtags and trends can be wrong. Review before recording
  or publishing.
- **Image lettering can be misspelled.** Text is supplied exactly to the provider, but image models are
  imperfect; regenerate if a word is wrong.
- **Provider quotas and outages are real.** The app makes no “unlimited” promise. Quota errors are
  mapped clearly and are not retried.
- **Verified trend sources are optional.** Without APIs, only labelled AI hypotheses are available.
  Reddit’s unauthenticated JSON endpoint can refuse requests; set OAuth credentials for reliability.
- **No publishing integration.** There is no Instagram/YouTube/TikTok upload, scheduling or analytics
  OAuth. Copy the pack and publish manually.
- **Vault is device/browser-local.** No accounts, sync or server backup. Export JSON for safekeeping.
- **No authentication.** Public AI endpoints rely on per-IP rate limits. Add auth/access control before
  a high-traffic public launch.
- **Video sampling depends on the browser codec.** MP4/H.264 is the most reliable; some MOV/WebM files
  may not decode. A transcript-only path is always available.
- **Exact output sizes are produced by client-side centre-cropping**, not guaranteed by the image
  provider. Very tall/wide assets may be upscaled from the provider’s native output.
- **No real-provider or browser verification was possible in this build environment.** The mock-provider
  tests and production build pass, but live quota, model availability, CORS on your host and visual
  responsiveness must be checked after deployment.

---

## License

No license is included. Add one before distributing or accepting outside contributions.
