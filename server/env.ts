import type { SiteInfo } from '../shared/types';

/** Bindings & variables available to every Pages Function. */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ALBUM_ART?: R2Bucket;
  BACKUPS?: R2Bucket;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD_HASH?: string;
  /** Local development only — ignored when ADMIN_PASSWORD_HASH is set. */
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  SESSION_TTL_HOURS?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  SITE_NAME?: string;
  SITE_DESCRIPTION?: string;
  SITE_URL?: string;
}

/** Data placed on `context.data` by middleware. */
export interface RequestData extends Record<string, unknown> {
  user?: { username: string };
  account?: { id: string };
}

export type Handler = PagesFunction<Env, string, RequestData>;

export function siteInfo(env: Env, request?: Request): SiteInfo {
  const fallbackUrl = request ? new URL(request.url).origin : 'http://localhost:8788';
  return {
    name: env.SITE_NAME || 'Chords',
    description: env.SITE_DESCRIPTION || 'Guitar chords, lyrics and tabs.',
    url: (env.SITE_URL || fallbackUrl).replace(/\/+$/, ''),
    google_analytics_id: '',
    microsoft_clarity_id: '',
    turnstile_site_key:
      env.TURNSTILE_SITE_KEY?.trim() && env.TURNSTILE_SECRET_KEY?.trim() ? env.TURNSTILE_SITE_KEY.trim() : '',
  };
}
