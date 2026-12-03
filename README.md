<div align="center">

# 🎸 Chords

**A fast, self-hosted songbook for guitar chords, lyrics and tabs.**
Runs entirely on Cloudflare's free tier — Pages + Functions + D1.

[Live site](https://chords.sostarko.me) · [Content format](docs/CONTENT_FORMAT.md) · [Report a bug](https://github.com/ivansostarko/chords-app/issues)


![License: GPL-2.0](https://img.shields.io/badge/license-GPL--2.0-blue)
![Cloudflare Pages](https://img.shields.io/badge/hosted%20on-Cloudflare%20Pages-f38020)

</div>

---

## Features

**For readers**
- 🎼 **Chords over lyrics** rendered by [ChordSheetJS](https://github.com/martijnversluis/ChordSheetJS) — ChordPro, "chords over words" and Ultimate-Guitar formats
- 💬 Hover a chord symbol to preview its chord diagram
- 📄 Export a clean song sheet, including alphaTex notation, to PDF from the browser's print dialog
- 🔁 **Key-aware transposition** (G +3 → Bb, not A#), remembered per song
- 🖐 **Chord diagrams** for guitar, ukulele and alternate guitar tunings ([SVGuitar](https://github.com/omnibrain/svguitar) + [chords-db](https://github.com/tombatossals/chords-db)); click to cycle voicings
- 🎸 Choose Guitar or Ukulele for each song; chord diagrams use that instrument's voicings
- 🎼 Song cards label Guitar tab or Ukulele tab; filter the song list by instrument
- 🎵 **Notation + tablature with playback, speed and volume controls** via [alphaTab](https://alphatab.net) (alphaTex), plus plain ASCII tab blocks
- ⏱️ **Practice panel** with metronome, optional count-in, editable BPM, built-in strumming patterns and measure-synced ChordPro cues
- 🎤 **Performance mode** keeps song controls available, hides distractions, and requests a screen wake lock where supported
- 👤 Optional personal accounts for bookmarks, named collections, ordered setlists with per-song transposition, saved strumming patterns and practice history
- ⭐ Anonymous star ratings and nickname-based comments on each song; comment submissions are protected by Turnstile
- 📜 Auto-scroll with adjustable speed, font size, two-column mode, print-friendly sheets
- ⌨️ Keyboard shortcuts: `[` `]` transpose · `-` `=` size · `s` scroll · `d` diagrams · `c` columns · `/` search
- 🌗 Dark ("stage") and light ("paper") themes, responsive hamburger navigation and a top route loader
- 📱 Installable PWA with an offline fallback page
- 🔎 SQLite FTS5 search across titles, artists, tags and lyrics · Artists · tags
- 💿 Albums linked to artists and songs, with cover photos served from private R2
- 🧭 SEO: server-rendered song metadata, `sitemap.xml`, `robots.txt`, and `/llms.txt`
- 📄 Public privacy policy and terms of use

**For you (admin)**
- 🔐 Password login (Argon2id hash, signed HttpOnly cookie, rate-limited, invisible Cloudflare Turnstile verification)
- ✍️ Split-screen editor with **live preview**, snippet toolbar, format converter, `Ctrl/⌘+S`
- 🎼 Beat-by-beat visual tab editor with optional lyrics in the song editor; convert fret entries to alphaTex and choose tablature-only display
- 🗂 Artist management with live search and R2-hosted images · active songs & drafts · featured songs · view counts
- 📝 Private admin-only internal song notes, plus searchable and sortable song tables
- 🖼 Album cover uploads to private R2 storage, served through the app
- 💾 Create and restore database backups in private R2, including linked album artwork
- 📥 Import `.cho`/ChordPro text and Guitar Pro 3–7 files · restore earlier song revisions
- 💬 Edit or delete comments for each song in the admin editor
- 📊 Optional GA4 and Microsoft Clarity IDs under Settings, with consent-gated loading
- 📈 Engagement analytics for accounts, bookmarks and logged practice sessions

Personal accounts are optional and separate from the administrator login. They use a username and password (Argon2id hashes); there is currently no email-based password recovery. A signed HttpOnly cookie keeps the account session, and each user’s bookmarks, collections, setlists, patterns and practice history are private to that account.

## Why these libraries?

| Need | Choice | Why |
|---|---|---|
| Chord sheets | **ChordSheetJS** (as requested) | Industry-standard ChordPro parser, multiple input formats. Transposition is done by our own key-aware transposer (`src/render/transpose.ts`) because the library's built-in one produces spellings like `A#` / `E#7`. |
| Tabs | **alphaTab** instead of VexTab | VexTab is unmaintained (last real release years ago). alphaTab is actively developed, renders standard notation **and** tab, has a built-in synth for playback, and its alphaTex language is similar in spirit to VexTab. Plain ASCII tabs are also supported for quick copy-paste. |
| Chord diagrams | SVGuitar + chords-db | Small, MIT-licensed, crisp SVG, ~2000 voicings. |

## Tech stack

- **Frontend:** Vite + TypeScript, no framework (tiny router + safe `html` templates). Route-level code splitting — the home page ships ~23 KB of JS.
- **Backend:** Cloudflare Pages Functions (`functions/`) with shared modules in `server/`.
- **Database:** Cloudflare D1 (SQLite) with versioned migrations in `migrations/`.
- **Object storage:** Cloudflare R2 for album covers and private database backups.
- **Fonts:** Fraunces, Inter, JetBrains Mono — self-hosted via Fontsource (no third-party requests).

## Project structure

```
├── functions/            # Pages Functions = HTTP routes (file-based routing)
│   ├── api/              #   JSON API (public + /api/admin/*, /api/auth/*)
│   ├── song/[slug].ts    #   SEO-enhanced HTML for song pages
│   └── sitemap.xml.ts, rss.xml.ts, robots.txt.ts
├── server/               # Backend logic: auth, validation, D1 queries (repo.ts), SEO
├── shared/               # Types + helpers used by both frontend and backend
├── src/                  # Frontend SPA
│   ├── render/           #   chord sheet, transposition, diagrams, alphaTab
│   ├── views/            #   public pages + views/admin/*
│   ├── ui/               #   layout, components, icons, toasts, DOM helpers
│   └── styles/main.css   #   design system (CSS variables, both themes, print)
├── migrations/           # D1 schema migrations (apply in order)
├── seed/seed.sql         # Demo categories + songs
├── tests/                # Vitest unit tests
├── public/               # Static files (_headers, favicon, manifest)
├── scripts/              # hash-password, copy-vendor (alphaTab assets)
├── docs/CONTENT_FORMAT.md
└── AGENTS.md             # Instructions for Codex / AI coding agents
```

## Quick start (local)

Requirements: **Node 20+** (22 recommended) and a free Cloudflare account (only needed for deploying).

```bash
git clone https://github.com/ivansostarko/chords-app.git
cd chords-app
npm install

cp .env.example .env
npm run hash-password -- "your-strong-password"   # paste output into ADMIN_PASSWORD_HASH
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"  # → SESSION_SECRET

npm run db:migrate:local    # create tables in the local D1 (.wrangler/)
npm run db:seed:local       # optional demo content

npm run dev:full            # build + run everything at http://localhost:8788
```

Log in at <http://localhost:8788/admin>.

### Development with hot reload

Run two terminals:

```bash
npm run build && npm run dev:api   # terminal 1 — Functions + D1 on :8788
npm run dev                        # terminal 2 — Vite on :5173 (proxies /api → :8788)
```

Open <http://localhost:5173>. Frontend changes hot-reload; Function changes are picked up by Wrangler automatically.

## Environment variables

Wrangler reads `.env` in local development. In production, set them in **Cloudflare dashboard → Workers & Pages → chords-app → Settings → Variables and Secrets** (mark secrets as *Secret*), or via `npx wrangler pages secret put NAME`.

| Variable | Required | Description |
|---|---|---|
| `ADMIN_USERNAME` | no (default `admin`) | Admin login name |
| `ADMIN_PASSWORD_HASH` | **yes** in production | Output of `npm run hash-password -- "…"` (Argon2id, 19 MiB memory, 2 iterations) |
| `ADMIN_PASSWORD` | local only | Plain password fallback for local dev; ignored when a hash is set. **Never use in production.** |
| `SESSION_SECRET` | **yes** | ≥ 32 random chars; signs session cookies. Rotating it logs everyone out. |
| `SESSION_TTL_HOURS` | no (168) | Session lifetime |
| `TURNSTILE_SITE_KEY` | yes in production | Public Cloudflare Turnstile widget key |
| `TURNSTILE_SECRET_KEY` | yes in production | Private key used to verify login and comment challenges; mark as *Secret* |
| `SITE_NAME` | no | Shown in header, titles, RSS |
| `SITE_DESCRIPTION` | no | Tagline + meta description |
| `SITE_URL` | no | Canonical URL used in sitemap/RSS/OG, e.g. `https://chords.sostarko.me` |

Existing PBKDF2 hashes are not accepted. When upgrading, generate a new Argon2id hash and replace the `ADMIN_PASSWORD_HASH` secret in Cloudflare.

Configure both Turnstile keys to enable login and comment challenges; do not configure only one. The site key is public, while `TURNSTILE_SECRET_KEY` must remain a secret. Tokens are verified server-side against the requesting hostname and their action (`admin_login` or `song_comment`). Leave both unset only for local development without Turnstile.

Non-secret defaults live in `wrangler.toml` under `[vars]`; `.env` / dashboard values override them.

## Deploying to Cloudflare Pages (free)

### 1. Create the database and R2 buckets

```bash
npx wrangler login
npx wrangler d1 create chords-db
npx wrangler r2 bucket create chords-album-art
npx wrangler r2 bucket create chords-backups
```

Copy the printed D1 `database_id` into `wrangler.toml`. The app uses two private R2 buckets. The bindings are already declared in `wrangler.toml`:

```toml
[[r2_buckets]]
binding = "ALBUM_ART"
bucket_name = "chords-album-art"

[[r2_buckets]]
binding = "BACKUPS"
bucket_name = "chords-backups"
```

For a Wrangler-config-based deployment, create the bucket once and keep this binding in the config. If you manage bindings in the Cloudflare dashboard instead:

1. Open **Workers & Pages** and select the `chords-app` Pages project.
2. Choose the **Production** environment (repeat for **Preview** if you use preview deployments).
3. Go to **Settings → Bindings → Add → R2 bucket**.
4. Add both R2 bindings for Production (and Preview if used): `ALBUM_ART` → `chords-album-art` and `BACKUPS` → `chords-backups`.
5. Save, then redeploy.

The bindings connect Pages Functions directly to R2; no S3 access keys or public bucket URLs are needed. Keep both buckets private. Album covers are served through `/media/:key`; create and manage albums under **Admin → Albums**, then associate them with songs in the editor. Images may be JPEG, PNG, WebP or AVIF, up to 5 MB.

Under **Admin → Settings → Database backups**, create a point-in-time backup or restore a saved backup. The private backup bucket stores the D1 records and copies of all referenced album images (up to 50 MB per backup). Restoring replaces the current D1 records; the UI requires typing `RESTORE` to confirm. Backups are retained until removed from the R2 bucket.

For local development, `wrangler pages dev` provides local R2 bindings and persists their data under `.wrangler/state`; local uploads and backups do not appear in production buckets.

Apply database migrations after creating the D1 database:

```bash
npm run db:migrate:remote
npm run db:seed:remote        # optional
```

The migration adds normalized artist/album relationships. Apply new migrations before deploying code that uses the new schema.

### 2. Create the Pages project — pick one

**A) Git integration (simplest).** Dashboard → Workers & Pages → Create → Pages → *Connect to Git* → select `ivansostarko/chords-app`.
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `NODE_VERSION = 22`

The D1 binding is read from `wrangler.toml`. Every push to `main` deploys; PRs get preview URLs. Remember to run `npm run db:migrate:remote` when you add migrations.

**B) GitHub Actions.** `.github/workflows/deploy.yml` builds, applies migrations and deploys on every push to `main`. Add repository secrets `CLOUDFLARE_API_TOKEN` (Workers/Pages edit, D1 edit, and R2 edit) and `CLOUDFLARE_ACCOUNT_ID`. Create the project once with `npx wrangler pages project create chords-app`.

**C) Manual.** `npm run deploy`

### 3. Secrets

```bash
npx wrangler pages secret put ADMIN_PASSWORD_HASH
npx wrangler pages secret put SESSION_SECRET
npx wrangler pages secret put TURNSTILE_SECRET_KEY
```

Set `TURNSTILE_SITE_KEY` as a non-secret Pages variable and `SITE_URL=https://chords.sostarko.me` too.

### 4. Custom domain

Pages project → **Custom domains** → *Set up a domain* → `chords.sostarko.me`. If `sostarko.me` is on Cloudflare DNS the CNAME is created for you; otherwise add `CNAME chords → chords-app.pages.dev` at your DNS provider.

### Free-tier headroom

D1 free: 5 GB storage, 5M row reads/day, 100k writes/day. Pages Functions free: 100k requests/day. A personal songbook will use a tiny fraction; public GET endpoints send `Cache-Control` headers so Cloudflare's edge absorbs repeat traffic.

## Writing songs

Full guide: **[docs/CONTENT_FORMAT.md](docs/CONTENT_FORMAT.md)**. In short:

```text
{start_of_verse: Verse 1}
[G]Down by the [D/F#]harbour the [Em]lanterns are low
{end_of_verse}

{start_of_chorus}
[C]Oh the [D]harbour [G]lights
{end_of_chorus}

{start_of_tab: Intro}
e|-----0-----|
E|-3---------|
{end_of_tab}

{start_of_alphatex: Intro (notation)}
\tempo 92
.
\track "Guitar"
\staff {score tabs}
:8 3.6 0.4 0.3 0.4 0.3 0.4 0.3 0.4 |
{end_of_alphatex}
```

For an opening section, wrap the content in `{start_of_intro: Label}` … `{end_of_intro}` (or `{soi}` … `{eoi}`). Intro blocks use the selected song format; see [docs/CONTENT_FORMAT.md](docs/CONTENT_FORMAT.md).

Pasting from a site that uses *chords above lyrics*? Choose **Chords over words** as the format and click **Convert → ChordPro**.

## API

All responses are JSON. Admin routes require the session cookie.

| Method | Path | Description |
|---|---|---|
| GET | `/api/site` | Site name/description/url and public analytics IDs |
| GET | `/api/categories` | Legacy category API (retained for existing data) |
| GET | `/api/posts?q=&category=&tag=&artist=&featured=1&sort=recent\|title\|popular&page=&pageSize=` | Published songs (paginated) |
| GET | `/api/posts/:slug` | One published song |
| GET/POST | `/api/posts/:slug/feedback` | Read song ratings/comments; submit a rating or a Turnstile-verified comment |
| POST | `/api/views/:slug` | Count a view |
| GET | `/api/tags`, `/api/artists` | Tag / artist indexes |
| POST | `/api/auth/login` · `/api/auth/logout` | `{username, password}` |
| GET | `/api/auth/me` | Current admin |
| GET | `/api/admin/stats` | Dashboard numbers |
| GET/PUT | `/api/admin/settings` | Read/update GA4 and Microsoft Clarity IDs |
| GET/POST | `/api/admin/artists` | List / create artists |
| PUT/DELETE | `/api/admin/artists/:id` | Rename / delete artists (remove or reassign their albums first) |
| POST | `/api/admin/album-art` | Upload an album-art image (JPEG, PNG, WebP or AVIF; max 5 MB) |
| GET/POST | `/api/admin/posts?status=all\|draft\|published&artist=&q=&sort=&page=` | List / create |
| GET/PUT/DELETE | `/api/admin/posts/:id` | Read / update / delete |
| GET | `/api/admin/posts/:id/revisions` | List song revisions |
| POST | `/api/admin/posts/:id/revisions/:revisionId` | Restore a previous version |
| GET | `/api/admin/posts/:id/comments?page=&pageSize=` | List a song's comments |
| PUT/DELETE | `/api/admin/posts/:id/comments/:commentId` | Edit or delete a song comment |

Validation errors return `422 {error, details: {field: message}}`; slug conflicts `409`.

## Security

- Passwords are never stored in plain text in production (Argon2id hash, constant-time compare).
- Sessions: HMAC-SHA256 signed, `HttpOnly; Secure; SameSite=Strict` cookie; cross-origin writes are rejected.
- Login is rate-limited (5 failures / 15 min per IP); song ratings (5 / hour) and comments (3 / 10 min) are also rate-limited in D1.
- All user text is HTML-escaped; strict Content-Security-Policy allows only bundled scripts and the analytics providers configured in Settings.
- Parameterised SQL everywhere; input validated server-side (`server/validate.ts`).

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server (frontend, HMR) |
| `npm run dev:api` | `wrangler pages dev` — Functions + local D1 on :8788 |
| `npm run dev:full` | Build, then serve the full app on :8788 |
| `npm run build` | Typecheck frontend + functions, build to `dist/` |
| `npm test` / `npm run check` | Unit tests / typecheck + tests |
| `npm run db:migrate:local\|remote` | Apply D1 migrations |
| `npm run db:seed:local\|remote` | Load demo content |
| `npm run hash-password -- "pw"` | Generate an Argon2id `ADMIN_PASSWORD_HASH` |
| `npm run deploy` | Build and deploy with Wrangler |

## Artists and legacy categories

Artists are now the primary browsing and admin taxonomy. Manage names under **Admin → Artists**, then link artists to songs in the editor; the public Artist index lists artists with published songs. Existing category tables, assignments, and API routes remain in place to avoid data loss, but categories are no longer the main browsing UI.

## Album art and migrations

The `0002_song_features.sql` migration historically added FTS5 search, song revision snapshots, album-art keys, and setlist tables. Migration `0005_song_instrument.sql` adds the per-song guitar/ukulele choice and preserves existing songs identified by ukulele tuning. Migration `0006_remove_setlists.sql` permanently drops the former setlist tables and their data; existing backups remain restorable, but any setlist data in them is ignored. Apply migrations locally or remotely with `npm run db:migrate:local` / `npm run db:migrate:remote` before deploying code that uses them.

The `0003_tracking_settings.sql` migration adds persistent analytics settings. Use the admin **Settings** page for a GA4 measurement ID (`G-...`) and/or a Microsoft Clarity project ID. Arbitrary scripts are rejected. Optional trackers load only after visitors accept the analytics prompt; visitors may reject or reopen their choice via **Cookie settings** in the footer.

The `0007_song_feedback.sql` migration adds per-song star ratings, comments, and D1-backed rate-limit buckets. Migration `0010_internal_song_notes.sql` adds private admin-only notes for songs. Apply migrations locally or remotely before deploying code that uses them.

Album-art uploads use the `ALBUM_ART` R2 binding described above. The upload endpoint validates image type and size, uses generated object names, and exposes images through `/media/:key` rather than a public R2 URL.

The editor accepts `.cho`, `.pro` and text ChordPro files. Guitar Pro `.gp3`–`.gp7` and `.gpx` files are parsed by bundled alphaTab and converted to embedded alphaTex notation. Each saved song update stores a revision; use **Revision history** in the editor to restore a snapshot.

`/sitemap.xml` lists published songs and public landing/legal pages. `/llms.txt` describes the public songbook. Public routes update canonical, description, Open Graph, and Twitter metadata; admin pages are marked `noindex`. The privacy and terms pages in [legal.ts](./src/views/legal.ts) are general drafts for this application, not legal advice—review them against the operator’s actual practices and jurisdiction before relying on them.

## Contributing

PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). AI-assisted contributions: see [AGENTS.md](AGENTS.md).

## License

**GPL-2.0-only** — required because ChordSheetJS is GPL-2.0. alphaTab is MPL-2.0, SVGuitar and chords-db are MIT, Fontsource fonts are OFL. Song content you publish is your own responsibility; make sure you have the rights to post lyrics.

© Ivan Šoštarko
