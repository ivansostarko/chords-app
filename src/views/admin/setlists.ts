import type { PostSummary, SetlistSummary } from '../../../shared/types';
import { api, ApiError } from '../../api';
import type { View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, html, setHTML } from '../../ui/dom';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

function editor(setlist: SetlistSummary | null, songs: PostSummary[], selected: number[]) {
  const selectedSet = new Set(selected);
  const available = songs.filter((song) => !selectedSet.has(song.id));
  const orderedSongs = selected.map((id) => songs.find((song) => song.id === id)).filter((song): song is PostSummary => !!song);
  return html`<section class="panel setlist-editor">
    <header class="setlist-editor-head">
      <div><h2>${setlist ? 'Edit setlist' : 'Create a setlist'}</h2>
        <p class="muted small">${setlist ? 'Update its details and running order.' : 'Build a running order for a performance.'}</p></div>
      <span class="chip chip--plain">${selected.length} songs</span>
    </header>
    <form id="setlist-form">
      <label class="field"><span>Name *</span><input name="name" required maxlength="120" value="${setlist?.name ?? ''}" placeholder="Friday night set" /></label>
      <label class="field"><span>Slug</span><input name="slug" maxlength="100" value="${setlist?.slug ?? ''}" placeholder="Auto-generated from the name" /></label>
      <label class="field"><span>Description</span><textarea name="description" rows="2" maxlength="500" placeholder="Optional note for the audience">${setlist?.description ?? ''}</textarea></label>
      <label class="setlist-public-toggle"><input name="is_public" type="checkbox" ${setlist?.is_public !== false ? 'checked' : ''} />
        <span><strong>Public setlist</strong><small class="muted">Public setlists can be opened in performance mode.</small></span></label>
      <div class="setlist-order-head"><h3>Running order</h3><span class="muted small">${selected.length} / 100</span></div>
      <div class="setlist-add-row">
        <label class="field"><span class="sr-only">Choose a song to add</span>
          <select id="available-song" ${available.length ? '' : 'disabled'}>
            ${available.length
              ? available.map((song) => html`<option value="${song.id}">${song.title}${song.artist ? ` — ${song.artist}` : ''} · ${song.status}</option>`)
              : html`<option value="">${songs.length ? 'All available songs are already in this setlist' : 'No songs available yet'}</option>`}
          </select>
        </label>
        <button class="btn btn-ghost" type="button" data-act="add" ${available.length && selected.length < 100 ? '' : 'disabled'}>Add song</button>
      </div>
      ${orderedSongs.length
        ? html`<ol class="setlist-order" id="setlist-order">${orderedSongs.map((song, index) => html`<li data-song-id="${song.id}">
            <span class="setlist-position" aria-label="Position ${index + 1}">${index + 1}</span>
            <div class="setlist-song-copy"><strong>${song.title}</strong>
              <span class="muted small">${song.artist || 'No artist'} · ${song.status}</span></div>
            <div class="setlist-song-actions">
              <button type="button" class="icon-btn" data-act="up" aria-label="Move ${song.title} up" ${index ? '' : 'disabled'}>↑</button>
              <button type="button" class="icon-btn" data-act="down" aria-label="Move ${song.title} down" ${index < orderedSongs.length - 1 ? '' : 'disabled'}>↓</button>
              <button type="button" class="icon-btn danger" data-act="remove" aria-label="Remove ${song.title}">×</button>
            </div>
          </li>`)}</ol>`
        : html`<p class="setlist-order-empty">No songs in this setlist yet. Add one above to set the running order.</p>`}
      <div class="setlist-form-actions">
        <button class="btn btn-primary" type="submit">${setlist ? 'Save changes' : 'Create setlist'}</button>
        ${setlist ? html`<button class="btn btn-ghost" type="button" data-act="cancel">Cancel edit</button>` : ''}
      </div>
      <p class="field-error" id="setlist-error" role="alert"></p>
    </form>
  </section>`;
}

