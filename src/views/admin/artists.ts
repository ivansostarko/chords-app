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
      const draw = () =>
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
                <div class="artist-form-actions">
                  <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Add artist'}</button>
                  ${editing ? html`<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>` : ''}
                </div>
              </form>
              <p class="field-error" id="artist-error" role="alert"></p>
            </section>
            ${artists.length
              ? html`<ul class="cat-admin-list artist-admin-list">${artists.map((artist) => html`<li class="cat-admin artist-admin-row">
                  <div class="grow artist-admin-name"><strong>${artist.artist}</strong>
                    <span class="muted small">${artist.count} songs · ${artist.album_count} albums</span></div>
                  <div class="artist-admin-actions">
                    <a class="chip chip--plain" href="/admin/posts?artist=${encodeURIComponent(artist.artist)}">View songs</a>
                    ${artist.album_count ? html`<a class="btn btn-ghost" href="/admin/albums">Manage albums</a>` : ''}
                    <button type="button" class="btn btn-ghost" data-edit="${artist.id}">Edit</button>
                    <button type="button" class="btn btn-ghost danger" data-delete="${artist.id}">Delete</button>
                  </div>
                </li>`)}</ul>`
              : html`<div class="empty-state small"><p>No artists yet. Add one above.</p></div>`}`,
        );
      draw();

      main.addEventListener('click', async (event) => {
        const target = (event.target as Element).closest<HTMLElement>('[data-act="cancel"], [data-edit], [data-delete]');
        if (!target) return;
        if (target.dataset.act === 'cancel') {
          editing = null;
          draw();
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

      main.addEventListener('submit', async (event) => {
        if ((event.target as HTMLElement).id !== 'artist-form') return;
        event.preventDefault();
        const form = event.target as HTMLFormElement;
        const name = String(new FormData(form).get('name') ?? '').trim();
        const wasEditing = Boolean(editing);
        const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        button.disabled = true;
        try {
          if (editing) await api.admin.updateArtist(editing.id, { name });
          else await api.admin.createArtist({ name });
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
