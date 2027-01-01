import type { Category, Paginated, PostSummary } from '../../shared/types';
import { site } from '../state';
import { html, raw, type Raw } from './dom';
import { icon } from './icons';

export const DIFFICULTY_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' } as const;

export interface PageSeo {
  description?: string;
  image?: string;
  noindex?: boolean;
  type?: 'website' | 'article';
}

function upsertMeta(selector: string, attribute: 'name' | 'property', key: string, value: string): void {
  let meta = document.head.querySelector<HTMLMetaElement>(selector);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attribute, key);
    document.head.append(meta);
  }
  meta.content = value;
}

export function setTitle(title: string, siteName: string, seo: PageSeo = {}): void {
  const fullTitle = title ? `${title} · ${siteName}` : siteName;
  const description = seo.description ?? site.description;
  const canonical = new URL(location.pathname, site.url).href;
  document.title = fullTitle;
  upsertMeta('meta[name="description"]', 'name', 'description', description);
  upsertMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
  upsertMeta('meta[property="og:description"]', 'property', 'og:description', description);
  upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonical);
  upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', siteName);
  upsertMeta('meta[property="og:type"]', 'property', 'og:type', seo.type ?? 'website');
  if (seo.image) {
    upsertMeta('meta[property="og:image"]', 'property', 'og:image', seo.image);
    upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  } else {
    document.head.querySelector('meta[property="og:image"]')?.remove();
    upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary');
  }
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.append(link);
  }
  link.href = canonical;
  const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (seo.noindex || location.pathname.startsWith('/admin')) {
    upsertMeta('meta[name="robots"]', 'name', 'robots', 'noindex, nofollow');
  } else {
    robots?.remove();
  }
}

export function songItem(p: PostSummary): Raw {
  const artwork = p.album_cover_key || p.album_art_key;
  return html`
    <li class="song-item">
      <a href="/song/${p.slug}" class="song-link">
        <span class="song-swatch" style="--c:${p.category_color ?? 'var(--accent)'}" aria-hidden="true">
          ${artwork ? html`<img src="/media/${artwork}" alt="" loading="lazy" />` : p.song_key || '♪'}
        </span>
        <span class="song-main">
          <span class="song-title">${p.title}${p.featured ? html` <span class="star" title="Featured">${icon('star', 13)}</span>` : ''}</span>
          <span class="song-artist">${p.artist || 'Unknown artist'}</span>
        </span>
        <span class="song-meta">
          ${p.capo ? html`<span class="chip chip--plain">Capo ${p.capo}</span>` : ''}
          <span class="chip chip--plain instrument-chip">${p.instrument === 'ukulele' ? 'Ukulele tab' : 'Guitar tab'}</span>
          <span class="chip chip--plain diff diff--${p.difficulty}">${DIFFICULTY_LABEL[p.difficulty]}</span>
        </span>
      </a>
    </li>`;
}

export function songList(items: PostSummary[], empty = 'No songs here yet.'): Raw {
  if (!items.length) return html`<div class="empty-state small"><p>${empty}</p></div>`;
  return html`<ul class="song-list">${items.map(songItem)}</ul>`;
}

export function categoryCard(c: Category): Raw {
  return html`
    <a class="cat-card" href="/category/${c.slug}" style="--c:${c.color}">
      <span class="cat-name">${c.name}</span>
      ${c.description ? html`<span class="cat-desc">${c.description}</span>` : ''}
      <span class="cat-count">${c.post_count ?? 0} ${c.post_count === 1 ? 'song' : 'songs'}</span>
    </a>`;
}

/** Pagination preserving the current query string. */
export function pagination(p: Paginated<unknown>, baseQuery: URLSearchParams, path = location.pathname): Raw {
  if (p.totalPages <= 1) return raw('');
  const link = (page: number) => {
    const q = new URLSearchParams(baseQuery);
    if (page > 1) q.set('page', String(page));
    else q.delete('page');
    const s = q.toString();
    return `${path}${s ? `?${s}` : ''}`;
  };
  return html`
    <nav class="pagination" aria-label="Pagination">
      ${p.page > 1 ? html`<a class="btn btn-ghost" href="${link(p.page - 1)}" rel="prev">← Prev</a>` : html`<span></span>`}
      <span class="muted">Page ${p.page} of ${p.totalPages}</span>
      ${p.page < p.totalPages ? html`<a class="btn btn-ghost" href="${link(p.page + 1)}" rel="next">Next →</a>` : html`<span></span>`}
    </nav>`;
}

export function skeletonList(n = 5): Raw {
  return html`<ul class="song-list">${Array.from({ length: n }, () => html`<li class="song-item skeleton"><span></span></li>`)}</ul>`;
}
