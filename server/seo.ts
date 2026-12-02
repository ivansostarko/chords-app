import type { Post, SiteInfo } from '../shared/types';
import { escapeHtml } from './http';

/** Very small ChordPro → plain text conversion, used for meta descriptions and the no-JS fallback. */
export function plainLyrics(post: Pick<Post, 'content' | 'content_format'>): string {
  let text = post.content
    .replace(/\{(start_of_tab|sot|start_of_alphatex)[^}]*\}[\s\S]*?\{(end_of_tab|eot|end_of_alphatex)\}/gi, '');
  if (post.content_format === 'chordpro') {
    text = text
      .replace(/^\s*\{(?:c|comment|ci|comment_italic)\s*:\s*([^}]*)\}\s*$/gim, '($1)')
      .replace(/^\s*\{[^}]*\}\s*$/gm, '')
      .replace(/\[[^\]]*\]/g, '');
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

export function describe(post: Post): string {
  const parts = [`${post.title}${post.artist ? ` by ${post.artist}` : ''} — chords`];
  if (post.song_key) parts.push(`key of ${post.song_key}`);
  if (post.capo) parts.push(`capo ${post.capo}`);
  const lyric = plainLyrics(post).replace(/\s+/g, ' ').slice(0, 110);
  return `${parts.join(', ')}. ${lyric}${lyric.length >= 110 ? '…' : ''}`.trim();
}

/** Injects title/meta/OG/JSON-LD, preloaded data and a crawlable fallback into the SPA shell. */
export function rewriteShell(shell: Response, site: SiteInfo, post: Post): Response {
  const url = `${site.url}/song/${post.slug}`;
  const imageKey = post.album_cover_key || post.album_art_key;
  const image = imageKey ? `${site.url}/media/${imageKey}` : undefined;
  const title = `${post.title}${post.artist ? ` – ${post.artist}` : ''} chords | ${site.name}`;
  const description = describe(post);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MusicComposition',
    name: post.title,
    composer: post.artist ? { '@type': 'Person', name: post.artist } : undefined,
    musicalKey: post.song_key || undefined,
    url,
    datePublished: post.published_at ?? undefined,
    dateModified: post.updated_at,
    image,
  };
  const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const head = `
    <meta name="description" content="${escapeHtml(description)}">
    <link rel="canonical" href="${escapeHtml(url)}">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${escapeHtml(url)}">
    <meta property="og:site_name" content="${escapeHtml(site.name)}">
    ${image ? `<meta property="og:image" content="${escapeHtml(image)}"><meta property="og:image:alt" content="Album art for ${escapeHtml(post.title)}">` : ''}
    <meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
    <script type="application/ld+json">${safeJson(jsonLd)}</script>
    <script id="preload-post" type="application/json">${safeJson(post)}</script>`;
  const fallback = `<article class="ssr-fallback"><h1>${escapeHtml(post.title)}</h1>
    ${post.artist ? `<p>${escapeHtml(post.artist)}</p>` : ''}<pre>${escapeHtml(plainLyrics(post))}</pre></article>`;

  return new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(title) })
    .on('meta[name="description"]', { element: (el) => void el.remove() })
    .on('head', { element: (el) => void el.append(head, { html: true }) })
    .on('#app', { element: (el) => void el.setInnerContent(fallback, { html: true }) })
    .transform(shell);
}
