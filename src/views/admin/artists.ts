import { api } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { html, setHTML } from '../../ui/dom';
import { adminLayout, handleAdminError, requireAuth } from './shell';

export function adminArtistsView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Artists', site.name);
      const main = adminLayout(outlet, '/admin/artists', html`<div class="admin-loading">Loading…</div>`);
      const artists = await api.admin.artists().catch(handleAdminError);
      setHTML(
        main,
        html`<header class="admin-head">
            <div><h1>Artists</h1><p class="muted">${artists.length} artists · edit artist names in each song</p></div>
          </header>
          ${artists.length
            ? html`<ul class="cat-admin-list">
                ${artists.map(
                  (artist) => html`<li class="cat-admin">
                    <div class="grow"><strong>${artist.artist}</strong></div>
                    <a class="chip chip--plain" href="/admin/posts?artist=${encodeURIComponent(artist.artist)}">${artist.count} songs</a>
                  </li>`,
                )}
              </ul>`
            : html`<div class="empty-state small"><p>No artists yet. Add one to a song to get started.</p></div>`}`,
      );
    },
  };
}
