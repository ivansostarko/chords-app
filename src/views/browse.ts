import { api } from '../api';
import type { View } from '../router';
import { site } from '../state';
import { categoryCard, setTitle } from '../ui/components';
import { html, setHTML } from '../ui/dom';

export function categoriesView(): View {
  return {
    async render(outlet) {
      setTitle('Categories', site.name, { description: `Browse songs by category on ${site.name}.` });
      const cats = await api.categories();
      setHTML(
        outlet,
        html`<div class="container page">
          <header class="page-head"><h1>Categories</h1></header>
          ${cats.length ? html`<div class="cat-grid">${cats.map(categoryCard)}</div>` : html`<p class="muted">No categories yet.</p>`}
        </div>`,
      );
    },
  };
}

export function artistsView(): View {
  return {
    async render(outlet) {
      setTitle('Artists', site.name, { description: `Browse artists and their songs in the ${site.name} songbook.` });
      const artists = await api.artists();
      const groups = new Map<string, typeof artists>();
      for (const a of artists) {
        const letter = /[a-z]/i.test(a.artist[0] ?? '') ? a.artist[0]!.toUpperCase() : '#';
        groups.set(letter, [...(groups.get(letter) ?? []), a]);
      }
      setHTML(
        outlet,
        html`<div class="container page">
          <header class="page-head"><h1>Artists</h1><p class="lead">${artists.length} artists</p></header>
          <nav class="az" aria-label="Jump to letter">${[...groups.keys()].map((l) => html`<a href="#letter-${l}">${l}</a>`)}</nav>
          <div class="artist-groups">
            ${[...groups].map(
              ([letter, list]) => html`<section class="artist-group" id="letter-${letter}">
                <h2>${letter}</h2>
                <ul>${list.map((a) => html`<li>
                  <a class="artist-list-link" href="/songs?artist=${encodeURIComponent(a.artist)}">
                    ${a.latest_song_image_key
                      ? html`<img class="artist-song-art" src="/media/${a.latest_song_image_key}" alt="" loading="lazy" />`
                      : ''}
                    <span>${a.artist}</span>
                  </a>
                  <span class="muted">${a.count}</span>
                </li>`)}</ul>
              </section>`,
            )}
          </div>
        </div>`,
      );
    },
  };
}

export function notFoundView(): View {
  return {
    render(outlet) {
      setTitle('Not found', site.name, { description: 'The page you requested could not be found.', noindex: true });
      setHTML(
        outlet,
        html`<div class="container empty-state">
          <p class="big-chord" aria-hidden="true">N.C.</p>
          <h1>Page not found</h1>
          <p class="muted">That page has no chords. Try the song list instead.</p>
          <a class="btn btn-primary" href="/songs">Browse songs</a>
        </div>`,
      );
    },
  };
}
