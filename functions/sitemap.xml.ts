import { siteInfo, type Handler } from '../server/env';
import { escapeXml } from '../server/http';

export const onRequestGet: Handler = async ({ env, request }) => {
  const site = siteInfo(env, request);
  const [posts, cats] = await env.DB.batch<{ slug: string; updated_at: string }>([
    env.DB.prepare("SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT 45000"),
    env.DB.prepare('SELECT slug, updated_at FROM categories'),
  ]);
  const urls = [
    `<url><loc>${escapeXml(site.url)}/</loc><changefreq>daily</changefreq></url>`,
    ...(cats?.results ?? []).map((c) => `<url><loc>${escapeXml(`${site.url}/category/${c.slug}`)}</loc><lastmod>${c.updated_at}</lastmod></url>`),
    ...(posts?.results ?? []).map((p) => `<url><loc>${escapeXml(`${site.url}/song/${p.slug}`)}</loc><lastmod>${p.updated_at}</lastmod></url>`),
  ];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
  );
};
