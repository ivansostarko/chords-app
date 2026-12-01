import { siteInfo, type Handler } from '../server/env';

export const onRequestGet: Handler = async ({ env, request }) =>
  new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${siteInfo(env, request).url}/sitemap.xml\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' },
  });
