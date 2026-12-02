import { api } from '../api';
import type { View } from '../router';
import { site } from '../state';
import { songList, setTitle } from '../ui/components';
import { html, setHTML } from '../ui/dom';

export function albumsView(): View {
  return {
    async render(outlet) {
      setTitle('Albums', site.name, { description: `Browse albums and their songs in the ${site.name} songbook.` });
      const albums = await api.albums();
      setHTML(
        outlet,
        html`<div class="container page">
          <header class="page-head"><h1>Albums</h1><p class="lead">${albums.length} albums</p></header>
          ${albums.length
            ? html`<div class="album-grid">
                ${albums.map(
                  (album) => html`<a class="album-card" href="/album/${album.slug}">
                    ${album.cover_art_key
                      ? html`<img src="/media/${album.cover_art_key}" alt="" loading="lazy" />`
                      : html`<span class="album-card-placeholder" aria-hidden="true">♪</span>`}
                    <span><strong>${album.title}</strong><small>${album.artist} · ${album.song_count} songs</small></span>
                  </a>`,
                )}
              </div>`
            : html`<p class="muted">No albums have been added yet.</p>`}
        </div>`,
      );
    },
  };
}

export function albumView(): View {
  return {
    async render(outlet, ctx) {
      const album = await api.album(ctx.params.slug!);
      setTitle(`${album.title} – ${album.artist}`, site.name, {
        description: `${album.title} by ${album.artist}${album.release_year ? ` (${album.release_year})` : ''}.`,
        type: 'article',
        image: album.cover_art_key ? new URL(`/media/${album.cover_art_key}`, site.url).href : undefined,
      });
      setHTML(
        outlet,
        html`<div class="container page album-page">
          <nav class="crumbs" aria-label="Breadcrumb"><a href="/albums">Albums</a><span>/</span><span>${album.title}</span></nav>
          <header class="album-head">
            ${album.cover_art_key ? html`<img class="album-cover" src="/media/${album.cover_art_key}" alt="Cover of ${album.title}" />` : ''}
            <div><p class="eyebrow">${album.artist}</p><h1>${album.title}</h1>
              ${album.release_year ? html`<p class="muted">${album.release_year}</p>` : ''}
              ${album.description ? html`<p class="lead">${album.description}</p>` : ''}
              <a href="/songs?artist=${encodeURIComponent(album.artist)}">More by ${album.artist}</a>
            </div>
          </header>
          <section aria-labelledby="album-songs-heading">
            <h2 id="album-songs-heading">Songs</h2>
            ${songList(album.songs, 'No published songs are linked to this album yet.')}
          </section>
        </div>`,
      );
    },
  };
}
