import type { ArtistSummary } from '../../../shared/types';
import { api, ApiError } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, html, setHTML } from '../../ui/dom';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

export function adminArtistsView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Artists', site.name);
      const main = adminLayout(outlet, '/admin/artists', html`<div class="admin-loading">Loading…</div>`);
      let artists = await api.admin.artists().catch(handleAdminError);
      let editing: ArtistSummary | null = null;
      let imageKey = '';
      let artistSearch = '';
      const filterArtists = () => {
        const rows = [...main.querySelectorAll<HTMLElement>('[data-artist-row]')];
        const needle = artistSearch.trim().toLocaleLowerCase();
        let visible = 0;
        rows.forEach((row) => {
          const matches = !needle || row.dataset.artist?.toLocaleLowerCase().includes(needle) === true;
          row.hidden = !matches;
          if (matches) visible++;
        });
        const count = $('[data-artist-count]', main);
        if (count) count.textContent = `${visible} of ${artists.length} artists`;
        const empty = $('[data-artist-empty]', main);
        if (empty) empty.hidden = visible > 0;
      };
      const draw = () => {
        imageKey = editing?.image_key ?? '';
        setHTML(
          main,
          html`<header class="admin-head">
              <div><h1>Artists</h1><p class="muted">Manage artists and their linked songs and albums.</p></div>
              <span class="chip chip--plain">${artists.length} artists</span>
            </header>
            <section class="panel artist-create">
              <h2>${editing ? 'Edit artist' : 'Add artist'}</h2>
              <form id="artist-form" class="artist-form">
                <label class="field grow"><span>Artist name</span><input name="name" required maxlength="120" value="${editing?.artist ?? ''}" /></label>
                <div class="field artist-image-field">
                  <span>Artist image</span>
                  <div class="artist-image-upload">
                    <div class="artist-image-preview" id="artist-image-preview">
                      ${imageKey ? html`<img src="/media/${imageKey}" alt="Artist image preview" />` : html`<span aria-hidden="true">♪</span>`}
                    </div>
                    <div class="artist-image-copy">
                      <small class="muted">JPEG, PNG, WebP or AVIF · max 5 MB</small>
                      <input type="file" data-act="artist-image" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Upload artist image" />
                      <span data-image-actions>${imageKey ? html`<button type="button" class="btn btn-ghost btn-sm" data-act="remove-image">Remove image</button>` : ''}</span>
                      <small class="muted" data-image-status aria-live="polite"></small>
                    </div>
                  </div>
                </div>
                <div class="artist-form-actions">
                  <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Add artist'}</button>
                  ${editing ? html`<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>` : ''}
                </div>
              </form>
              <p class="field-error" id="artist-error" role="alert"></p>
            </section>
            ${artists.length
              ? html`<section class="artist-list-tools" aria-label="Search artists">
                  <label class="field"><span>Search artists</span><input type="search" data-artist-search value="${artistSearch}" placeholder="Type an artist name…" /></label>
                  <span class="muted small" data-artist-count aria-live="polite"></span>
                </section>
                <ul class="cat-admin-list artist-admin-list">${artists.map((artist) => html`<li class="cat-admin artist-admin-row" data-artist-row data-artist="${artist.artist}">
                  <div class="artist-admin-avatar">
                    ${artist.image_key ? html`<img src="/media/${artist.image_key}" alt="" loading="lazy" />` : html`<span aria-hidden="true">♪</span>`}
                  </div>
                  <div class="grow artist-admin-name"><strong>${artist.artist}</strong>
                    <span class="muted small">${artist.count} songs · ${artist.album_count} albums</span></div>
                  <div class="artist-admin-actions">
                    <a class="chip chip--plain" href="/admin/posts?artist=${encodeURIComponent(artist.artist)}">View songs</a>
                    ${artist.album_count ? html`<a class="btn btn-ghost" href="/admin/albums">Manage albums</a>` : ''}
                    <button type="button" class="btn btn-ghost" data-edit="${artist.id}">Edit</button>
                    <button type="button" class="btn btn-ghost danger" data-delete="${artist.id}">Delete</button>
                  </div>
                </li>`)}</ul><p class="muted small artist-search-empty" data-artist-empty role="status" hidden>No artists match that search.</p>`
              : html`<div class="empty-state small"><p>No artists yet. Add one above.</p></div>`}`,
        );
        if (artists.length) {
          filterArtists();
        }
      };
      draw();
      main.addEventListener('input', (event) => {
        if ((event.target as HTMLElement).matches('[data-artist-search]')) {
          artistSearch = (event.target as HTMLInputElement).value;
          filterArtists();
        }
      });

      main.addEventListener('click', async (event) => {
        const target = (event.target as Element).closest<HTMLElement>('[data-act], [data-edit], [data-delete]');
        if (!target) return;
        if (target.dataset.act === 'cancel') {
          editing = null;
          draw();
          return;
        }
        if (target.dataset.act === 'remove-image') {
          imageKey = '';
          setHTML($('#artist-image-preview', main)!, html`<span aria-hidden="true">♪</span>`);
          setHTML($('[data-image-actions]', main)!, html``);
          return;
        }
        if (target.dataset.edit) {
          editing = artists.find((artist) => artist.id === Number(target.dataset.edit)) ?? null;
          draw();
          $('input[name="name"]', main)?.focus();
          return;
        }
        const artist = artists.find((item) => item.id === Number(target.dataset.delete));
        if (!artist) return;
        if (artist.album_count > 0) {
          toast('Delete or reassign this artist’s albums before deleting the artist', 'error');
          return;
        }
        if (
          !(await confirmDialog({
            title: 'Delete artist?',
            message: `${artist.count} linked song${artist.count === 1 ? '' : 's'} will remain, but will no longer be linked to this artist.`,
            confirm: 'Delete',
            danger: true,
          }))
        ) {
          return;
        }
        try {
          await api.admin.deleteArtist(artist.id);
          artists = artists.filter((item) => item.id !== artist.id);
          if (editing?.id === artist.id) editing = null;
          toast('Artist deleted', 'ok');
          draw();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          toast(error instanceof Error ? error.message : 'Could not delete artist', 'error');
        }
      });

      main.addEventListener('change', async (event) => {
        const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-act="artist-image"]');
        const file = input?.files?.[0];
        if (!input || !file) return;
        input.value = '';
        input.disabled = true;
        const status = $('[data-image-status]', main);
        if (status) status.textContent = 'Uploading image…';
        try {
          const uploaded = await api.admin.uploadAlbumArt(file);
          imageKey = uploaded.key;
          setHTML($('#artist-image-preview', main)!, html`<img src="${uploaded.url}" alt="Artist image preview" />`);
          setHTML($('[data-image-actions]', main)!, html`<button type="button" class="btn btn-ghost btn-sm" data-act="remove-image">Remove image</button>`);
          toast('Artist image uploaded', 'ok');
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          toast(error instanceof Error ? error.message : 'Could not upload artist image', 'error');
        } finally {
          input.disabled = false;
          if (status) status.textContent = '';
        }
      });

      main.addEventListener('submit', async (event) => {
        if ((event.target as HTMLElement).id !== 'artist-form') return;
        event.preventDefault();
        const form = event.target as HTMLFormElement;
        const name = String(new FormData(form).get('name') ?? '').trim();
        const wasEditing = Boolean(editing);
        const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        button.disabled = true;
        try {
          if (editing) await api.admin.updateArtist(editing.id, { name, image_key: imageKey });
          else await api.admin.createArtist({ name, image_key: imageKey });
          artists = await api.admin.artists();
          editing = null;
          toast(wasEditing ? 'Artist updated' : 'Artist added', 'ok');
          draw();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          const errorEl = $('#artist-error', main);
          if (errorEl) errorEl.textContent = error instanceof Error ? error.message : 'Could not save artist';
        } finally {
          button.disabled = false;
        }
      });
    },
  };
}
