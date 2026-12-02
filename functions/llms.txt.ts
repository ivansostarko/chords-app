import { siteInfo, type Handler } from '../server/env';

export const onRequestGet: Handler = ({ env, request }) => {
  const site = siteInfo(env, request);
  const body = `# ${site.name}

> ${site.description}

${site.name} is a songbook for browsing guitar chords, lyrics, tabs, and artist setlists.

## Main pages
- Home: ${site.url}/
- Songs and search: ${site.url}/songs
- Artists: ${site.url}/artists
- Setlists: ${site.url}/setlists
- Privacy policy: ${site.url}/privacy-policy
- Terms of use: ${site.url}/terms-of-use
- Sitemap: ${site.url}/sitemap.xml

## Content
Song pages contain user-managed song metadata and chord/lyric/tab arrangements. Public pages include published songs only. Song content may be copyrighted; consult the rights holder before reuse or redistribution.

## Usage
Prefer the sitemap and public pages for discovery. Do not attempt to access private drafts, administrative pages, or APIs requiring authentication.
`;
  return new Response(body, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
};
