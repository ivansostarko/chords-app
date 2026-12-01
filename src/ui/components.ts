import type { Category, Paginated, PostSummary } from '../../shared/types';
import { html, raw, type Raw } from './dom';
import { icon } from './icons';

export const DIFFICULTY_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' } as const;

export function setTitle(title: string, siteName: string): void {
  document.title = title ? `${title} · ${siteName}` : siteName;
}

export function songItem(p: PostSummary): Raw {
  return html`
    <li class="song-item">
      <a href="/song/${p.slug}" class="song-link">
        <span class="song-swatch" style="--c:${p.category_color ?? 'var(--accent)'}" aria-hidden="true">${p.song_key || '♪'}</span>
        <span class="song-main">
          <span class="song-title">${p.title}${p.featured ? html` <span class="star" title="Featured">${icon('star', 13)}</span>` : ''}</span>
          <span class="song-artist">${p.artist || 'Unknown artist'}</span>
        </span>
        <span class="song-meta">
          ${p.category_name ? html`<span class="chip" style="--c:${p.category_color}">${p.category_name}</span>` : ''}
          ${p.capo ? html`<span class="chip chip--plain">Capo ${p.capo}</span>` : ''}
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
