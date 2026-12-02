import { siteInfo, type Handler } from '../server/env';
import { escapeXml } from '../server/http';

export const onRequestGet: Handler = async ({ env, request }) => {
  const site = siteInfo(env, request);
  const [posts, setlists] = await env.DB.batch<{ slug: string; updated_at: string }>([
    env.DB.prepare("SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT 44990"),
    env.DB.prepare('SELECT slug, updated_at FROM setlists WHERE is_public = 1 ORDER BY updated_at DESC LIMIT 5000'),
  ]);
  const urls = [
    ...['/', '/songs', '/artists', '/setlists', '/privacy-policy', '/terms-of-use'].map(
      (path) => `<url><loc>${escapeXml(`${site.url}${path}`)}</loc></url>`,
    ),
    ...(posts?.results ?? []).map((p) => `<url><loc>${escapeXml(`${site.url}/song/${p.slug}`)}</loc><lastmod>${p.updated_at}</lastmod></url>`),
    ...(setlists?.results ?? []).map((s) => `<url><loc>${escapeXml(`${site.url}/setlist/${s.slug}`)}</loc><lastmod>${s.updated_at}</lastmod></url>`),
  ];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
  );
};
