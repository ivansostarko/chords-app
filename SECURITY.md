# Security policy

Please **do not open a public issue** for security problems. Report privately via GitHub's
[security advisories](https://github.com/ivansostarko/chords-app/security/advisories/new).
You'll get a response within a few days.

## Hardening checklist for your deployment

- Use `ADMIN_PASSWORD_HASH` (never `ADMIN_PASSWORD`) in production.
- `SESSION_SECRET` must be ≥ 32 random characters and stored as a **Secret**.
- Serve only over HTTPS (Cloudflare Pages does this by default) so cookies get the `Secure` flag.
- Optionally put `/admin*` behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/applications/) (free for up to 50 users) for a second factor.
