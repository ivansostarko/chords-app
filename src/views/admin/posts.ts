import { api } from '../../api';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { pagination, setTitle } from '../../ui/components';
import { $, formatDate, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

export function adminPostsView(): View {
  return {
    async render(outlet, ctx) {
      if (!(await requireAuth())) return;
      setTitle('Songs', site.name);
      const q = ctx.query;
      const status = (q.get('status') as 'all' | 'draft' | 'published') || 'all';
      const category = q.get('category') ?? '';
      const search = q.get('q') ?? '';
      const sort = (q.get('sort') as 'updated' | 'title' | 'popular') || 'updated';
      const page = Number(q.get('page')) || 1;

      const main = adminLayout(outlet, '/admin/posts', html`<div class="admin-loading">Loading…</div>`);
      const [cats, list] = await Promise.all([
        api.admin.categories(),
        api.admin.posts({ status, category, q: search, sort, page }),
      ]).catch(handleAdminError);

      setHTML(
        main,
        html`
          <header class="admin-head">
            <div><h1>Songs</h1><p class="muted">${list.total} total</p></div>
            <a class="btn btn-primary" href="/admin/posts/new">${icon('plus', 16)} New song</a>
          </header>
          <form class="filters" id="f">
            <input type="search" name="q" value="${search}" placeholder="Search…" aria-label="Search" />
            <select name="status" aria-label="Status">
              ${['all', 'published', 'draft'].map((s) => html`<option value="${s}" ${s === status ? 'selected' : ''}>${s[0]!.toUpperCase() + s.slice(1)}</option>`)}
            </select>
            <select name="category" aria-label="Category">
              <option value="">All categories</option>
              <option value="none" ${category === 'none' ? 'selected' : ''}>Uncategorised</option>
              ${cats.map((c) => html`<option value="${c.id}" ${String(c.id) === category ? 'selected' : ''}>${c.name}</option>`)}
            </select>
            <select name="sort" aria-label="Sort">
              <option value="updated" ${sort === 'updated' ? 'selected' : ''}>Last edited</option>
              <option value="title" ${sort === 'title' ? 'selected' : ''}>Title</option>
              <option value="popular" ${sort === 'popular' ? 'selected' : ''}>Views</option>
            </select>
          </form>
          ${list.items.length
            ? html`<div class="table-wrap"><table class="table">
                <thead><tr><th>Title</th><th class="hide-sm">Category</th><th>Status</th><th class="hide-sm">Views</th><th class="hide-sm">Edited</th><th><span class="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  ${list.items.map(
                    (p) => html`<tr>
                      <td><a href="/admin/posts/${p.id}" class="strong">${p.title}</a>${p.featured ? html` <span class="star">${icon('star', 12)}</span>` : ''}<div class="muted small">${p.artist}</div></td>
                      <td class="hide-sm">${p.category_name ? html`<span class="chip" style="--c:${p.category_color}">${p.category_name}</span>` : html`<span class="muted">—</span>`}</td>
                      <td><span class="status status--${p.status}">${p.status}</span></td>
                      <td class="hide-sm">${p.views}</td>
                      <td class="hide-sm muted">${formatDate(p.updated_at)}</td>
                      <td class="row-actions">
                        ${p.status === 'published' ? html`<a class="icon-btn" href="/song/${p.slug}" title="View" aria-label="View">${icon('eye', 16)}</a>` : ''}
                        <a class="icon-btn" href="/admin/posts/${p.id}" title="Edit" aria-label="Edit">${icon('edit', 16)}</a>
                        <button class="icon-btn danger" data-del="${p.id}" data-title="${p.title}" title="Delete" aria-label="Delete">${icon('trash', 16)}</button>
                      </td>
                    </tr>`,
                  )}
                </tbody></table></div>
                ${pagination(list, q)}`
            : html`<div class="empty-state small"><p>No songs match.</p><a class="btn" href="/admin/posts/new">Create a song</a></div>`}`,
      );

      const form = $('#f', main) as HTMLFormElement;
      const go = () => {
        const sp = new URLSearchParams();
        for (const [k, v] of new FormData(form)) if (String(v) && !(k === 'status' && v === 'all') && !(k === 'sort' && v === 'updated')) sp.set(k, String(v));
        navigate(`/admin/posts${sp.toString() ? `?${sp}` : ''}`, true);
      };
      form.addEventListener('change', go);
      form.addEventListener('submit', (e) => (e.preventDefault(), go()));
      main.addEventListener('click', async (e) => {
        const btn = (e.target as Element).closest<HTMLButtonElement>('[data-del]');
        if (!btn) return;
        const ok = await confirmDialog({ title: 'Delete song?', message: `“${btn.dataset.title}” will be permanently deleted.`, confirm: 'Delete', danger: true });
        if (!ok) return;
        try {
          await api.admin.deletePost(Number(btn.dataset.del));
          toast('Song deleted', 'ok');
          navigate(location.pathname + location.search, true);
        } catch (err) {
          toast((err as Error).message, 'error');
        }
      });
    },
  };
}
