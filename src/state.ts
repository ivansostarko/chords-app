import type { SiteInfo } from '../shared/types';

/** Populated once at startup from /api/site. */
export const site: SiteInfo = {
  name: 'Chords',
  description: 'Guitar chords, lyrics and tabs.',
  url: location.origin,
  google_analytics_id: '',
  microsoft_clarity_id: '',
  turnstile_site_key: '',
};
