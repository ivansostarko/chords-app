# Contributing

Thanks for helping! This is a small, dependency-light project — please keep it that way.

## Setup

```bash
npm install
cp .env.example .env        # set ADMIN_PASSWORD + SESSION_SECRET for local use
npm run db:migrate:local && npm run db:seed:local
npm run dev:full            # http://localhost:8788
```

For hot reload see "Development with hot reload" in the README.

## Before opening a PR

- `npm run check` (typecheck + tests) and `npm run build` pass
- UI tested at mobile width (≈390 px) and desktop, in dark and light themes
- Schema changes are **new** files in `migrations/`
- No inline scripts / external CDNs (CSP is `script-src 'self'`)
- User-provided text is always escaped (use the `html` template helper)

The architecture, conventions and rules are documented in [AGENTS.md](AGENTS.md) — it is written for AI agents but is the best developer guide too.

## Commit style

Imperative, concise: `Add ukulele diagrams`, `Fix transpose of slash chords`.

By contributing you agree your contributions are licensed under GPL-2.0-only.
