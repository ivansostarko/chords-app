import type { Post } from '../../shared/types';
import { api, ApiError } from '../api';
import { renderDiagrams } from '../render/diagrams';
import { mountSheet, type MountedSheet } from '../render/mount';
import { transposeKey } from '../render/transpose';
import type { View } from '../router';
import { site } from '../state';
import { DIFFICULTY_LABEL, setTitle } from '../ui/components';
import { $, $$, formatDate, html, setHTML, store } from '../ui/dom';
import { icon } from '../ui/icons';
import { toast } from '../ui/toast';

interface Prefs {
  fontSize: number;
  diagrams: boolean;
  columns: boolean;
  scrollSpeed: number;
}
const DEFAULT_PREFS: Prefs = { fontSize: 17, diagrams: true, columns: false, scrollSpeed: 30 };

function readPreloaded(slug: string): Post | null {
  const el = document.getElementById('preload-post');
  if (!el) return null;
  el.remove(); // only valid for the first render
  try {
    const p = JSON.parse(el.textContent || '') as Post;
    return p.slug === slug ? p : null;
  } catch {
    return null;
  }
}

/** Turns YouTube/Vimeo URLs into privacy-friendly embed URLs. Returns null for anything else. */
function embedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
    if (host === 'youtube.com') {
      const id = u.searchParams.get('v') ?? u.pathname.match(/\/(?:embed|shorts)\/([\w-]+)/)?.[1];
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === 'vimeo.com') {
      const id = u.pathname.match(/\/(\d+)/)?.[1];
      return id ? `https://player.vimeo.com/video/${id}?dnt=1` : null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function songView(): View {
  let sheet: MountedSheet | null = null;
  let scrollRaf = 0;
  const cleanups: (() => void)[] = [];

  const stopScroll = () => {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
    document.querySelector('[data-act="scroll"]')?.classList.remove('is-on');
  };

  return {
    destroy() {
      sheet?.destroy();
      stopScroll();
      cleanups.forEach((c) => c());
    },

    async render(outlet, ctx) {
      const slug = ctx.params.slug!;
      let post = readPreloaded(slug);
      if (!post) {
        outlet.innerHTML = '<div class="container page"><div class="song-skeleton"></div></div>';
        try {
          post = await api.post(slug);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            setTitle('Song not found', site.name);
            setHTML(outlet, html`<div class="container empty-state"><h1>Song not found</h1><p class="muted">It may have been moved or unpublished.</p><a class="btn btn-primary" href="/songs">Browse songs</a></div>`);
            return;
          }
          throw err;
        }
      }
      const p = post;
      const descriptionLyrics = p.content
        .replace(/\{[^}]*\}/g, '')
        .replace(/\[[^\]]+\]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 110);
      const seoDescription = `${p.title}${p.artist ? ` by ${p.artist}` : ''} chords${p.song_key ? ` in ${p.song_key}` : ''}.${descriptionLyrics ? ` ${descriptionLyrics}` : ''}`;
      setTitle(`${p.title}${p.artist ? ` – ${p.artist}` : ''}`, site.name, {
        description: seoDescription,
        type: 'article',
        image: p.album_art_key ? new URL(`/media/${p.album_art_key}`, site.url).href : undefined,
      });

      // View counter: once per browser session.
      try {
        if (!sessionStorage.getItem(`viewed:${p.slug}`)) {
          sessionStorage.setItem(`viewed:${p.slug}`, '1');
          void api.view(p.slug).catch(() => {});
        }
      } catch {
        /* ignore */
      }

      const prefs: Prefs = { ...DEFAULT_PREFS, ...store.get<Partial<Prefs>>('songPrefs', {}) };
      let semitones = store.get<number>(`transpose:${p.slug}`, 0);
      const isAdmin = store.get<boolean>('isAdmin', false);
      const video = p.video_url ? embedUrl(p.video_url) : null;

      setHTML(
        outlet,
        html`
          <article class="song" style="--c:${p.category_color ?? 'var(--accent)'}">
            <header class="container song-head">
              <nav class="crumbs" aria-label="Breadcrumb">
                <a href="/songs">Songs</a>
                ${p.artist ? html`<span>/</span><a href="/songs?artist=${encodeURIComponent(p.artist)}">${p.artist}</a>` : ''}
              </nav>
              <h1 class="song-h1">${p.title}</h1>
              ${p.artist ? html`<a class="song-by" href="/songs?artist=${encodeURIComponent(p.artist)}">${p.artist}</a>` : ''}
              ${p.album_art_key ? html`<img class="song-album-art" src="/media/${p.album_art_key}" alt="Album art for ${p.title}" />` : ''}
              <dl class="facts">
                <div><dt>Key</dt><dd id="key-fact">${p.song_key || '—'}</dd></div>
                <div><dt>Capo</dt><dd>${p.capo ? `${p.capo}${['st', 'nd', 'rd'][p.capo - 1] ?? 'th'} fret` : 'None'}</dd></div>
                <div><dt>Tuning</dt><dd>${p.tuning}</dd></div>
                ${p.tempo ? html`<div><dt>Tempo</dt><dd>${p.tempo} bpm</dd></div>` : ''}
                <div><dt>Level</dt><dd><span class="diff diff--${p.difficulty}">${DIFFICULTY_LABEL[p.difficulty]}</span></dd></div>
              </dl>
              ${p.tags.length ? html`<p class="song-tags">${p.tags.map((t) => html`<a class="tag" href="/songs?tag=${t}">#${t}</a>`)}</p>` : ''}
            </header>

            <div class="song-toolbar" role="toolbar" aria-label="Song tools">
              <div class="container toolbar-inner">
                <div class="tool-group" aria-label="Transpose">
                  <span class="tool-label">Transpose</span>
                  <button class="icon-btn" data-act="down" title="Transpose down ( [ )" aria-label="Transpose down">${icon('minus', 16)}</button>
                  <button class="tool-value" data-act="reset" title="Reset transpose" aria-label="Reset transpose" id="semi">0</button>
                  <button class="icon-btn" data-act="up" title="Transpose up ( ] )" aria-label="Transpose up">${icon('plus', 16)}</button>
                </div>
                <div class="tool-group" aria-label="Text size">
                  <span class="tool-label">Size</span>
                  <button class="icon-btn" data-act="smaller" title="Smaller text ( - )" aria-label="Smaller text">A<sup>−</sup></button>
                  <button class="icon-btn" data-act="bigger" title="Bigger text ( = )" aria-label="Bigger text">A<sup>+</sup></button>
                </div>
                <div class="tool-group">
                  <button class="icon-btn ${prefs.diagrams ? 'is-on' : ''}" data-act="diagrams" title="Chord diagrams ( d )" aria-pressed="${prefs.diagrams}">${icon('grid', 16)}<span class="tool-text">Chords</span></button>
                  <button class="icon-btn hide-sm ${prefs.columns ? 'is-on' : ''}" data-act="columns" title="Two columns ( c )" aria-pressed="${prefs.columns}">${icon('columns', 16)}</button>
                </div>
                <div class="tool-group" aria-label="Auto-scroll">
                  <button class="icon-btn" data-act="scroll" title="Auto-scroll ( s )" aria-label="Toggle auto-scroll">${icon('scroll', 16)}<span class="tool-text">Scroll</span></button>
                  <input type="range" min="5" max="120" step="5" value="${prefs.scrollSpeed}" data-act="speed" aria-label="Scroll speed" class="speed" />
                </div>
                <div class="tool-group tool-group--end">
                  <button class="icon-btn" data-act="print" title="Print" aria-label="Print">${icon('print', 16)}</button>
                  <button class="icon-btn" data-act="share" title="Share / copy link" aria-label="Share">${icon('share', 16)}</button>
                  ${isAdmin ? html`<a class="icon-btn" href="/admin/posts/${p.id}" title="Edit" aria-label="Edit">${icon('edit', 16)}</a>` : ''}
                </div>
              </div>
            </div>

            <div class="container song-body">
              <section class="diagrams" id="diagrams" aria-label="Chord diagrams" ${prefs.diagrams ? '' : 'hidden'}></section>
              <div class="sheet ${prefs.columns ? 'sheet--columns' : ''}" id="sheet" style="--sheet-size:${prefs.fontSize}px"></div>
              ${p.notes ? html`<aside class="song-notes"><h2>Notes</h2><p>${p.notes}</p></aside>` : ''}
              ${video ? html`<section class="song-video"><h2>Video</h2><div class="video-frame"><iframe src="${video}" title="Video for ${p.title}" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></section>` : ''}
              <p class="song-footer muted">${p.published_at ? `Published ${formatDate(p.published_at)}` : ''}${p.updated_at !== p.published_at ? ` · Updated ${formatDate(p.updated_at)}` : ''}</p>
            </div>
          </article>`,
      );

      const sheetEl = $('#sheet', outlet)!;
      const diagramsEl = $('#diagrams', outlet)!;

      const paint = () => {
        sheet?.destroy();
        const key = p.song_key ? transposeKey(p.song_key, semitones) : '';
        sheet = mountSheet(sheetEl, p.content, p.content_format, { semitones, targetKey: key, player: true });
        $('#semi', outlet)!.textContent = semitones > 0 ? `+${semitones}` : String(semitones);
        $('#key-fact', outlet)!.innerHTML = p.song_key
          ? semitones
            ? `${key} <small class="muted">(orig. ${p.song_key})</small>`
            : p.song_key
          : '—';
        // Keep browser auto-translate from mangling chord names.
        $$('.chord', sheetEl).forEach((c) => c.setAttribute('translate', 'no'));
        if (prefs.diagrams) void paintDiagrams();
      };
      const paintDiagrams = async () => {
        if (!sheet) return;
        const cs = getComputedStyle(document.documentElement);
        await renderDiagrams(diagramsEl, sheet.chords, {
          ink: cs.getPropertyValue('--ink').trim(),
          muted: cs.getPropertyValue('--muted').trim(),
          accent: cs.getPropertyValue('--chord').trim(),
          accentInk: cs.getPropertyValue('--bg').trim(),
        }, p.tuning);
        diagramsEl.hidden = !prefs.diagrams || !sheet.chords.length;
      };
      const savePrefs = () => store.set('songPrefs', prefs);
      const transpose = (d: number) => {
        semitones = Math.max(-11, Math.min(11, semitones + d));
        if (Math.abs(semitones) === 12) semitones = 0;
        store.set(`transpose:${p.slug}`, semitones);
        paint();
      };
      const setFont = (d: number) => {
        prefs.fontSize = Math.max(12, Math.min(30, prefs.fontSize + d));
        sheetEl.style.setProperty('--sheet-size', `${prefs.fontSize}px`);
        savePrefs();
      };
      const toggleDiagrams = () => {
        prefs.diagrams = !prefs.diagrams;
        savePrefs();
        const b = $('[data-act="diagrams"]', outlet)!;
        b.classList.toggle('is-on', prefs.diagrams);
        b.setAttribute('aria-pressed', String(prefs.diagrams));
        if (prefs.diagrams) void paintDiagrams();
        else diagramsEl.hidden = true;
      };
      const toggleColumns = () => {
        prefs.columns = !prefs.columns;
        savePrefs();
        sheetEl.classList.toggle('sheet--columns', prefs.columns);
        $('[data-act="columns"]', outlet)!.classList.toggle('is-on', prefs.columns);
      };
      const toggleScroll = () => {
        if (scrollRaf) return stopScroll();
        $('[data-act="scroll"]', outlet)!.classList.add('is-on');
        let last = performance.now();
        let carry = 0;
        const step = (t: number) => {
          const dt = (t - last) / 1000;
          last = t;
          carry += prefs.scrollSpeed * dt;
          const px = Math.floor(carry);
          if (px >= 1) {
            carry -= px;
            window.scrollBy(0, px);
          }
          if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 2) return stopScroll();
          scrollRaf = requestAnimationFrame(step);
        };
        scrollRaf = requestAnimationFrame(step);
      };
      const share = async () => {
        const url = location.href.split('?')[0]!;
        if (navigator.share) {
          try {
            await navigator.share({ title: p.title, text: `${p.title}${p.artist ? ` – ${p.artist}` : ''}`, url });
            return;
          } catch {
            /* cancelled */
          }
        }
        await navigator.clipboard?.writeText(url);
        toast('Link copied to clipboard', 'ok');
      };

      outlet.querySelector('.song-toolbar')!.addEventListener('click', (e) => {
        const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
        if (act === 'up') transpose(1);
        else if (act === 'down') transpose(-1);
        else if (act === 'reset') transpose(-semitones);
        else if (act === 'smaller') setFont(-1);
        else if (act === 'bigger') setFont(1);
        else if (act === 'diagrams') toggleDiagrams();
        else if (act === 'columns') toggleColumns();
        else if (act === 'scroll') toggleScroll();
        else if (act === 'print') window.print();
        else if (act === 'share') void share();
      });
      $('[data-act="speed"]', outlet)!.addEventListener('input', (e) => {
        prefs.scrollSpeed = Number((e.target as HTMLInputElement).value);
        savePrefs();
      });

      const onKey = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement;
        if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
        const map: Record<string, () => void> = {
          ']': () => transpose(1),
          '[': () => transpose(-1),
          '=': () => setFont(1),
          '+': () => setFont(1),
          '-': () => setFont(-1),
          d: toggleDiagrams,
          c: toggleColumns,
          s: toggleScroll,
        };
        const fn = map[e.key];
        if (fn) {
          e.preventDefault();
          fn();
        }
      };
      // Pause auto-scroll when the user scrolls manually with wheel/touch.
      const userScroll = () => scrollRaf && stopScroll();
      const onTheme = () => {
        paint();
      };
      document.addEventListener('keydown', onKey);
      window.addEventListener('wheel', userScroll, { passive: true });
      window.addEventListener('touchmove', userScroll, { passive: true });
      window.addEventListener('themechange', onTheme);
      cleanups.push(
        () => document.removeEventListener('keydown', onKey),
        () => window.removeEventListener('wheel', userScroll),
        () => window.removeEventListener('touchmove', userScroll),
        () => window.removeEventListener('themechange', onTheme),
      );

      paint();
    },
  };
}