export function adminSetlistsView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Setlists', site.name);
      const main = adminLayout(outlet, '/admin/setlists', html`<div class="admin-loading">Loading…</div>`);
      const [setlists, firstPage] = await Promise.all([
        api.admin.setlists(),
        api.admin.posts({ status: 'all', pageSize: 100, sort: 'title' }),
      ]).catch(handleAdminError);
      const extraPages = await Promise.all(
        Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, index) =>
          api.admin.posts({ status: 'all', pageSize: 100, sort: 'title', page: index + 2 }),
        ),
      ).catch(handleAdminError);
      const songs = [...firstPage.items, ...extraPages.flatMap((page) => page.items)];
      let editing: SetlistSummary | null = null;
      let selected: number[] = [];

      const draw = (preserveForm = false) => {
        const previous = preserveForm
          ? {
              name: ($('input[name="name"]', main) as HTMLInputElement | null)?.value ?? '',
              slug: ($('input[name="slug"]', main) as HTMLInputElement | null)?.value ?? '',
              description: ($('textarea[name="description"]', main) as HTMLTextAreaElement | null)?.value ?? '',
              isPublic: ($('input[name="is_public"]', main) as HTMLInputElement | null)?.checked ?? true,
            }
          : null;
        setHTML(
          main,
          html`<header class="admin-head">
              <div><h1>Setlists</h1><p class="muted">Arrange songs for your next performance.</p></div>
              <span class="chip chip--plain">${setlists.length} setlists · ${setlists.filter((item) => item.is_public).length} public</span>
            </header>
            <div class="admin-cols setlists-admin-cols">
              <section class="panel setlist-library">
                <header class="setlist-library-head"><div><h2>Your setlists</h2><p class="muted small">Public ones can be shared and opened in performance mode.</p></div></header>
                ${setlists.length
                  ? html`<ul class="setlist-admin-list">${setlists.map((item) => html`<li class="setlist-admin-card">
                      <div class="setlist-card-head">
                        <div class="setlist-card-title"><strong>${item.name}</strong>
                          <span class="setlist-visibility ${item.is_public ? 'is-public' : 'is-private'}">${item.is_public ? 'Public' : 'Private'}</span>
                        </div>
                        <span class="setlist-song-count">${item.song_count} songs</span>
                      </div>
                      <p class="setlist-card-description">${item.description || 'No description added.'}</p>
                      <div class="setlist-card-actions">
                        <button type="button" class="btn btn-ghost" data-edit="${item.id}">Edit</button>
                        ${item.is_public ? html`<a class="btn btn-ghost" href="/setlist/${item.slug}">Open setlist</a>` : ''}
                        <button type="button" class="btn btn-ghost danger" data-delete="${item.id}">Delete</button>
                      </div>
                    </li>`)}</ul>`
                  : html`<div class="setlist-library-empty"><strong>No setlists yet</strong><p class="muted small">Create one here, then add songs in the order you want to play them.</p></div>`}
              </section>
              ${editor(editing, songs, selected)}
            </div>`,
        );
        if (previous) {
          ($('input[name="name"]', main) as HTMLInputElement).value = previous.name;
          ($('input[name="slug"]', main) as HTMLInputElement).value = previous.slug;
          ($('textarea[name="description"]', main) as HTMLTextAreaElement).value = previous.description;
          ($('input[name="is_public"]', main) as HTMLInputElement).checked = previous.isPublic;
        }
      };

      draw();
      main.addEventListener('click', async (event) => {
        const target = (event.target as Element).closest<HTMLElement>('[data-act], [data-edit], [data-delete]');
        if (!target) return;
        if (target.dataset.delete) {
          const item = setlists.find((setlist) => setlist.id === Number(target.dataset.delete));
          if (!item || !(await confirmDialog({ title: 'Delete setlist?', message: `“${item.name}” will be permanently deleted.`, confirm: 'Delete', danger: true }))) return;
          try {
            await api.admin.deleteSetlist(item.id);
            setlists.splice(setlists.indexOf(item), 1);
            const resetEditor = editing?.id === item.id;
            if (resetEditor) {
              editing = null;
              selected = [];
            }
            toast('Setlist deleted', 'ok');
            draw(!resetEditor);
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleAdminError(error);
            toast(error instanceof Error ? error.message : 'Could not delete setlist', 'error');
          }
          return;
        }
        if (target.dataset.edit) {
          const item = setlists.find((setlist) => setlist.id === Number(target.dataset.edit));
          if (!item) return;
          target.setAttribute('aria-busy', 'true');
          try {
            const full = await api.admin.setlist(item.id);
            editing = item;
            selected = full.songs.map((song) => song.id);
            draw();
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleAdminError(error);
            toast(error instanceof Error ? error.message : 'Could not load setlist', 'error');
          } finally {
            target.removeAttribute('aria-busy');
          }
          return;
        }
        const action = target.dataset.act;
        if (action === 'cancel') {
          editing = null;
          selected = [];
          draw();
          return;
        }
        if (action === 'add') {
          const select = $('#available-song', main) as HTMLSelectElement;
          const id = Number(select.value);
          if (id && !selected.includes(id) && selected.length < 100) selected.push(id);
          draw(true);
          return;
        }
        const li = target.closest('li[data-song-id]');
        if (!li) return;
        const id = Number(li.getAttribute('data-song-id'));
        const index = selected.indexOf(id);
        if (action === 'remove') selected = selected.filter((item) => item !== id);
        if (action === 'up' && index > 0) [selected[index - 1], selected[index]] = [selected[index]!, selected[index - 1]!];
        if (action === 'down' && index >= 0 && index < selected.length - 1) [selected[index], selected[index + 1]] = [selected[index + 1]!, selected[index]!];
        draw(true);
      });

      main.addEventListener('submit', async (event) => {
        if ((event.target as HTMLElement).id !== 'setlist-form') return;
        event.preventDefault();
        const form = event.target as HTMLFormElement;
        const data = new FormData(form);
        const input = {
          name: String(data.get('name') ?? ''),
          slug: String(data.get('slug') ?? ''),
          description: String(data.get('description') ?? ''),
          is_public: data.get('is_public') === 'on',
          post_ids: selected,
        };
        const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        submit.disabled = true;
        try {
          const saved = editing ? await api.admin.updateSetlist(editing.id, input) : await api.admin.createSetlist(input);
          const index = setlists.findIndex((item) => item.id === saved.id);
          if (index >= 0) setlists[index] = saved;
          else setlists.push(saved);
          editing = null;
          selected = [];
          toast('Setlist saved', 'ok');
          draw();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) handleAdminError(error);
          $('#setlist-error', main)!.textContent = error instanceof Error ? error.message : 'Could not save setlist';
        } finally {
          submit.disabled = false;
        }
      });
    },
  };
}
