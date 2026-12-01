# AGENTS.md — guide for Codex and other AI coding agents

This file tells you how this repository is built, how to verify changes, and which rules must not be broken. Read it fully before editing.

## Project in one paragraph

**Chords** is a guitar songbook (chords, lyrics, tabs) deployed to **Cloudflare Pages** at `chords.sostarko.me`. The frontend is a **Vite + TypeScript SPA without a framework** (`src/`). The backend is **Cloudflare Pages Functions** (`functions/`, file-based routing) that use shared modules in `server/` and a **Cloudflare D1** (SQLite) database bound as `env.DB`. Types shared by both sides live in `shared/`. Configuration comes from `.env` locally and from Cloudflare env vars/secrets in production.

## Commands

```bash
npm install
npm run check            # typecheck (frontend + functions) + unit tests — MUST pass before you finish
npm test                 # vitest only
npm run build            # full production build (also typechecks)
npm run db:migrate:local # apply migrations to local D1
npm run db:seed:local    # demo data
npm run dev:full         # build + serve full app on http://localhost:8788
```

Local admin login needs `.env` (copy `.env.example`). For quick local testing you may set `ADMIN_PASSWORD=...` and a 32+ char `SESSION_SECRET`.

## Layout & where things go

| Change | Location |
|---|---|
| New API endpoint | `functions/api/...` (file = route; `[param].ts` for params). Export `onRequestGet/Post/Put/Delete` typed as `Handler` from `server/env.ts`, wrap with `handle()` from `server/http.ts`. |
| Admin-only endpoint | Put it under `functions/api/admin/` — `functions/api/_middleware.ts` enforces auth for that prefix automatically. |
| SQL queries | `server/repo.ts` only. Always use `.prepare(...).bind(...)`. Never interpolate user input into SQL. |
| Input validation | `server/validate.ts` — throw `HttpError(422, 'Validation failed', {field: msg})`. |
| DB schema change | **New** file `migrations/000N_description.sql`. Never edit a migration that may have been applied. Update `shared/types.ts`, `server/repo.ts` row mapping, validation and the admin editor together. |
| Shared types | `shared/types.ts` (imported by both sides — keep it free of DOM/Workers APIs). |
| New page | `src/views/<name>.ts` exporting a factory returning `View` (see `src/router.ts`), register in `src/main.ts`. Lazy-import heavy views. |
| Admin page | `src/views/admin/`, start `render()` with `if (!(await requireAuth())) return;` and use `adminLayout()`. |
| Song rendering | `src/render/` — `segments.ts` (split body), `chordsheet.ts` (ChordSheetJS), `transpose.ts`, `diagrams.ts` (SVGuitar), `alphatab.ts`, `mount.ts` (glue). |
| Styles | `src/styles/main.css` — use CSS variables (`--bg`, `--surface`, `--ink`, `--muted`, `--accent`, `--chord`, `--line`…). Both `[data-theme='dark']` and `[data-theme='light']` must look right. Add print rules if relevant. |
| Tests | `tests/*.test.ts` (Vitest, node environment). Add tests for every pure function you add or change. |

## Hard rules

1. **Escape everything.** In the frontend build HTML with the `html` tagged template from `src/ui/dom.ts` (auto-escapes) — only use `raw()` for trusted, already-escaped markup (e.g. `icon()`). ChordSheetJS does **not** escape; song text is escaped via `escapeSource()` in `chordsheet.ts` — keep it.
2. **CSP is strict** (`script-src 'self'`). No inline `<script>`, no inline event handlers (`onclick=`), no external CDNs. Third-party assets must be bundled or copied into `public/` (see `scripts/copy-vendor.mjs`). If you add an allowed origin (e.g. a new video host) update **both** `public/_headers` and `server/headers.ts`.
3. **Secrets** only come from env vars. Never commit `.env`, never log secrets, never add secrets to `wrangler.toml`.
4. **Auth model**: stateless HMAC-signed cookie (`server/auth.ts`). Password hashes use format `pbkdf2:<iterations>:<salt>:<hash>` (`:` not `$`, because dotenv expands `$`). Workers cap PBKDF2 at 100 000 iterations.
5. **Public endpoints return only `status = 'published'` posts.** Drafts must never leak through `/api/posts`, sitemap, RSS or `/song/:slug`.
6. **Free tier friendly**: avoid per-request heavy queries; keep `publicJson()` caching on public GETs; batch D1 calls with `db.batch()`.
7. **Licence**: the project is GPL-2.0-only (because of ChordSheetJS). Only add dependencies with compatible licences (MIT, BSD, Apache-2.0, MPL-2.0, GPL-2.0-compatible).
8. Keep the frontend **framework-free** unless the maintainer asks otherwise. Keep the initial bundle small; lazy-load heavy libraries.
9. Don't break the content format. If you extend it, document it in `docs/CONTENT_FORMAT.md` and keep old content rendering.
10. Accessibility: buttons need text or `aria-label`, keep focus styles, keyboard support, `prefers-reduced-motion`.

## Conventions

- TypeScript strict mode; no `any` unless unavoidable (prefer `unknown` + narrowing).
- 2-space indent, single quotes, semicolons, ~120 col lines (see `.editorconfig`).
- API errors: `{ error: string, details?: Record<string,string> }`; status codes 400/401/403/404/409/415/422/429/500.
- Dates are ISO-8601 strings in UTC. Tags are stored normalised as comma-separated lowercase slugs.
- Commit messages: imperative mood, e.g. `Add setlist API`.

## Content format (summary)

Song bodies are ChordPro (`[G]lyrics`, `{start_of_verse}`…), or "chords over words" / Ultimate-Guitar text. Extra blocks parsed before ChordSheetJS:
- `{start_of_tab: Label}` … `{end_of_tab}` (also `{sot}`/`{eot}`) → monospace ASCII tab, not transposed.
- `{start_of_alphatex: Label}` … `{end_of_alphatex}` → alphaTab notation + tab with playback.

## Definition of done

- [ ] `npm run check` and `npm run build` pass.
- [ ] New/changed pure logic has tests.
- [ ] Works at 390 px width and desktop; both themes; no console errors.
- [ ] Migrations added (not edited) for schema changes; README/AGENTS.md/docs updated when behaviour or commands change.

## Good first tasks (backlog)

1. SQLite FTS5 search (`posts_fts` virtual table + triggers, migration `0002`).
2. Setlists: `setlists` + `setlist_items` tables, admin CRUD, public `/setlist/:slug` with swipe navigation.
3. "Performance mode": full-screen song view, larger text, foot-pedal (PageDown) navigation.
4. Song revision history table + restore button in the editor.
5. Ukulele diagrams (`@tombatossals/chords-db/lib/ukulele.json`) with an instrument toggle.
6. Import `.cho`/`.pro` files and Guitar Pro files (alphaTab can parse GP3–GP7) in the editor.
7. Playwright end-to-end tests running against `wrangler pages dev`.
