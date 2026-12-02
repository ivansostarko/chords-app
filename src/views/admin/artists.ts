import { api, ApiError } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { html, setHTML } from '../../ui/dom';
import { toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

export function adminArtistsView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Artists', site.name);
      const main = adminLayout(outlet, '/admin/artists', html`<div class="admin-loading">Loading…</div>`);
      let artists = await api.admin.artists().catch(handleAdminError);
      const draw = () =>
        setHTML(
          main,
          html`<header class="admin-head"><div><h1>Artists</h1><p class="muted">${artists.length} artists</p></div></header>
            <section class="panel artist-create">
              <h2>Add artist</h2>
              <form id="artist-form" class="row"><label class="field grow"><span>Artist name</span><input name="name" required maxlength="120" /></label>
                <button type="submit" class="btn btn-primary">Add artist</button></form>
              <p class="field-error" id="artist-error"></p>
            </section>
            ${artists.length
              ? html`<ul class="cat-admin-list">${artists.map((artist) => html`<li class="cat-admin">
                  <div class="grow"><strong>${artist.artist}</strong></div>
                  <a class="chip chip--plain" href="/admin/posts?artist=${encodeURIComponent(artist.artist)}">${artist.count} songs</a>
                </li>`)}</ul>`
              : html`<div class="empty-state small"><p>No artists yet. Add one above.</p></div>`}`,
        );
      draw();
      main.addEventListener('submit', async (event) => {
        if ((event.target as HTMLElement).id !== 'artist-form') return;
        event.preventDefault();
        const form = event.target as HTMLFormElement;
        const name = String(new FormData(form).get('name') ?? '').trim();
        const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        button.disabled = true;
        try {
          await api.admin.createArtist({ name });
          artists = await api.admin.artists();
          toast('Artist added', 'ok');
          draw();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          const errorEl = main.querySelector('#artist-error');
          if (errorEl) errorEl.textContent = error instanceof Error ? error.message : 'Could not add artist';
        } finally {
          button.disabled = false;
        }
      });
    },
  };
}
