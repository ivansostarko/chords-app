import type { Post, Setlist } from '../../shared/types';
import { api } from '../api';
import { mountSheet, type MountedSheet } from '../render/mount';
import type { View } from '../router';
import { site } from '../state';
import { setTitle } from '../ui/components';
import { $, html, setHTML } from '../ui/dom';

export function setlistsView(): View {
  return {
    async render(outlet) {
      setTitle('Setlists', site.name, { description: `Public song lists for practice and performance from ${site.name}.` });
      const { items } = await api.setlists().then((items) => ({ items }));
      setHTML(
        outlet,
        html`<main class="container page">
          <header class="page-head"><p class="eyebrow">Playlists</p><h1>Setlists</h1><p class="muted">Song lists for practice and performance.</p></header>
          ${items.length
            ? html`<div class="setlist-cards">${items.map((s) => html`<a class="setlist-card" href="/setlist/${s.slug}">
                <span class="eyebrow">${s.song_count} ${s.song_count === 1 ? 'song' : 'songs'}</span><h2>${s.name}</h2><p>${s.description || 'Open setlist'}</p>
              </a>`)}</div>`
            : html`<div class="empty-state"><p>No public setlists yet.</p></div>`}
        </main>`,
      );
    },
  };
}

export function performanceView(): View {
  let sheet: MountedSheet | null = null;
  const cleanup: (() => void)[] = [];

  return {
    destroy() {
      sheet?.destroy();
      cleanup.forEach((fn) => fn());
    },
    async render(outlet, ctx) {
      const setlist = await api.setlist(ctx.params.slug!) as Setlist;
      setTitle(`${setlist.name} · Setlist`, site.name, {
        description: setlist.description || `${setlist.name}: a ${setlist.songs.length}-song setlist from ${site.name}.`,
      });
      let index = 0;
      let post: Post | null = null;
      setHTML(outlet, html`<main class="performance">
        <header class="performance-head">
          <a href="/setlists">← Setlists</a><div><h1>${setlist.name}</h1><p class="muted">${setlist.description}</p></div>
          <span class="performance-count" id="performance-count"></span>
        </header>
        <div class="performance-stage" id="performance-stage" aria-live="polite"></div>
        <nav class="performance-controls" aria-label="Setlist navigation">
          <button type="button" class="btn" data-act="previous">← Previous</button>
          <button type="button" class="btn btn-primary" data-act="next">Next →</button>
        </nav>
      </main>`);
      const stage = $('#performance-stage', outlet)!;
      const previous = $('[data-act="previous"]', outlet) as HTMLButtonElement;
      const next = $('[data-act="next"]', outlet) as HTMLButtonElement;

      const show = async (target: number) => {
        if (target < 0 || target >= setlist.songs.length) return;
        sheet?.destroy();
        sheet = null;
        index = target;
        post = await api.post(setlist.songs[index]!.slug);
        setHTML(stage, html`<article class="performance-song">
          <p class="eyebrow">${post.artist || 'Song'} · ${post.song_key || 'Key not set'}${post.capo ? ` · Capo ${post.capo}` : ''}</p>
          <h2>${post.title}</h2>
          <div class="sheet" id="performance-sheet"></div>
          <a class="muted small" href="/song/${post.slug}">Open full song page</a>
        </article>`);
        sheet = mountSheet($('#performance-sheet', stage)!, post.content, post.content_format, { player: true });
        $('#performance-count', outlet)!.textContent = `${index + 1} / ${setlist.songs.length}`;
        previous.disabled = index === 0;
        next.disabled = index === setlist.songs.length - 1;
      };
      previous.addEventListener('click', () => void show(index - 1));
      next.addEventListener('click', () => void show(index + 1));

      let startX = 0;
      const onTouchStart = (event: TouchEvent) => { startX = event.changedTouches[0]?.clientX ?? 0; };
      const onTouchEnd = (event: TouchEvent) => {
        const delta = (event.changedTouches[0]?.clientX ?? startX) - startX;
        if (Math.abs(delta) > 60) void show(index + (delta < 0 ? 1 : -1));
      };
      const onKey = (event: KeyboardEvent) => {
        if (event.metaKey || event.ctrlKey || event.altKey || /INPUT|TEXTAREA|SELECT/.test((event.target as HTMLElement).tagName)) return;
        if (event.key === 'ArrowRight' || event.key === 'PageDown') void show(index + 1);
        if (event.key === 'ArrowLeft' || event.key === 'PageUp') void show(index - 1);
      };
      stage.addEventListener('touchstart', onTouchStart, { passive: true });
      stage.addEventListener('touchend', onTouchEnd, { passive: true });
      document.addEventListener('keydown', onKey);
      cleanup.push(
        () => stage.removeEventListener('touchstart', onTouchStart),
        () => stage.removeEventListener('touchend', onTouchEnd),
        () => document.removeEventListener('keydown', onKey),
      );

      if (setlist.songs.length) await show(0);
      else setHTML(stage, html`<p class="muted">This setlist has no published songs.</p>`);
    },
  };
}
