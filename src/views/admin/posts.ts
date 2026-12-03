import { api, ApiError, type AdminPostListParams } from '../../api';
import type { Paginated, PostSummary } from '../../../shared/types';
import { navigate, type View } from '../../router';
import { site } from '../../state';
import { pagination, setTitle } from '../../ui/components';
import { $, formatDate, html, setHTML } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { confirmDialog, toast } from '../../ui/toast';
import { adminLayout, handleAdminError, requireAuth } from './shell';

type SortKey = 'updated' | 'title' | 'artist' | 'status' | 'popular';
type AdminSort = NonNullable<AdminPostListParams['sort']>;

function sortDirection(sort: AdminSort, key: SortKey): 'ascending' | 'descending' | 'none' {
  if (sort === key) return key === 'updated' || key === 'popular' ? 'descending' : 'ascending';
  if (sort === `${key}_desc`) return 'descending';
  if (sort === `${key}_asc`) return 'ascending';
  return 'none';
}

function nextSort(sort: AdminSort, key: SortKey): AdminSort {
  const direction = sortDirection(sort, key);
  if (direction === 'none') return key;
  if (direction === 'ascending') return key === 'updated' || key === 'popular' ? key : `${key}_desc` as AdminSort;
  return key === 'updated' || key === 'popular' ? `${key}_asc` as AdminSort : key;
}

function sortableHeader(label: string, key: SortKey, sort: AdminSort, className = '') {
  const direction = sortDirection(sort, key);
  const indicator = direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕';
  const nextDirection =
    direction === 'none'
      ? key === 'updated' || key === 'popular' ? 'descending' : 'ascending'
      : direction === 'ascending' ? 'descending' : 'ascending';
  return html`<th class="${className}" aria-sort="${direction}">
    <button class="table-sort" type="button" data-sort="${key}" aria-label="Sort by ${label} ${nextDirection}">
      ${label}<span aria-hidden="true">${indicator}</span>
    </button>
  </th>`;
}

function resultsMarkup(list: Paginated<PostSummary>, sort: AdminSort, query: URLSearchParams) {
  return list.items.length
    ? html`<div class="table-wrap"><table class="table">
        <thead><tr>
          ${sortableHeader('Title', 'title', sort)}
          ${sortableHeader('Artist', 'artist', sort, 'hide-sm')}
          ${sortableHeader('Status', 'status', sort)}
          ${sortableHeader('Views', 'popular', sort, 'hide-sm')}
          ${sortableHeader('Edited', 'updated', sort, 'hide-sm')}
          <th><span class="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>
          ${list.items.map(
            (p) => html`<tr>
              <td><a href="/admin/posts/${p.id}" class="strong">${p.title}</a>${p.featured ? html` <span class="star">${icon('star', 12)}</span>` : ''}</td>
              <td class="hide-sm">${p.artist || html`<span class="muted">—</span>`}</td>
              <td><span class="status status--${p.status}">${p.status === 'published' ? 'Active' : 'Draft'}</span></td>
              <td class="hide-sm">${p.views}</td>
              <td class="hide-sm muted">${formatDate(p.updated_at)}</td>
              <td class="row-actions">
                ${p.status === 'published' ? html`<a class="icon-btn" href="/song/${p.slug}" title="View" aria-label="View">${icon('eye', 16)}</a>` : ''}
                <a class="icon-btn" href="/admin/posts/${p.id}" title="Edit" aria-label="Edit">${icon('edit', 16)}</a>
                <button class="icon-btn danger" data-del="${p.id}" data-title="${p.title}" title="Delete" aria-label="Delete">${icon('trash', 16)}</button>
              </td>
            </tr>`,
          )}
        </tbody>
      </table></div>
      ${pagination(list, query)}`
    : html`<div class="empty-state small"><p>No songs match.</p><a class="btn" href="/admin/posts/new">Create a song</a></div>`;
}

