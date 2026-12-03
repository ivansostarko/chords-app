import { api } from '../api';
import { navigate, type View } from '../router';
import { site } from '../state';
import { pagination, setTitle, skeletonList, songList } from '../ui/components';
import { $, html, setHTML } from '../ui/dom';

/** /songs — browse & search with filters. Also used for /category/:slug. */
export function songsView(mode: 'all' | 'category' = 'all'): View {
  let disposed = false;
  let searchTimer = 0;
  let requestVersion = 0;

  return {
    destroy() {
      disposed = true;
      window.clearTimeout(searchTimer);
      requestVersion++;
    },
    async render(outlet, ctx) {
      const q = ctx.query;
      const categorySlug = mode === 'category' ? ctx.params.slug! : q.get('category') ?? '';
      const tag = q.get('tag') ?? '';
      const artist = q.get('artist') ?? '';
      const requestedInstrument = q.get('instrument');
      const instrument: 'guitar' | 'ukulele' | '' = requestedInstrument === 'guitar' || requestedInstrument === 'ukulele'
        ? requestedInstrument
        : '';
      const search = q.get('q') ?? '';
      const sort = (q.get('sort') as 'recent' | 'title' | 'popular') || (mode === 'category' ? 'title' : 'recent');
      const page = Number(q.get('page')) || 1;

      const cats = await api.categories();
      if (disposed) return;
      const category = mode === 'category' ? cats.find((c) => c.slug === categorySlug) : undefined;
      if (mode === 'category' && !category) {
        setHTML(outlet, html`<div class="container empty-state"><h1>Category not found</h1><a class="btn" href="/categories">All categories</a></div>`);
        return;
      }

      const headingFor = (term: string) => category?.name ?? (artist ? artist : tag ? `#${tag}` : term
        ? `Results for “${term}”`
        : instrument
          ? `${instrument === 'guitar' ? 'Guitar' : 'Ukulele'} songs`
          : 'All songs');
      const updateTitle = (term: string) => {
        const heading = headingFor(term);
        setTitle(heading, site.name, {
          description: category?.description || (artist
            ? `Browse songs by ${artist} in the ${site.name} songbook.`
            : tag
              ? `Browse songs tagged ${tag} in the ${site.name} songbook.`
              : term
                ? `Search songs, artists and lyrics in the ${site.name} songbook.`
                : instrument
                  ? `Browse ${instrument} songs in the ${site.name} songbook.`
                  : `Browse guitar chords, lyrics and tabs in the ${site.name} songbook.`),
          noindex: Boolean(term || tag || artist || instrument || q.get('category')),
        });
        const headingElement = $('header h1', outlet);
        if (headingElement) headingElement.textContent = heading;
      };
      setHTML(
        outlet,
        html`
          <div class="container page">
            <header class="page-head ${category ? 'page-head--cat' : ''}" style="${category ? `--c:${category.color}` : ''}">
              ${category ? html`<p class="eyebrow">Category</p>` : artist ? html`<p class="eyebrow">Artist</p>` : ''}
              <h1>${headingFor(search)}</h1>
              ${category?.description ? html`<p class="lead">${category.description}</p>` : ''}
            </header>
            <form class="filters" id="filters">
              <input type="search" name="q" value="${search}" placeholder="Filter by title, artist, lyrics…" aria-label="Search" />
              ${mode === 'all'
                ? html`<select name="category" aria-label="Category">
                    <option value="">All categories</option>
                    ${cats.map((c) => html`<option value="${c.slug}" ${c.slug === categorySlug ? 'selected' : ''}>${c.name}</option>`)}
                  </select>`
                : ''}
              <select name="instrument" aria-label="Instrument">
                <option value="">All instruments</option>
                <option value="guitar" ${instrument === 'guitar' ? 'selected' : ''}>Guitar</option>
                <option value="ukulele" ${instrument === 'ukulele' ? 'selected' : ''}>Ukulele</option>
              </select>
              <select name="sort" aria-label="Sort">
                <option value="recent" ${sort === 'recent' ? 'selected' : ''}>Newest</option>
                <option value="title" ${sort === 'title' ? 'selected' : ''}>A → Z</option>
                <option value="popular" ${sort === 'popular' ? 'selected' : ''}>Most viewed</option>
              </select>
              ${tag ? html`<input type="hidden" name="tag" value="${tag}" />` : ''}
              ${artist ? html`<input type="hidden" name="artist" value="${artist}" />` : ''}
            </form>
            ${tag || artist || instrument ? html`<p class="active-filters">Filtered by ${tag ? html`<span class="tag">#${tag}</span>` : ''} ${artist ? html`<span class="tag">${artist}</span>` : ''} ${instrument ? html`<span class="tag">${instrument}</span>` : ''} <a href="${location.pathname}">clear</a></p>` : ''}
            <div id="results" aria-live="polite" aria-busy="true">${skeletonList(8)}</div>
          </div>`,
      );
      updateTitle(search);

      const form = $('#filters', outlet) as HTMLFormElement;
      const collectQuery = () => {
        const sp = new URLSearchParams(location.search);
        const fd = new FormData(form);
        for (const [k, v] of fd) {
          const value = String(v).trim();
          if (value) sp.set(k, value);
          else sp.delete(k);
        }
        sp.delete('page');
        return sp;
      };
      const syncSearchUrl = () => {
        const sp = collectQuery();
        navigate(`${location.pathname}${sp.toString() ? `?${sp}` : ''}`, true);
      };
      const loadResults = async (resultPage: number, version: number) => {
        const params = collectQuery();
        const term = params.get('q') ?? '';
        const selectedInstrument = params.get('instrument');
        const selectedSort = params.get('sort');
        const resultsEl = $('#results', outlet)!;
        resultsEl.setAttribute('aria-busy', 'true');
        try {
          const result = await api.posts({
            q: term,
            category: params.get('category') ?? categorySlug,
            tag: params.get('tag') ?? '',
            artist: params.get('artist') ?? '',
            instrument: selectedInstrument === 'guitar' || selectedInstrument === 'ukulele'
              ? selectedInstrument
              : undefined,
            sort: selectedSort === 'title' || selectedSort === 'popular' ? selectedSort : 'recent',
            page: resultPage,
            pageSize: 25,
          });
          if (disposed || version !== requestVersion) return;
          setHTML(
            resultsEl,
            html`<p class="muted result-count">${result.total} ${result.total === 1 ? 'song' : 'songs'}</p>
              ${songList(result.items, term ? 'Nothing matched your search.' : 'No songs here yet.')}
              ${pagination(result, params)}`,
          );
        } catch (error) {
          if (disposed || version !== requestVersion) return;
          const message = error instanceof Error ? error.message : 'Please try again.';
          setHTML(resultsEl, html`<div class="empty-state small" role="alert"><p>Could not load songs. ${message}</p></div>`);
        } finally {
          if (!disposed && version === requestVersion) resultsEl.removeAttribute('aria-busy');
        }
      };
      const searchInput = $('input[name="q"]', form) as HTMLInputElement;
      const resultsEl = $('#results', outlet)!;
      const onSearchInput = () => {
        window.clearTimeout(searchTimer);
        const version = ++requestVersion;
        const sp = collectQuery();
        history.replaceState(null, '', `${location.pathname}${sp.toString() ? `?${sp}` : ''}`);
        updateTitle(searchInput.value.trim());
        resultsEl.setAttribute('aria-busy', 'true');
        searchTimer = window.setTimeout(() => void loadResults(1, version), 250);
      };
      const onFilterChange = (event: Event) => {
        if (event.target === searchInput) return;
        syncSearchUrl();
      };
      const onSubmit = (event: Event) => {
        event.preventDefault();
        window.clearTimeout(searchTimer);
        const version = ++requestVersion;
        const sp = collectQuery();
        history.replaceState(null, '', `${location.pathname}${sp.toString() ? `?${sp}` : ''}`);
        updateTitle(searchInput.value.trim());
        void loadResults(1, version);
      };
      searchInput.addEventListener('input', onSearchInput);
      form.addEventListener('change', onFilterChange);
      form.addEventListener('submit', (e) => {
        onSubmit(e);
      });

      void loadResults(page, ++requestVersion);
    },
  };
}
