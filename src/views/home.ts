import { api } from '../api';
import { site } from '../state';
import { setTitle, skeletonList, songList } from '../ui/components';
import { $, html, setHTML } from '../ui/dom';
import { icon } from '../ui/icons';
import { navigate, type View } from '../router';

export function homeView(): View {
  return {
    async render(outlet) {
      setTitle('', site.name);
      setHTML(
        outlet,
        html`
          <section class="hero">
            <div class="container hero-inner">
              <div class="hero-copy">
                <p class="eyebrow">${icon('music', 14)} The ${site.name} songbook</p>
                <h1 class="hero-title">Find your next <span>favorite song.</span></h1>
                <p class="hero-sub">${site.description}</p>
                <form class="hero-search" role="search" action="/songs">
                  ${icon('search', 20)}
                  <input name="q" type="search" placeholder="Search songs, artists, lyrics…" aria-label="Search songs" />
                  <button class="btn btn-primary" type="submit">${icon('search', 16)} Search</button>
                </form>
                <div class="hero-links">
                  <a class="hero-link" href="/songs">Browse all songs <span aria-hidden="true">→</span></a>
                  <a class="hero-link" href="/artists">Explore artists <span aria-hidden="true">→</span></a>
                </div>
              </div>
              <div class="hero-visual" aria-hidden="true">
                <div class="hero-record"></div>
                <div class="hero-sheet">
                  <div class="hero-sheet-head"><span>YOUR NEXT SET</span><span>♪</span></div>
                  <div class="hero-chords"><span>G</span><span>D</span><span>Em</span><span>C</span></div>
                  <div class="hero-staff"></div>
                  <div class="hero-sheet-foot"><span>CHORDS · LYRICS · TABS</span><span>01 — ∞</span></div>
                </div>
                <div class="hero-sticker">PLAY<br />YOUR WAY</div>
              </div>
            </div>
          </section>
          <div class="container home-grid">
            <section class="home-main">
              <div class="section-head" id="featured-head" hidden><h2>Featured</h2></div>
              <div id="featured"></div>
              <div class="section-head"><h2>Latest songs</h2><a href="/songs" class="link-more">All songs →</a></div>
              <div id="recent">${skeletonList(6)}</div>
            </section>
            <aside class="home-side">
              <div class="section-head"><h2>Artists</h2><a href="/artists" class="link-more">All →</a></div>
              <div id="artists" class="tag-cloud"></div>
              <div class="section-head"><h2>Tags</h2></div>
              <div id="tags" class="tag-cloud"></div>
            </aside>
          </div>`,
      );
      const form = $('.hero-search', outlet) as HTMLFormElement;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = (form.elements.namedItem('q') as HTMLInputElement).value.trim();
        navigate(`/songs${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      });

      const [featured, recent, artists, tags] = await Promise.all([
        api.posts({ featured: true, pageSize: 4 }),
        api.posts({ pageSize: 12 }),
        api.artists(),
        api.tags(),
      ]);
      if (featured.items.length) {
        $('#featured-head', outlet)!.hidden = false;
        setHTML($('#featured', outlet)!, html`<div class="featured-grid">${featured.items.map(
          (p) => html`<a class="feature-card" href="/song/${p.slug}" style="--c:${p.category_color ?? 'var(--accent)'}">
              <span class="feature-key">${p.song_key || '♪'}</span>
              <span class="feature-title">${p.title}</span>
              <span class="feature-artist">${p.artist}</span>
            </a>`,
        )}</div>`);
      }
      setHTML($('#recent', outlet)!, songList(recent.items, 'No songs yet — add the first one from the admin panel.'));
      setHTML(
        $('#artists', outlet)!,
        artists.length
          ? html`${artists.slice(0, 24).map((a) => html`<a class="tag" href="/songs?artist=${encodeURIComponent(a.artist)}">${a.artist} <span>${a.count}</span></a>`)}`
          : html`<p class="muted">No artists yet.</p>`,
      );
      setHTML(
        $('#tags', outlet)!,
        tags.length
          ? html`${tags.slice(0, 30).map((t) => html`<a class="tag" href="/songs?tag=${t.tag}">#${t.tag} <span>${t.count}</span></a>`)}`
          : html`<p class="muted">No tags yet.</p>`,
      );
    },
  };
}
