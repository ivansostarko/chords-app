import type { Category } from '../../../shared/types';
import { slugify } from '../../../shared/slug';
import { api, ApiError } from '../../api';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { setTitle } from '../../ui/components';
import { $, esc, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

const PALETTE = ['#e4572e', '#f2a541', '#f6d55c', '#2ec4b6', '#3a86ff', '#8338ec', '#ff006e', '#6a994e', '#a0a0a0'];

function openCategoryDialog(cat: Partial<Category> | null): Promise<boolean> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dialog dialog--wide';
    const c = cat ?? {};
    d.innerHTML = html`
      <form class="stack" novalidate>
        <h2>${c.id ? 'Edit category' : 'New category'}</h2>
        <label class="field"><span>Name</span><input name="name" value="${c.name ?? ''}" required maxlength="80" /></label>
        <label class="field"><span>Slug <small class="muted">— URL: /category/<b class="slug-preview">${c.slug ?? ''}</b></small></span>
          <input name="slug" value="${c.slug ?? ''}" maxlength="80" placeholder="auto from name" /></label>
        <label class="field"><span>Description</span><textarea name="description" rows="2" maxlength="500">${c.description ?? ''}</textarea></label>
        <div class="field-row">
          <label class="field"><span>Colour</span>
            <span class="color-row">
              <input name="color" type="color" value="${c.color ?? PALETTE[0]}" />
              ${PALETTE.map((p) => html`<button type="button" class="swatch" style="--c:${p}" data-color="${p}" aria-label="Use ${p}"></button>`)}
            </span>
          </label>
          <label class="field field--narrow"><span>Sort order</span><input name="sort_order" type="number" value="${c.sort_order ?? 0}" /></label>
        </div>
        <p class="form-error" role="alert" hidden></p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${c.id ? 'Save' : 'Create'}</button>
        </div>
      </form>`.value;
    document.body.appendChild(d);
    const form = d.querySelector('form')!;
    const nameEl = form.elements.namedItem('name') as HTMLInputElement;
    const slugEl = form.elements.namedItem('slug') as HTMLInputElement;
    const preview = d.querySelector('.slug-preview')!;
    const updatePreview = () => (preview.textContent = slugify(slugEl.value || nameEl.value));
    nameEl.addEventListener('input', updatePreview);
    slugEl.addEventListener('input', updatePreview);
    updatePreview();
    d.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) =>
      b.addEventListener('click', () => ((form.elements.namedItem('color') as HTMLInputElement).value = b.dataset.color!)),
    );
    const close = (ok: boolean) => {
      d.close();
      d.remove();
      resolve(ok);
    };
    d.querySelector('[data-act="cancel"]')!.addEventListener('click', () => close(false));
    d.addEventListener('cancel', () => close(false));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const body = {
        name: String(fd.get('name')),
        slug: String(fd.get('slug')),
        description: String(fd.get('description')),
        color: String(fd.get('color')),
        sort_order: Number(fd.get('sort_order')) || 0,
      };
      const errEl = d.querySelector<HTMLElement>('.form-error')!;
      try {
        if (c.id) await api.admin.updateCategory(c.id, body);
        else await api.admin.createCategory(body);
        toast(c.id ? 'Category saved' : 'Category created', 'ok');
        close(true);
      } catch (err) {
        const details = err instanceof ApiError && err.details ? Object.entries(err.details).map(([k, v]) => `${k}: ${v}`).join(' · ') : '';
        errEl.innerHTML = esc(details || (err as Error).message);
        errEl.hidden = false;
      }
    });
    d.showModal();
    nameEl.focus();
  });
}

export function adminCategoriesView(): View {
  return {
    async render(outlet) {
      if (!(await requireAuth())) return;
      setTitle('Categories', site.name);
      const main = adminLayout(outlet, '/admin/categories', html`<div class="admin-loading">Loading…</div>`);
      const cats = await api.admin.categories().catch(handleAdminError);
      const reload = () => navigate('/admin/categories', true);

      setHTML(
        main,
        html`
          <header class="admin-head">
            <div><h1>Categories</h1><p class="muted">${cats.length} categories · lower sort order appears first</p></div>
            <button class="btn btn-primary" data-act="new">${icon('plus', 16)} New category</button>
          </header>
          ${cats.length
            ? html`<ul class="cat-admin-list">
                ${cats.map(
                  (c) => html`<li class="cat-admin" style="--c:${c.color}">
                    <span class="cat-dot" aria-hidden="true"></span>
                    <div class="grow">
                      <strong>${c.name}</strong> <span class="muted small">/category/${c.slug}</span>
                      ${c.description ? html`<div class="muted small">${c.description}</div>` : ''}
                    </div>
                    <span class="muted small hide-sm">#${c.sort_order}</span>
                    <a class="chip chip--plain" href="/admin/posts?category=${c.id}">${c.post_count ?? 0} songs</a>
                    <span class="row-actions">
                      <a class="icon-btn" href="/category/${c.slug}" title="View" aria-label="View">${icon('eye', 16)}</a>
                      <button class="icon-btn" data-edit="${c.id}" title="Edit" aria-label="Edit">${icon('edit', 16)}</button>
                      <button class="icon-btn danger" data-del="${c.id}" title="Delete" aria-label="Delete">${icon('trash', 16)}</button>
                    </span>
                  </li>`,
                )}
              </ul>`
            : html`<div class="empty-state small"><p>No categories yet.</p></div>`}`,
      );

      main.addEventListener('click', async (e) => {
        const t = e.target as Element;
        if (t.closest('[data-act="new"]')) {
          if (await openCategoryDialog(null)) reload();
          return;
        }
        const edit = t.closest<HTMLElement>('[data-edit]');
        if (edit) {
          const cat = cats.find((c) => c.id === Number(edit.dataset.edit));
          if (cat && (await openCategoryDialog(cat))) reload();
          return;
        }
        const del = t.closest<HTMLElement>('[data-del]');
        if (del) {
          const cat = cats.find((c) => c.id === Number(del.dataset.del))!;
          const ok = await confirmDialog({
            title: `Delete “${cat.name}”?`,
            message: `${cat.post_count ?? 0} song(s) in this category will become uncategorised. Songs are not deleted.`,
            confirm: 'Delete category',
            danger: true,
          });
          if (!ok) return;
          try {
            await api.admin.deleteCategory(cat.id);
            toast('Category deleted', 'ok');
            reload();
          } catch (err) {
            toast((err as Error).message, 'error');
          }
        }
      });
      $('[data-act="new"]', main)?.focus();
    },
  };
}
