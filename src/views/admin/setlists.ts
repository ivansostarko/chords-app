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
  return html`<section class="panel setlist-editor">
    <h2>${setlist ? 'Edit setlist' : 'New setlist'}</h2>
    <form id="setlist-form">
      <label class="field"><span>Name *</span><input name="name" required maxlength="120" value="${setlist?.name ?? ''}" /></label>
      <label class="field"><span>Slug</span><input name="slug" maxlength="100" value="${setlist?.slug ?? ''}" placeholder="auto" /></label>
      <label class="field"><span>Description</span><textarea name="description" rows="2" maxlength="500">${setlist?.description ?? ''}</textarea></label>
      <label class="check"><input name="is_public" type="checkbox" ${setlist?.is_public !== false ? 'checked' : ''} /> Public</label>
      <label class="field"><span>Add a song</span><select id="available-song">${songs.filter((s) => !selectedSet.has(s.id)).map((s) => html`<option value="${s.id}">${s.title}${s.artist ? ` — ${s.artist}` : ''} (${s.status})</option>`)}</select></label>
      <button class="btn" type="button" data-act="add">Add song</button>
      <ol class="setlist-order" id="setlist-order">${songs.filter((s) => selectedSet.has(s.id)).sort((a, b) => selected.indexOf(a.id) - selected.indexOf(b.id)).map((s) => html`<li data-song-id="${s.id}"><span class="grow">${s.title}${s.artist ? ` — ${s.artist}` : ''}</span><button type="button" class="icon-btn" data-act="up" aria-label="Move up">↑</button><button type="button" class="icon-btn" data-act="down" aria-label="Move down">↓</button><button type="button" class="icon-btn" data-act="remove" aria-label="Remove">×</button></li>`)}</ol>
      <div class="row"><button class="btn btn-primary" type="submit">${setlist ? 'Save changes' : 'Create setlist'}</button>
        ${setlist ? html`<button class="btn" type="button" data-act="cancel">Cancel edit</button>` : ''}</div>
      <p class="field-error" id="setlist-error"></p>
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

      const draw = () => setHTML(main, html`<header class="admin-head"><div><h1>Setlists</h1><p class="muted">Arrange songs for a performance.</p></div></header>
        <div class="admin-cols"><section class="panel"><h2>Saved setlists</h2>
          ${setlists.length ? html`<ul class="mini-list">${setlists.map((s) => html`<li><div><strong>${s.name}</strong><span class="muted small"> · ${s.song_count} songs · ${s.is_public ? 'public' : 'private'}</span></div><div class="row"><button type="button" class="btn btn-ghost" data-edit="${s.id}">Edit</button>${s.is_public ? html`<a class="btn btn-ghost" href="/setlist/${s.slug}">View</a>` : ''}<button type="button" class="btn btn-ghost danger" data-delete="${s.id}">Delete</button></div></li>`)}</ul>` : html`<p class="muted">No setlists yet.</p>`}
          </section>${editor(editing, songs, selected)}</div>`);

      draw();
      main.addEventListener('click', async (event) => {
        const target = (event.target as Element).closest<HTMLElement>('[data-act], [data-edit], [data-delete]');
        if (!target) return;
        if (target.dataset.delete) {
          const item = setlists.find((s) => s.id === Number(target.dataset.delete));
          if (!item || !(await confirmDialog({ title: 'Delete setlist?', message: `“${item.name}” will be permanently deleted.`, confirm: 'Delete', danger: true }))) return;
          try {
            await api.admin.deleteSetlist(item.id);
            setlists.splice(setlists.indexOf(item), 1);
            if (editing?.id === item.id) { editing = null; selected = []; }
            toast('Setlist deleted', 'ok');
            draw();
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) handleAdminError(err);
            toast(err instanceof Error ? err.message : 'Could not delete setlist', 'error');
          }
          return;
        }
        if (target.dataset.edit) {
          editing = setlists.find((s) => s.id === Number(target.dataset.edit)) ?? null;
          if (!editing) return;
          const full = await api.admin.setlist(editing.id);
          selected = full.songs.map((s) => s.id);
          draw();
          return;
        }
        const action = target.dataset.act;
        if (action === 'cancel') { editing = null; selected = []; draw(); return; }
        if (action === 'add') {
          const select = $('#available-song', main) as HTMLSelectElement;
          const id = Number(select.value);
          if (id && !selected.includes(id)) selected.push(id);
          draw();
          return;
        }
        const li = target.closest('li[data-song-id]');
        if (!li) return;
        const id = Number(li.getAttribute('data-song-id'));
        const index = selected.indexOf(id);
        if (action === 'remove') selected = selected.filter((item) => item !== id);
        if (action === 'up' && index > 0) [selected[index - 1], selected[index]] = [selected[index]!, selected[index - 1]!];
        if (action === 'down' && index >= 0 && index < selected.length - 1) [selected[index], selected[index + 1]] = [selected[index + 1]!, selected[index]!];
        draw();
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
        try {
          const saved = editing ? await api.admin.updateSetlist(editing.id, input) : await api.admin.createSetlist(input);
          const index = setlists.findIndex((s) => s.id === saved.id);
          if (index >= 0) setlists[index] = saved;
          else setlists.push(saved);
          editing = null;
          selected = [];
          toast('Setlist saved', 'ok');
          draw();
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) handleAdminError(err);
          $('#setlist-error', main)!.textContent = err instanceof Error ? err.message : 'Could not save setlist';
        }
      });
    },
  };
}