export function adminPostsView(): View {
  let searchTimer = 0;
  let requestNumber = 0;
  let disposed = false;
  const cancelSearch = () => {
    disposed = true;
    window.clearTimeout(searchTimer);
    requestNumber++;
  };
  return {
    destroy() {
      cancelSearch();
    },
    async render(outlet, ctx) {
      if (!(await requireAuth())) return;
      if (disposed) return;
      setTitle('Songs', site.name);
      const q = ctx.query;
      let status = (q.get('status') as 'all' | 'draft' | 'published') || 'all';
      let artist = q.get('artist') ?? '';
      let search = q.get('q') ?? '';
      let sort = (q.get('sort') as AdminSort) || 'updated';
      const page = Number(q.get('page')) || 1;

      const main = adminLayout(outlet, '/admin/posts', html`<div class="admin-loading">Loading…</div>`);
      const [artists, list] = await Promise.all([
        api.admin.artists(),
        api.admin.posts({ status, artist, q: search, sort, page }),
      ]).catch(handleAdminError);
      if (disposed) return;

      setHTML(
        main,
        html`
          <header class="admin-head">
            <div><h1>Songs</h1><p class="muted"><span data-total>${list.total}</span> total</p></div>
            <a class="btn btn-primary" href="/admin/posts/new">${icon('plus', 16)} New song</a>
          </header>
          <form class="filters" id="f">
            <input type="search" name="q" value="${search}" placeholder="Search songs…" aria-label="Search songs" />
            <select name="status" aria-label="Status">
              <option value="all" ${status === 'all' ? 'selected' : ''}>All statuses</option>
              <option value="published" ${status === 'published' ? 'selected' : ''}>Active</option>
              <option value="draft" ${status === 'draft' ? 'selected' : ''}>Draft</option>
            </select>
            <select name="artist" aria-label="Artist">
              <option value="">All artists</option>
              ${artists.map((a) => html`<option value="${a.artist}" ${a.artist === artist ? 'selected' : ''}>${a.artist}</option>`)}
            </select>
          </form>
          <div id="post-results">${resultsMarkup(list, sort, q)}</div>
          <p class="sr-only" data-search-status role="status" aria-live="polite"></p>`,
      );

      const form = $('#f', main) as HTMLFormElement;
      const searchInput = form.elements.namedItem('q') as HTMLInputElement;
      const results = $('#post-results', main)!;
      const total = $('[data-total]', main)!;
      const searchStatus = $('[data-search-status]', main)!;
      searchStatus.textContent = `${list.total} songs found${search ? ` for ${search}` : ''}.`;
      let activePage = page;
      const makeQuery = (pageNumber = 1) => {
        const params = new URLSearchParams();
        if (search.trim()) params.set('q', search.trim());
        if (status !== 'all') params.set('status', status);
        if (artist) params.set('artist', artist);
        if (sort !== 'updated') params.set('sort', sort);
        if (pageNumber > 1) params.set('page', String(pageNumber));
        return params;
      };
      const searchNow = async () => {
        window.clearTimeout(searchTimer);
        const currentRequest = ++requestNumber;
        search = searchInput.value;
        if (search.trim()) activePage = 1;
        try {
          const currentPage = activePage;
          const nextList = await api.admin.posts({
            status,
            artist,
            q: search,
            sort,
            page: currentPage,
          });
          if (disposed || currentRequest !== requestNumber) return;
          const params = makeQuery(currentPage);
          setHTML(results, resultsMarkup(nextList, sort, params));
          total.textContent = String(nextList.total);
          searchStatus.textContent = `${nextList.total} songs found${search.trim() ? ` for ${search.trim()}` : ''}.`;
          history.replaceState(history.state, '', `/admin/posts${params.size ? `?${params}` : ''}`);
        } catch (error) {
          if (disposed || currentRequest !== requestNumber) return;
          if (error instanceof ApiError && error.status === 401) {
            try {
              handleAdminError(error);
            } catch {
              return;
            }
          }
          toast(error instanceof Error ? error.message : 'Could not search songs', 'error');
        }
      };

      form.addEventListener('input', (event) => {
        if ((event.target as HTMLElement).getAttribute('name') !== 'q') return;
        window.clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => void searchNow(), 220);
      });
      form.addEventListener('change', (event) => {
        if ((event.target as HTMLElement).getAttribute('name') === 'q') return;
        status = (form.elements.namedItem('status') as HTMLSelectElement).value as typeof status;
        artist = (form.elements.namedItem('artist') as HTMLSelectElement).value;
        search = searchInput.value;
        navigate(`/admin/posts${makeQuery(1).size ? `?${makeQuery(1)}` : ''}`, true);
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        void searchNow();
      });

      main.addEventListener('click', async (event) => {
        const sortButton = (event.target as Element).closest<HTMLButtonElement>('[data-sort]');
        if (sortButton) {
          sort = nextSort(sort, sortButton.dataset.sort as SortKey);
          search = searchInput.value;
          const params = makeQuery(1);
          navigate(`/admin/posts${params.size ? `?${params}` : ''}`, true);
          return;
        }
        const btn = (event.target as Element).closest<HTMLButtonElement>('[data-del]');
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
