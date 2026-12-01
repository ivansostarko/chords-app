import { siteInfo, type Handler } from '../server/env';
import { escapeXml } from '../server/http';
import { listPosts } from '../server/repo';

export const onRequestGet: Handler = async ({ env, request }) => {
  const site = siteInfo(env, request);
  const { items } = await listPosts(env.DB, { status: 'published', sort: 'recent', page: 1, pageSize: 30 });
  const entries = items
    .map((p) => {
      const link = `${site.url}/song/${p.slug}`;
      return `<item><title>${escapeXml(p.title + (p.artist ? ` – ${p.artist}` : ''))}</title><link>${escapeXml(link)}</link><guid>${escapeXml(link)}</guid>${
        p.published_at ? `<pubDate>${new Date(p.published_at).toUTCString()}</pubDate>` : ''
      }${p.category_name ? `<category>${escapeXml(p.category_name)}</category>` : ''}</item>`;
    })
    .join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${escapeXml(site.name)}</title><link>${escapeXml(site.url)}</link><description>${escapeXml(site.description)}</description>
${entries}
</channel></rss>`,
    { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=900' } },
  );
};
