import type { AlbumInput, AlbumSummary } from '../../../shared/types';
import { api, ApiError } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, $$, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

export function adminAlbumsView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Albums', site.name);
      const main = adminLayout(outlet, '/admin/albums', html`<div class="admin-loading">Loading…</div>`);
      const [artists, albums] = await Promise.all([api.admin.artists(), api.admin.albums()]).catch(handleAdminError);
      let editing: AlbumSummary | null = null;
      let coverKey = '';
      let query = '';
      const filterAlbums = () => {
        const search = query.trim().toLocaleLowerCase();
        let visible = 0;
        $$('.album-admin-card', main).forEach((card) => {
          const matches = !search || (card.dataset.search ?? '').includes(search);
          card.hidden = !matches;
          if (matches) visible++;
        });
        const showing = $('[data-albums-showing]', main);
        if (showing) showing.textContent = `${visible} shown`;
        const noMatches = $('[data-albums-no-matches]', main);
        if (noMatches) noMatches.hidden = albums.length === 0 || visible > 0;
      };
      const draw = () => {
        coverKey = editing?.cover_art_key ?? '';
        setHTML(
          main,
          html`<header class="admin-head album-admin-head">
              <div><p class="album-eyebrow">Your catalog</p><h1>Albums</h1><p class="muted">Organize releases, artwork, and the songs that belong together.</p></div>
              <div class="album-total"><strong>${albums.length}</strong><span>${albums.length === 1 ? 'album' : 'albums'}</span></div>
            </header>
            <div class="album-admin-layout">
              <section class="panel album-editor-panel">
                <div class="album-panel-heading">
                  <span class="album-panel-icon">${icon('folder', 18)}</span>
                  <div><h2>${editing ? 'Edit album' : 'Create an album'}</h2><p class="muted small">${editing ? 'Update release details and artwork.' : 'Add a release to your catalog.'}</p></div>
                </div>
                <form id="album-form">
                  <label class="field"><span>Album title <b class="required-mark">*</b></span><input name="title" required maxlength="120" value="${editing?.title ?? ''}" placeholder="e.g. Rumours" /></label>
                  <label class="field"><span>Artist <b class="required-mark">*</b></span><select name="artist_id" required>
                    <option value="">Choose an artist</option>
                    ${artists.map((artist) => html`<option value="${artist.id}" ${editing?.artist_id === artist.id ? 'selected' : ''}>${artist.artist}</option>`)}
                  </select><small class="muted">Not listed? <a href="/admin/artists">Create an artist</a>.</small></label>
                  <div class="field-grid album-secondary-fields">
                    <label class="field"><span>URL slug</span><input name="slug" maxlength="100" value="${editing?.slug ?? ''}" placeholder="Generated from title" /></label>
                    <label class="field"><span>Release year</span><input name="release_year" type="number" min="1800" max="2100" value="${editing?.release_year ?? ''}" placeholder="Optional" /></label>
                  </div>
                  <label class="field"><span>Description</span><textarea name="description" rows="3" maxlength="1000" placeholder="A short note about this release">${editing?.description ?? ''}</textarea></label>
                  <div class="field album-cover-field">
                    <span>Cover artwork</span>
                    <div class="album-cover-upload">
                      <div class="album-cover-preview" id="album-cover-preview">
                        ${coverKey
                          ? html`<img src="/media/${coverKey}" alt="Album cover preview" />`
                          : html`${icon('music', 24)}`}
                      </div>
                      <div class="album-cover-copy">
                        <strong>${coverKey ? 'Replace the cover' : 'Add a cover'}</strong>
                        <small class="muted">JPEG, PNG, WebP or AVIF · max 5 MB</small>
                        <input type="file" data-act="cover" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Upload album cover artwork" />
                        <small class="muted" data-cover-status aria-live="polite"></small>
                      </div>
                    </div>
                  </div>
                  <div class="album-form-actions">
                    <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Create album'}</button>
                    ${editing ? html`<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>` : ''}
                  </div>
                  <p class="field-error" id="album-error" role="alert"></p>
                </form>
              </section>
              <section class="panel album-library-panel">
                <div class="album-library-heading">
                  <div><p class="album-eyebrow">Collection</p><h2>Saved albums</h2></div>
                  <span class="album-total album-total--small">${albums.length}</span>
                </div>
                ${albums.length ? html`
                  <label class="album-search">
                    <input type="search" data-album-search value="${query}" placeholder="Search title or artist" aria-label="Search albums" />
                    ${icon('search', 17)}
                  </label>
                  <div class="album-list-summary"><span data-albums-showing></span><span>${albums.length} total</span></div>
                  <ul class="album-admin-list">${albums.map((album) => html`
                    <li class="album-admin-card" data-album-card data-search="${`${album.title} ${album.artist} ${album.description}`.toLocaleLowerCase()}">
                      <div class="album-admin-art">
                        ${album.cover_art_key
                          ? html`<img src="/media/${album.cover_art_key}" alt="" loading="lazy" />`
                          : html`${icon('music', 24)}`}
                      </div>
                      <div class="album-admin-info">
                        <h3>${album.title}</h3>
                        <p class="album-admin-artist">${album.artist}</p>
                        <span class="album-song-count">${album.song_count} ${album.song_count === 1 ? 'song' : 'songs'}</span>
                        ${album.description ? html`<p class="album-admin-description">${album.description}</p>` : ''}
                        <div class="album-admin-actions">
                          <button type="button" class="btn btn-ghost btn-sm" data-edit="${album.id}">Edit details</button>
                          ${album.song_count ? html`<a class="btn btn-ghost btn-sm" href="/album/${album.slug}">View album</a>` : ''}
                          <button type="button" class="btn btn-ghost btn-sm danger" data-delete="${album.id}">Delete</button>
                        </div>
                      </div>
                    </li>`)}
                  </ul>
                  <p class="album-no-matches muted" data-albums-no-matches hidden>No albums match that search.</p>
                ` : html`<div class="album-empty-state">
                  <span class="album-empty-icon">${icon('folder', 24)}</span>
                  <strong>Your album library is empty</strong>
                  <p class="muted">Create an album here, then link songs to it from the song editor.</p>
                </div>`}
              </section>
            </div>`,
        );
        filterAlbums();
      };
      draw();

      main.addEventListener('input', (event) => {
        if (!(event.target instanceof HTMLInputElement) || !event.target.matches('[data-album-search]')) return;
        query = event.target.value;
        filterAlbums();
      });

      main.addEventListener('click', async (event) => {
        const target = (event.target as Element).closest<HTMLElement>('[data-act], [data-edit], [data-delete]');
        if (!target) return;
        if (target.dataset.act === 'cancel') {
          editing = null;
          draw();
        } else if (target.dataset.edit) {
          editing = albums.find((album) => album.id === Number(target.dataset.edit)) ?? null;
          draw();
        } else if (target.dataset.delete) {
          const album = albums.find((item) => item.id === Number(target.dataset.delete));
          if (!album || !(await confirmDialog({
            title: 'Delete album?',
            message: `“${album.title}” will be removed. Its songs will remain, but will no longer be linked to an album.`,
            confirm: 'Delete',
            danger: true,
          }))) return;
          try {
            await api.admin.deleteAlbum(album.id);
            albums.splice(albums.indexOf(album), 1);
            if (editing?.id === album.id) editing = null;
            toast('Album deleted', 'ok');
            draw();
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleAdminError(error);
            toast(error instanceof Error ? error.message : 'Could not delete album', 'error');
          }
        }
      });

      main.addEventListener('change', async (event) => {
        const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-act="cover"]');
        const file = input?.files?.[0];
        if (!input || !file) return;
        input.value = '';
        input.disabled = true;
        const status = $('[data-cover-status]', main);
        if (status) status.textContent = 'Uploading cover…';
        try {
          const uploaded = await api.admin.uploadAlbumArt(file);
          coverKey = uploaded.key;
          setHTML($('#album-cover-preview', main)!, html`<img src="${uploaded.url}" alt="Album cover preview" />`);
          toast('Cover uploaded', 'ok');
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          toast(error instanceof Error ? error.message : 'Could not upload cover', 'error');
        } finally {
          input.disabled = false;
          if (status) status.textContent = '';
        }
      });

      main.addEventListener('submit', async (event) => {
        if ((event.target as HTMLElement).id !== 'album-form') return;
        event.preventDefault();
        const form = event.target as HTMLFormElement;
        const data = new FormData(form);
        const input: AlbumInput = {
          title: String(data.get('title') ?? ''),
          slug: String(data.get('slug') ?? ''),
          artist_id: Number(data.get('artist_id')),
          description: String(data.get('description') ?? ''),
          release_year: String(data.get('release_year') ?? '') ? Number(data.get('release_year')) : null,
          cover_art_key: coverKey,
        };
        const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        submit.disabled = true;
        try {
          const saved = editing ? await api.admin.updateAlbum(editing.id, input) : await api.admin.createAlbum(input);
          const existingIndex = albums.findIndex((album) => album.id === saved.id);
          if (existingIndex < 0) albums.push(saved);
          else albums[existingIndex] = saved;
          albums.sort((a, b) => a.title.localeCompare(b.title));
          editing = null;
          toast('Album saved', 'ok');
          draw();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          const errorElement = $('#album-error', main);
          if (errorElement) errorElement.textContent = error instanceof Error ? error.message : 'Could not save album';
        } finally {
          submit.disabled = false;
        }
      });
    },
  };
}
