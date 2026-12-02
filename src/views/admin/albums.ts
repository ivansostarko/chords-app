import type { AlbumInput, AlbumSummary } from '../../../shared/types';
import { api, ApiError } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, html, setHTML } from '../../ui/dom';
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
      const draw = () => {
        coverKey = editing?.cover_art_key ?? '';
        setHTML(
          main,
          html`<header class="admin-head"><div><h1>Albums</h1><p class="muted">Connect a release to its artist and songs.</p></div></header>
            <div class="admin-cols">
              <section class="panel">
                <h2>${editing ? 'Edit album' : 'Add album'}</h2>
                <form id="album-form">
                  <label class="field"><span>Title *</span><input name="title" required maxlength="120" value="${editing?.title ?? ''}" /></label>
                  <label class="field"><span>Artist *</span><select name="artist_id" required>
                    <option value="">Choose artist</option>
                    ${artists.map((artist) => html`<option value="${artist.id}" ${editing?.artist_id === artist.id ? 'selected' : ''}>${artist.artist}</option>`)}
                  </select><small class="muted">Need an artist? <a href="/admin/artists">Add one</a>.</small></label>
                  <label class="field"><span>Slug</span><input name="slug" maxlength="100" value="${editing?.slug ?? ''}" placeholder="auto" /></label>
                  <label class="field"><span>Release year</span><input name="release_year" type="number" min="1800" max="2100" value="${editing?.release_year ?? ''}" /></label>
                  <label class="field"><span>Description</span><textarea name="description" rows="3" maxlength="1000">${editing?.description ?? ''}</textarea></label>
                  <label class="field"><span>Cover photo</span><input type="file" data-act="cover" accept="image/jpeg,image/png,image/webp,image/avif" />
                    <small class="muted">JPEG, PNG, WebP or AVIF; maximum 5 MB.</small>
                    ${coverKey ? html`<img class="album-art-preview" src="/media/${coverKey}" alt="Album cover preview" />` : ''}
                  </label>
                  <div class="row"><button type="submit" class="btn btn-primary">${editing ? 'Save album' : 'Create album'}</button>
                    ${editing ? html`<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>` : ''}</div>
                  <p class="field-error" id="album-error"></p>
                </form>
              </section>
              <section class="panel"><h2>Saved albums</h2>
                ${albums.length ? html`<ul class="mini-list">${albums.map((album) => html`<li>
                  <div class="grow">${album.cover_art_key ? html`<img class="album-admin-thumb" src="/media/${album.cover_art_key}" alt="" />` : ''}
                    <strong>${album.title}</strong><span class="muted small"> · ${album.artist} · ${album.song_count} songs</span></div>
                  <div class="row"><button type="button" class="btn btn-ghost" data-edit="${album.id}">Edit</button>
                    ${album.song_count ? html`<a class="btn btn-ghost" href="/album/${album.slug}">View</a>` : ''}
                    <button type="button" class="btn btn-ghost danger" data-delete="${album.id}">Delete</button></div>
                </li>`)}</ul>` : html`<p class="muted">No albums yet.</p>`}
              </section>
            </div>`,
        );
      };
      draw();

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
        try {
          const uploaded = await api.admin.uploadAlbumArt(file);
          coverKey = uploaded.key;
          const preview = document.createElement('img');
          preview.className = 'album-art-preview';
          preview.src = uploaded.url;
          preview.alt = 'Album cover preview';
          input.closest('label')?.append(preview);
          toast('Cover uploaded', 'ok');
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          toast(error instanceof Error ? error.message : 'Could not upload cover', 'error');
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
