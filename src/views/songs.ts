import { api } from '../api';
import { navigate, type View } from '../router';
import { site } from '../state';
import { pagination, setTitle, skeletonList, songList } from '../ui/components';
import { $, html, setHTML } from '../ui/dom';

/** /songs — browse & search with filters. Also used for /category/:slug. */
export function songsView(mode: 'all' | 'category' = 'all'): View {
  return {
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
      const category = mode === 'category' ? cats.find((c) => c.slug === categorySlug) : undefined;
      if (mode === 'category' && !category) {
        setHTML(outlet, html`<div class="container empty-state"><h1>Category not found</h1><a class="btn" href="/categories">All categories</a></div>`);
        return;
      }

      const heading = category?.name ?? (artist ? artist : tag ? `#${tag}` : search ? `Results for “${search}”`
        : instrument ? `${instrument === 'guitar' ? 'Guitar' : 'Ukulele'} songs` : 'All songs');
      setTitle(heading, site.name, {
        description: category?.description || (artist
          ? `Browse songs by ${artist} in the ${site.name} songbook.`
          : tag
            ? `Browse songs tagged ${tag} in the ${site.name} songbook.`
            : search
              ? `Search songs, artists and lyrics in the ${site.name} songbook.`
              : instrument
                ? `Browse ${instrument} songs in the ${site.name} songbook.`
              : `Browse guitar chords, lyrics and tabs in the ${site.name} songbook.`),
        noindex: Boolean(search || tag || artist || instrument || q.get('category')),
      });

      setHTML(
        outlet,
        html`
          <div class="container page">
            <header class="page-head ${category ? 'page-head--cat' : ''}" style="${category ? `--c:${category.color}` : ''}">
              ${category ? html`<p class="eyebrow">Category</p>` : artist ? html`<p class="eyebrow">Artist</p>` : ''}
              <h1>${heading}</h1>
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
            <div id="results">${skeletonList(8)}</div>
          </div>`,
      );

      const form = $('#filters', outlet) as HTMLFormElement;
      const submit = () => {
        const fd = new FormData(form);
        const sp = new URLSearchParams();
        for (const [k, v] of fd) if (String(v).trim()) sp.set(k, String(v).trim());
        navigate(`${location.pathname}${sp.toString() ? `?${sp}` : ''}`, true);
      };
      form.addEventListener('change', submit);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit();
      });

      const result = await api.posts({ q: search, category: categorySlug, tag, artist, instrument: instrument || undefined, sort, page, pageSize: 25 });
      setHTML(
        $('#results', outlet)!,
        html`<p class="muted result-count">${result.total} ${result.total === 1 ? 'song' : 'songs'}</p>
          ${songList(result.items, search ? 'Nothing matched your search.' : 'No songs here yet.')}
          ${pagination(result, q)}`,
      );
    },
  };
}
