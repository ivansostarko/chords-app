import type { Post, SongComment, SongInstrument, SongRatingSummary } from '../../shared/types';
import { api, ApiError, type AccountData } from '../api';
import { renderDiagrams } from '../render/diagrams';
import { mountSheet, type MountedSheet } from '../render/mount';
import { transposeKey } from '../render/transpose';
import { Metronome, type MetronomeBeat } from '../practice/metronome';
import { parseRhythmPattern, RHYTHM_PATTERNS } from '../practice/rhythm';
import { navigate, type View } from '../router';
import { site } from '../state';
import { DIFFICULTY_LABEL, setTitle } from '../ui/components';
import { $, $$, formatDate, html, setHTML, store } from '../ui/dom';
import { icon } from '../ui/icons';
import { loadTurnstile } from '../ui/turnstile';
import { toast } from '../ui/toast';

interface Prefs {
  fontSize: number;
  diagrams: boolean;
  columns: boolean;
  scrollSpeed: number;
}
const DEFAULT_PREFS: Prefs = { fontSize: 17, diagrams: true, columns: false, scrollSpeed: 30 };
const RHYTHM_STROKE_DISPLAY: Record<string, { symbol: string; label: string }> = {
  D: { symbol: '↓', label: 'Down' },
  U: { symbol: '↑', label: 'Up' },
  x: { symbol: '×', label: 'Muted strum' },
  '-': { symbol: '—', label: 'Rest' },
};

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
  let closeChordTooltip = () => {};
  let feedbackActive = true;
  let commentTurnstileWidgetId = '';
  let commentSubmitPending = false;
  let metronome: Metronome | null = null;
  let wakeLock: WakeLockSentinel | null = null;
  let finishPractice: (() => void) | null = null;
  const cleanups: (() => void)[] = [];

  const stopScroll = () => {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
    document.querySelector('[data-act="scroll"]')?.classList.remove('is-on');
  };

  return {
    destroy() {
      feedbackActive = false;
      if (commentTurnstileWidgetId) window.turnstile?.remove(commentTurnstileWidgetId);
      commentTurnstileWidgetId = '';
      sheet?.destroy();
      stopScroll();
      finishPractice?.();
      metronome?.stop();
      metronome = null;
      if (wakeLock) {
        void wakeLock.release().catch((error: unknown) => console.error('Could not release screen wake lock', error));
      }
      wakeLock = null;
      document.body.classList.remove('song-performance-mode');
      closeChordTooltip();
      cleanups.forEach((c) => c());
    },

    async render(outlet, ctx) {
      feedbackActive = true;
      const slug = ctx.params.slug!;
      const requestedSetlistId = Number(ctx.query.get('setlist') ?? 0);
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
        image: p.album_cover_key || p.album_art_key ? new URL(`/media/${p.album_cover_key || p.album_art_key}`, site.url).href : undefined,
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
      let selectedAlphaInstrument: SongInstrument = p.instrument;
      const isAdmin = store.get<boolean>('isAdmin', false);
      let accountData: AccountData | null = null;
      let accountChecked = false;
      let isFavorite = false;
      const video = p.video_url ? embedUrl(p.video_url) : null;
      const rhythmStrokes = p.rhythm ? parseRhythmPattern(p.rhythm) : [];
      const songRhythmIsPreset = RHYTHM_PATTERNS.some((pattern) => pattern.strokes.join(' ') === p.rhythm);

      setHTML(
        outlet,
        html`
          <article class="song" style="--c:${p.category_color ?? 'var(--accent)'}">
            <header class="container song-head">
              <nav class="crumbs" aria-label="Breadcrumb">
                <a href="/songs">Songs</a>
                ${p.artist ? html`<span>/</span><a href="/songs?artist=${encodeURIComponent(p.artist)}">${p.artist}</a>` : ''}
                ${p.album_slug ? html`<span>/</span><a href="/album/${p.album_slug}">${p.album_title}</a>` : ''}
              </nav>
              <h1 class="song-h1">${p.title}</h1>
              ${p.artist ? html`<a class="song-by" href="/songs?artist=${encodeURIComponent(p.artist)}">${p.artist}</a>` : ''}
              ${p.album_slug ? html`<p class="song-album-link">From <a href="/album/${p.album_slug}">${p.album_title}</a></p>` : ''}
              ${p.album_cover_key || p.album_art_key
                ? html`<img class="song-album-art" src="/media/${p.album_cover_key || p.album_art_key}" alt="${p.album_title ? `Cover of ${p.album_title}` : `Album art for ${p.title}`}" />`
                : ''}
              <dl class="facts">
                <div><dt>Key</dt><dd id="key-fact">${p.song_key || '—'}</dd></div>
                <div><dt>Capo</dt><dd>${p.capo ? `${p.capo}${['st', 'nd', 'rd'][p.capo - 1] ?? 'th'} fret` : 'None'}</dd></div>
                <div><dt>Instrument</dt><dd>${p.instrument === 'ukulele' ? 'Ukulele' : 'Guitar'}</dd></div>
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
                  <button class="icon-btn" data-act="favorite" aria-pressed="false" title="Save song to bookmarks" aria-label="Bookmark song">${icon('star', 16)}<span class="tool-text">Save</span></button>
                  <button class="icon-btn" data-act="practice" aria-expanded="false" aria-controls="practice-panel" title="Open practice tools">${icon('music', 16)}<span class="tool-text">Practice</span></button>
                  <button class="icon-btn" data-act="performance" aria-pressed="false" title="Enter performance mode">${icon('play', 16)}<span class="tool-text">Perform</span></button>
                  <button class="icon-btn" data-act="pdf" title="Export PDF (choose Save as PDF in the print dialog)" aria-label="Export song as PDF">${icon('print', 16)}<span class="tool-text">PDF</span></button>
                  <button class="icon-btn" data-act="print" title="Print song" aria-label="Print song">${icon('print', 16)}</button>
                  <button class="icon-btn" data-act="share" title="Share / copy link" aria-label="Share">${icon('share', 16)}</button>
                  ${isAdmin ? html`<a class="icon-btn" href="/admin/posts/${p.id}" title="Edit" aria-label="Edit">${icon('edit', 16)}</a>` : ''}
                </div>
                <nav class="setlist-nav" data-setlist-nav aria-label="Setlist performance" hidden>
                  <a class="btn btn-ghost btn-sm" data-setlist-prev>← Previous</a>
                  <span class="muted small" data-setlist-position></span>
                  <a class="btn btn-primary btn-sm" data-setlist-next>Next →</a>
                </nav>
              </div>
            </div>

            <section class="practice-panel container" id="practice-panel" aria-label="Practice tools" hidden>
              <div class="practice-controls">
                <label class="field"><span>Tempo (BPM)</span><input data-practice-bpm type="number" min="20" max="400" value="${p.tempo ?? 90}" /></label>
                <label class="field"><span>Meter</span><select data-meter><option value="4" selected>4/4</option><option value="3">3/4</option></select></label>
                <label class="field"><span>Count-in</span><select data-count-in><option value="1">1 bar</option><option value="2">2 bars</option><option value="0">Off</option></select></label>
                <label class="field"><span>Strumming pattern</span><select data-rhythm>
                  ${p.rhythm && !songRhythmIsPreset ? html`<option value="${p.rhythm}" selected>Song pattern: ${p.rhythm}</option>` : ''}
                  ${RHYTHM_PATTERNS.map((pattern, index) => html`<option value="${pattern.strokes.join(' ')}" ${pattern.strokes.join(' ') === p.rhythm || (index === 0 && !p.rhythm) ? 'selected' : ''}>${pattern.name}: ${pattern.strokes.join(' ')}</option>`)}
                </select></label>
                <button class="btn btn-primary" type="button" data-act="metronome-start">${icon('play', 16)} Start</button>
                <button class="btn btn-ghost" type="button" data-act="metronome-stop" disabled>${icon('stop', 16)} Stop</button>
              </div>
              <div class="practice-readout" aria-live="polite">
                <strong data-practice-beat>Ready</strong>
                <span class="practice-stroke" data-practice-stroke aria-label="Current strum">—</span>
                <span class="muted" data-practice-status>Use D down, U up, x muted, and – rest.</span>
              </div>
              <form class="setlist-add" data-setlist-form>
                <label class="field"><span>Add this song to a setlist</span><select data-setlist-select required><option value="">Loading setlists…</option></select></label>
                <button class="btn btn-ghost" type="submit">Add song</button>
                <a class="muted small" href="/account">Manage setlists</a>
              </form>
              <form class="setlist-add" data-collection-form>
                <label class="field"><span>Add this song to a collection</span><select data-collection-select required><option value="">Loading collections…</option></select></label>
                <button class="btn btn-ghost" type="submit">Add song</button>
                <a class="muted small" href="/account">Manage collections</a>
              </form>
            </section>

            <div class="container song-body">
              <div class="alphatex-instrument-switch" data-alphatex-switch hidden>
                <label>Tablature instrument
                  <select data-alphatex-instrument aria-label="Choose tablature instrument">
                    <option value="guitar">Guitar</option>
                    <option value="ukulele">Ukulele</option>
                  </select>
                </label>
              </div>
              <div class="sheet ${prefs.columns ? 'sheet--columns' : ''}" id="sheet" style="--sheet-size:${prefs.fontSize}px"></div>
              <section class="song-chord-reference" id="chord-reference" aria-labelledby="chord-reference-title" hidden>
                <h2 id="chord-reference-title">Chords used</h2>
                <div class="song-chord-names" id="chord-names" role="list"></div>
                <section class="diagrams" id="diagrams" aria-label="Chord diagrams" ${prefs.diagrams ? '' : 'hidden'}></section>
              </section>
              ${rhythmStrokes.length ? html`<aside class="song-rhythm" aria-labelledby="song-rhythm-title">
                <h2 id="song-rhythm-title">Strumming pattern</h2>
                <p class="muted">Follow the strokes from left to right with the practice metronome; the pattern loops.</p>
                <ol class="song-rhythm-strokes" aria-label="Strumming strokes in order">
                  ${rhythmStrokes.map((stroke, index) => {
                    const display = RHYTHM_STROKE_DISPLAY[stroke]!;
                    return html`<li aria-label="Stroke ${index + 1}: ${display.label}">
                      <strong aria-hidden="true">${display.symbol}</strong><span>${stroke}</span>
                    </li>`;
                  })}
                </ol>
                <p class="muted small"><strong>D</strong> down · <strong>U</strong> up · <strong>x</strong> muted strum · <strong>-</strong> rest</p>
              </aside>` : ''}
              ${p.notes ? html`<aside class="song-notes"><h2>Notes</h2><p>${p.notes}</p></aside>` : ''}
              ${video ? html`<section class="song-video"><h2>Video</h2><div class="video-frame"><iframe src="${video}" title="Video for ${p.title}" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></section>` : ''}
              <section class="song-feedback" id="song-feedback" aria-label="Song ratings and comments">
                <h2>Rate this song</h2>
                <p class="feedback-summary" data-rating-summary aria-live="polite">Loading ratings…</p>
                <div class="rating-stars" role="group" aria-label="Rate this song from 1 to 5 stars">
                  ${[1, 2, 3, 4, 5].map((rating) => html`<button class="rating-star" type="button" data-rating="${rating}" aria-label="Rate ${rating} out of 5 stars" aria-pressed="false">★</button>`)}
                </div>
                <p class="feedback-status" data-rating-status role="status" aria-live="polite"></p>
                <h2>Comments <span class="feedback-count" data-comment-count>(0)</span></h2>
                <form class="comment-form" data-comment-form>
                  <div class="comment-form-fields">
                    <div class="field">
                      <label for="comment-nickname">Nickname</label>
                      <input id="comment-nickname" name="nickname" maxlength="40" autocomplete="nickname" required />
                    </div>
                    <div class="field">
                      <label for="comment-content">Comment</label>
                      <textarea id="comment-content" name="content" rows="4" maxlength="2000" required></textarea>
                    </div>
                    <button class="btn btn-primary" type="submit">Post comment</button>
                  </div>
                </form>
                ${site.turnstile_site_key ? html`<div class="turnstile-widget turnstile-widget--deferred comment-turnstile" data-comment-turnstile></div>` : ''}
                <p class="feedback-status" data-comment-status role="status" aria-live="polite"></p>
                <ol class="song-comments" data-comments aria-label="Song comments"></ol>
              </section>
              <p class="song-footer muted">${p.published_at ? `Published ${formatDate(p.published_at)}` : ''}${p.updated_at !== p.published_at ? ` · Updated ${formatDate(p.updated_at)}` : ''}</p>
            </div>
          </article>`,
      );

      const feedbackSection = $('#song-feedback', outlet)!;
      const ratingSummary = $('[data-rating-summary]', feedbackSection)!;
      const ratingStatus = $('[data-rating-status]', feedbackSection)!;
      const commentStatus = $('[data-comment-status]', feedbackSection)!;
      const commentCount = $('[data-comment-count]', feedbackSection)!;
      const commentsList = $('[data-comments]', feedbackSection)!;
      let songComments: SongComment[] = [];
      let commentTotal = 0;
      let feedbackRevision = 0;
      const getStoredRating = () => {
        const rating = store.get<number>(`rating:${p.slug}`, 0);
        return Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : 0;
      };
      const setRatingSelection = (rating: number) => {
        $$('.rating-star', feedbackSection).forEach((button) => {
          const selected = Number(button.dataset.rating) <= rating;
          button.classList.toggle('is-selected', selected);
          button.setAttribute('aria-pressed', String(Number(button.dataset.rating) === rating));
        });
      };
      const updateRatingSummary = (summary: SongRatingSummary) => {
        ratingSummary.textContent = summary.count
          ? `${summary.average.toFixed(1)} out of 5 · ${summary.count} ${summary.count === 1 ? 'rating' : 'ratings'}`
          : 'No ratings yet';
      };
      const renderComments = () => {
        commentCount.textContent = `(${commentTotal})`;
        setHTML(
          commentsList,
          songComments.length
            ? html`${songComments.map((comment) => html`
                <li class="song-comment">
                  <div class="song-comment-head"><strong>${comment.nickname}</strong><time datetime="${comment.created_at}">${formatDate(comment.created_at)}</time></div>
                  <p>${comment.content}</p>
                </li>`)}`
            : html`<li class="song-comments-empty muted">No comments yet. Be the first to comment.</li>`,
        );
      };
      const getVoterId = () => {
        const key = 'songRatingVoterId';
        let id = store.get<string>(key, '');
        if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id)) {
          id = crypto.randomUUID();
          store.set(key, id);
        }
        return id;
      };
      setRatingSelection(getStoredRating());
      const onRatingClick = async (event: Event) => {
        const button = (event.target as Element).closest<HTMLButtonElement>('[data-rating]');
        if (!button || button.disabled) return;
        const rating = Number(button.dataset.rating);
        if (rating === getStoredRating()) return;
        const buttons = $$('.rating-star', feedbackSection) as HTMLButtonElement[];
        buttons.forEach((star) => (star.disabled = true));
        ratingStatus.textContent = '';
        try {
          const result = await api.rateSong(p.slug, rating, getVoterId());
          if (!feedbackActive) return;
          feedbackRevision++;
          store.set(`rating:${p.slug}`, rating);
          setRatingSelection(rating);
          updateRatingSummary(result.rating);
          ratingStatus.textContent = 'Thanks for rating this song.';
        } catch (error) {
          if (feedbackActive) ratingStatus.textContent = error instanceof Error ? error.message : 'Could not submit rating.';
        } finally {
          buttons.forEach((star) => (star.disabled = false));
        }
      };
      const commentForm = $('[data-comment-form]', feedbackSection) as HTMLFormElement;
      let commentTurnstileToken = '';
      async function submitComment(): Promise<void> {
        const submit = $('button[type="submit"]', commentForm) as HTMLButtonElement;
        if (site.turnstile_site_key && (!commentTurnstileWidgetId || !window.turnstile)) {
          commentStatus.textContent = 'Unable to load the security check. Refresh and try again.';
          return;
        }
        if (site.turnstile_site_key && !commentTurnstileToken) {
          commentSubmitPending = true;
          submit.disabled = true;
          commentStatus.textContent = 'Verifying your submission…';
          try {
            window.turnstile!.execute(commentTurnstileWidgetId);
          } catch {
            commentSubmitPending = false;
            submit.disabled = false;
            commentStatus.textContent = 'Security verification could not start. Please try again.';
          }
          return;
        }
        const values = new FormData(commentForm);
        submit.disabled = true;
        commentStatus.textContent = '';
        try {
          const result = await api.commentSong(
            p.slug,
            String(values.get('nickname') ?? ''),
            String(values.get('content') ?? ''),
            commentTurnstileToken,
          );
          if (!feedbackActive) return;
          feedbackRevision++;
          songComments = result.feedback.comments;
          commentTotal = result.feedback.comment_count;
          renderComments();
          commentForm.reset();
          commentStatus.textContent = 'Your comment has been posted.';
        } catch (error) {
          if (feedbackActive) commentStatus.textContent = error instanceof Error ? error.message : 'Could not post comment.';
        } finally {
          commentSubmitPending = false;
          if (site.turnstile_site_key) {
            commentTurnstileToken = '';
            if (commentTurnstileWidgetId) window.turnstile?.reset(commentTurnstileWidgetId);
          }
          submit.disabled = false;
        }
      }
      if (site.turnstile_site_key) {
        const container = $('[data-comment-turnstile]', feedbackSection)!;
        void loadTurnstile()
          .then((turnstile) => {
            if (!feedbackActive || !container.isConnected) return;
            commentTurnstileWidgetId = turnstile.render(container, {
              sitekey: site.turnstile_site_key,
              action: 'song_comment',
              theme: 'auto',
              execution: 'execute',
              appearance: 'interaction-only',
              callback: (token) => {
                commentTurnstileToken = token;
                if (commentSubmitPending) commentStatus.textContent = '';
                if (commentSubmitPending && feedbackActive) {
                  commentSubmitPending = false;
                  void submitComment();
                }
              },
              'error-callback': () => {
                commentTurnstileToken = '';
                commentSubmitPending = false;
                ($('button[type="submit"]', commentForm) as HTMLButtonElement).disabled = false;
                commentStatus.textContent = 'Security verification could not complete. Please try again.';
              },
              'expired-callback': () => {
                commentTurnstileToken = '';
                commentSubmitPending = false;
                ($('button[type="submit"]', commentForm) as HTMLButtonElement).disabled = false;
                commentStatus.textContent = 'Security verification expired. Please complete it again.';
              },
            });
          })
          .catch(() => {
            if (feedbackActive) commentStatus.textContent = 'Unable to load the security check. Refresh and try again.';
          });
      }
      const onCommentSubmit = (event: SubmitEvent) => {
        event.preventDefault();
        void submitComment();
      };
      feedbackSection.addEventListener('click', onRatingClick);
      commentForm.addEventListener('submit', onCommentSubmit);
      cleanups.push(
        () => feedbackSection.removeEventListener('click', onRatingClick),
        () => commentForm.removeEventListener('submit', onCommentSubmit),
      );
      renderComments();
      const requestRevision = feedbackRevision;
      void api.feedback(p.slug).then((feedback) => {
        if (!feedbackActive || feedbackRevision !== requestRevision) return;
        updateRatingSummary(feedback.rating);
        songComments = feedback.comments;
        commentTotal = feedback.comment_count;
        renderComments();
      }).catch((error: unknown) => {
        if (feedbackActive) ratingSummary.textContent = error instanceof Error ? error.message : 'Could not load feedback.';
      });

      const sheetEl = $('#sheet', outlet)!;
      const chordReferenceEl = $('#chord-reference', outlet)!;
      const chordNamesEl = $('#chord-names', outlet)!;
      const diagramsEl = $('#diagrams', outlet)!;
      const alphaInstrumentSelect = $('[data-alphatex-instrument]', outlet) as HTMLSelectElement;
      const alphaInstrumentSwitch = $('[data-alphatex-switch]', outlet) as HTMLElement;
      const onAlphaInstrumentChange = () => {
        selectedAlphaInstrument = alphaInstrumentSelect.value as SongInstrument;
        $$('.alphatex-block', sheetEl).forEach((block) => {
          (block as HTMLElement).hidden = block.getAttribute('data-alphatex-instrument') !== selectedAlphaInstrument;
        });
      };
      alphaInstrumentSelect.addEventListener('change', onAlphaInstrumentChange);
      cleanups.push(() => alphaInstrumentSelect.removeEventListener('change', onAlphaInstrumentChange));
      let hoveredChord: HTMLElement | null = null;
      let chordTooltip: HTMLDivElement | null = null;
      let tooltipVersion = 0;
      const hideChordTooltip = () => {
        tooltipVersion++;
        hoveredChord?.removeAttribute('aria-describedby');
        hoveredChord = null;
        chordTooltip?.remove();
        chordTooltip = null;
      };
      closeChordTooltip = hideChordTooltip;
      const diagramColors = () => {
        const cs = getComputedStyle(document.documentElement);
        return {
          ink: cs.getPropertyValue('--ink').trim(),
          muted: cs.getPropertyValue('--muted').trim(),
          accent: cs.getPropertyValue('--chord').trim(),
          accentInk: cs.getPropertyValue('--bg').trim(),
        };
      };
      const positionTooltip = (chord: HTMLElement, tooltip: HTMLElement) => {
        const rect = chord.getBoundingClientRect();
        const margin = 8;
        const width = tooltip.offsetWidth || 150;
        const height = tooltip.offsetHeight || 170;
        const centered = rect.left + rect.width / 2 - width / 2;
        const left = Math.max(margin, Math.min(centered, window.innerWidth - width - margin));
        let top = rect.bottom + margin;
        if (top + height > window.innerHeight - margin) top = rect.top - height - margin;
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${Math.max(margin, top)}px`;
      };
      const showChordTooltip = (chord: HTMLElement) => {
        const name = chord.textContent?.trim();
        if (!name || (hoveredChord === chord && chordTooltip)) return;
        hideChordTooltip();
        hoveredChord = chord;
        const version = ++tooltipVersion;
        const tooltip = document.createElement('div');
        tooltip.id = 'chord-diagram-tooltip';
        tooltip.className = 'chord-diagram-tooltip';
        tooltip.setAttribute('role', 'tooltip');
        tooltip.setAttribute('aria-label', `${name} chord diagram`);
        tooltip.setAttribute('aria-busy', 'true');
        tooltip.textContent = `Loading ${name} diagram…`;
        document.body.append(tooltip);
        chordTooltip = tooltip;
        chord.setAttribute('aria-describedby', tooltip.id);
        positionTooltip(chord, tooltip);
        tooltip.addEventListener('pointerleave', (event) => {
          if (event.relatedTarget instanceof Node && hoveredChord?.contains(event.relatedTarget)) return;
          hideChordTooltip();
        });
        void renderDiagrams(tooltip, [name], diagramColors(), p.tuning, p.instrument)
          .then(() => {
            if (version !== tooltipVersion || chordTooltip !== tooltip) return;
            tooltip.removeAttribute('aria-busy');
            positionTooltip(chord, tooltip);
          })
          .catch((error: unknown) => {
            if (version !== tooltipVersion || chordTooltip !== tooltip) return;
            tooltip.textContent = 'Chord diagram unavailable';
            tooltip.removeAttribute('aria-busy');
            console.error('Could not render chord hover diagram', error);
          });
      };
      const onChordPointerOver = (event: PointerEvent) => {
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>('.chord-sheet .chord') : null;
        if (target && sheetEl.contains(target)) showChordTooltip(target);
      };
      const onChordPointerOut = (event: PointerEvent) => {
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>('.chord-sheet .chord') : null;
        if (!target || target !== hoveredChord) return;
        if (
          event.relatedTarget instanceof Node &&
          (target.contains(event.relatedTarget) || chordTooltip?.contains(event.relatedTarget))
        ) {
          return;
        }
        hideChordTooltip();
      };
      sheetEl.addEventListener('pointerover', onChordPointerOver);
      sheetEl.addEventListener('pointerout', onChordPointerOut);
      const onTooltipViewportChange = () => hideChordTooltip();
      window.addEventListener('scroll', onTooltipViewportChange, { passive: true });
      window.addEventListener('resize', onTooltipViewportChange);
      cleanups.push(
        () => sheetEl.removeEventListener('pointerover', onChordPointerOver),
        () => sheetEl.removeEventListener('pointerout', onChordPointerOut),
        () => window.removeEventListener('scroll', onTooltipViewportChange),
        () => window.removeEventListener('resize', onTooltipViewportChange),
      );

      const paint = () => {
        hideChordTooltip();
        sheet?.destroy();
        const key = p.song_key ? transposeKey(p.song_key, semitones) : '';
        sheet = mountSheet(sheetEl, p.content, p.content_format, {
          semitones,
          targetKey: key,
          player: true,
          instrument: p.instrument,
        });
        const alphaBlocks = $$('.alphatex-block', sheetEl) as HTMLElement[];
        const availableInstruments = new Set(alphaBlocks.map((block) => block.dataset.alphatexInstrument as SongInstrument));
        if (!availableInstruments.has(selectedAlphaInstrument)) {
          selectedAlphaInstrument = availableInstruments.has(p.instrument) ? p.instrument : alphaBlocks[0]?.dataset.alphatexInstrument as SongInstrument ?? p.instrument;
        }
        alphaInstrumentSwitch.hidden = availableInstruments.size < 2;
        alphaInstrumentSelect.value = selectedAlphaInstrument;
        alphaBlocks.forEach((block) => {
          block.hidden = availableInstruments.size > 1 && block.dataset.alphatexInstrument !== selectedAlphaInstrument;
        });
        chordReferenceEl.hidden = sheet.chords.length === 0;
        chordNamesEl.replaceChildren(...sheet.chords.map((name) => {
          const item = document.createElement('span');
          item.className = 'song-chord-name';
          item.setAttribute('role', 'listitem');
          item.textContent = name;
          return item;
        }));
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
      const printSong = async (button: HTMLButtonElement) => {
        button.disabled = true;
        try {
          await sheet?.prepareForPrint();
          window.print();
        } catch (error) {
          toast(error instanceof Error ? error.message : 'Could not prepare the song for printing.', 'error');
        } finally {
          button.disabled = false;
        }
      };
      const onBeforePrint = () => {
        void sheet?.prepareForPrint();
      };
      const onPrintShortcut = (event: KeyboardEvent) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
          event.preventDefault();
          void printSong($('[data-act="print"]', outlet) as HTMLButtonElement);
        }
      };
      window.addEventListener('beforeprint', onBeforePrint);
      document.addEventListener('keydown', onPrintShortcut);
      cleanups.push(
        () => window.removeEventListener('beforeprint', onBeforePrint),
        () => document.removeEventListener('keydown', onPrintShortcut),
      );
      const paintDiagrams = async () => {
        if (!sheet) return;
        await renderDiagrams(diagramsEl, sheet.chords, diagramColors(), p.tuning, p.instrument);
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

      const renderSetlistOptions = () => {
        const select = $('[data-setlist-select]', outlet) as HTMLSelectElement;
        const current = select.value;
        select.replaceChildren(new Option(accountData?.setlists.length ? 'Choose a setlist' : 'Create a setlist in your account', ''));
        for (const setlist of accountData?.setlists ?? []) select.add(new Option(setlist.name, String(setlist.id)));
        if ([...select.options].some((option) => option.value === current)) select.value = current;
        select.disabled = !accountData?.setlists.length;
      };
      const renderCollectionOptions = () => {
        const select = $('[data-collection-select]', outlet) as HTMLSelectElement;
        const current = select.value;
        select.replaceChildren(new Option(accountData?.collections.length ? 'Choose a collection' : 'Create a collection in your account', ''));
        for (const collection of accountData?.collections ?? []) select.add(new Option(collection.name, String(collection.id)));
        if ([...select.options].some((option) => option.value === current)) select.value = current;
        select.disabled = !accountData?.collections.length;
      };
      const loadAccountData = async (): Promise<AccountData | null> => {
        try {
          await api.account.me();
          accountData = await api.account.data();
          accountChecked = true;
          isFavorite = accountData.favorites.some((favorite) => favorite.id === p.id);
          const button = $('[data-act="favorite"]', outlet)!;
          button.classList.toggle('is-on', isFavorite);
          button.setAttribute('aria-pressed', String(isFavorite));
          button.setAttribute('aria-label', isFavorite ? 'Remove bookmark' : 'Bookmark song');
          button.title = isFavorite ? 'Remove from bookmarks' : 'Save song to bookmarks';
          if (requestedSetlistId) {
            const setlist = accountData.setlists.find((item) => item.id === requestedSetlistId);
            const index = setlist?.songs.findIndex((song) => song.id === p.id) ?? -1;
            if (setlist && index >= 0) {
              const entry = setlist.songs[index]!;
              if (semitones !== entry.transpose) {
                semitones = entry.transpose;
                paint();
              }
              const nav = $('[data-setlist-nav]', outlet)!;
              nav.hidden = false;
              $('[data-setlist-position]', nav)!.textContent = `${index + 1} of ${setlist.songs.length}`;
              const previous = $('[data-setlist-prev]', nav) as HTMLAnchorElement;
              const next = $('[data-setlist-next]', nav) as HTMLAnchorElement;
              if (index > 0) previous.href = `/song/${setlist.songs[index - 1]!.slug}?setlist=${setlist.id}`;
              else previous.hidden = true;
              if (index < setlist.songs.length - 1) next.href = `/song/${setlist.songs[index + 1]!.slug}?setlist=${setlist.id}`;
              else {
                next.hidden = true;
                const position = $('[data-setlist-position]', nav)!;
                position.textContent += ' · Setlist complete';
              }
            }
          }
          renderSetlistOptions();
          renderCollectionOptions();
          const rhythm = $('[data-rhythm]', outlet) as HTMLSelectElement;
          for (const pattern of accountData.patterns) {
            if (![...rhythm.options].some((option) => option.value === pattern.pattern)) {
              rhythm.add(new Option(`Saved · ${pattern.name}: ${pattern.pattern}`, pattern.pattern));
            }
          }
          return accountData;
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            accountChecked = true;
            accountData = null;
            renderSetlistOptions();
            renderCollectionOptions();
            return null;
          }
          accountChecked = false;
          throw error;
        }
      };
      const ensureAccountData = async (): Promise<AccountData | null> => {
        if (accountChecked) return accountData;
        return loadAccountData();
      };
      void loadAccountData().catch((error: unknown) => {
        $('[data-practice-status]', outlet)!.textContent =
          error instanceof Error ? `Account tools unavailable: ${error.message}` : 'Account tools unavailable.';
      });

      const startPractice = async () => {
        const bpmInput = $('[data-practice-bpm]', outlet) as HTMLInputElement;
        const bpm = Number(bpmInput.value);
        if (!Number.isInteger(bpm) || bpm < 20 || bpm > 400) {
          bpmInput.setCustomValidity('Enter a tempo from 20 to 400 BPM.');
          bpmInput.reportValidity();
          return;
        }
        bpmInput.setCustomValidity('');
        let strokes: string[];
        try {
          strokes = parseRhythmPattern(($('[data-rhythm]', outlet) as HTMLSelectElement).value);
        } catch (error) {
          $('[data-practice-status]', outlet)!.textContent = error instanceof Error ? error.message : 'Invalid rhythm pattern.';
          return;
        }
        const countInBars = Number(($('[data-count-in]', outlet) as HTMLSelectElement).value);
        const beatsPerBar = Number(($('[data-meter]', outlet) as HTMLSelectElement).value);
        const startButton = $('[data-act="metronome-start"]', outlet) as HTMLButtonElement;
        const stopButton = $('[data-act="metronome-stop"]', outlet) as HTMLButtonElement;
        startButton.disabled = true;
        try {
          metronome = new Metronome((beat: MetronomeBeat) => {
            $('[data-practice-beat]', outlet)!.textContent = beat.countIn ? `Count-in · beat ${beat.beat}` : `Bar ${beat.bar} · beat ${beat.beat}`;
            const symbols: Record<string, string> = { D: '↓', U: '↑', x: '×', '-': '–' };
            const stroke = $('[data-practice-stroke]', outlet)!;
            stroke.textContent = beat.countIn ? '•' : symbols[beat.stroke] ?? '–';
            stroke.setAttribute('aria-label', beat.countIn ? 'Count-in beat' : `Strum ${beat.stroke}`);
            if (!beat.countIn && beat.beat === 1) {
              const cues = $$('.sync-cue[data-sync-beat]', sheetEl);
              const activeBar = Math.max(0, ...cues.map((cue) => Number(cue.dataset.syncBeat)).filter((bar) => bar <= beat.bar));
              cues.forEach((cue) => cue.classList.toggle('is-sync-current', activeBar > 0 && Number(cue.dataset.syncBeat) === activeBar));
            }
          });
          await metronome.start(bpm, countInBars, strokes, beatsPerBar);
          $('[data-practice-status]', outlet)!.textContent = `Metronome running at ${bpm} BPM.`;
          stopButton.disabled = false;
        } catch (error) {
          metronome?.stop();
          metronome = null;
          $('[data-practice-status]', outlet)!.textContent = error instanceof Error ? error.message : 'Could not start metronome.';
          startButton.disabled = false;
          return;
        }
        const activeMetronome = metronome;
        let stopped = false;
        const stopPractice = () => {
          if (!activeMetronome || stopped) return;
          stopped = true;
          const seconds = activeMetronome.elapsedSeconds;
          activeMetronome.stop();
          if (metronome === activeMetronome) metronome = null;
          if (finishPractice === stopPractice) finishPractice = null;
          startButton.disabled = false;
          stopButton.disabled = true;
          stopButton.onclick = null;
          $('[data-practice-beat]', outlet)!.textContent = 'Ready';
          $('[data-practice-stroke]', outlet)!.textContent = '–';
          $('[data-practice-status]', outlet)!.textContent = 'Practice stopped.';
          if (seconds > 0) {
            void api.account.me()
              .then(() => api.account.mutate({ action: 'practice', postId: p.id, durationSeconds: seconds, bpm }))
              .then(() => {
                if (accountData) accountData.practice.sessions++;
              })
              .catch((error: unknown) => {
                if (!(error instanceof ApiError && error.status === 401)) {
                  toast(error instanceof Error ? `Practice was not saved: ${error.message}` : 'Practice was not saved.', 'error');
                }
              });
          }
        };
        finishPractice = stopPractice;
      };
      const togglePerformance = async () => {
        const active = !document.body.classList.contains('song-performance-mode');
        document.body.classList.toggle('song-performance-mode', active);
        const button = $('[data-act="performance"]', outlet)!;
        button.setAttribute('aria-pressed', String(active));
        button.title = active ? 'Exit performance mode (Esc)' : 'Enter performance mode';
        if (active && 'wakeLock' in navigator) {
          try {
            wakeLock = await navigator.wakeLock.request('screen');
          } catch {
            $('[data-practice-status]', outlet)!.textContent = 'Performance mode on. Screen wake lock was unavailable.';
          }
        } else if (wakeLock) {
          try {
            await wakeLock.release();
          } catch (error) {
            toast(error instanceof Error ? `Could not release screen wake lock: ${error.message}` : 'Could not release screen wake lock.', 'error');
          } finally {
            wakeLock = null;
          }
        }
      };

      const onSongAction = (e: Event) => {
        const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
        if (act === 'up') transpose(1);
        else if (act === 'down') transpose(-1);
        else if (act === 'reset') transpose(-semitones);
        else if (act === 'smaller') setFont(-1);
        else if (act === 'bigger') setFont(1);
        else if (act === 'diagrams') toggleDiagrams();
        else if (act === 'columns') toggleColumns();
        else if (act === 'scroll') toggleScroll();
        else if (act === 'favorite') {
          void ensureAccountData().then(async (data) => {
            if (!data) {
              toast('Sign in to save songs and build collections.', 'info');
              navigate('/account');
              return;
            }
            await api.account.mutate({ action: 'favorite', postId: p.id, active: !isFavorite });
            isFavorite = !isFavorite;
            data.favorites = isFavorite
              ? [{ id: p.id, slug: p.slug, title: p.title, artist: p.artist }, ...data.favorites]
              : data.favorites.filter((favorite) => favorite.id !== p.id);
            const button = $('[data-act="favorite"]', outlet)!;
            button.classList.toggle('is-on', isFavorite);
            button.setAttribute('aria-pressed', String(isFavorite));
            button.setAttribute('aria-label', isFavorite ? 'Remove bookmark' : 'Bookmark song');
            button.title = isFavorite ? 'Remove from bookmarks' : 'Save song to bookmarks';
            toast(isFavorite ? 'Song bookmarked.' : 'Bookmark removed.', 'ok');
          }).catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not update bookmark.', 'error'));
        } else if (act === 'practice') {
          const panel = $('[data-setlist-form]', outlet)!.closest<HTMLElement>('.practice-panel')!;
          panel.hidden = !panel.hidden;
          $('[data-act="practice"]', outlet)!.setAttribute('aria-expanded', String(!panel.hidden));
        } else if (act === 'performance') {
          void togglePerformance();
        } else if (act === 'metronome-start') {
          void startPractice();
        } else if (act === 'metronome-stop') {
          finishPractice?.();
        } else if (act === 'print' || act === 'pdf') {
          const button = (e.target as Element).closest<HTMLButtonElement>('[data-act="print"], [data-act="pdf"]');
          if (button) void printSong(button);
        }
        else if (act === 'share') void share();
      };
      outlet.addEventListener('click', onSongAction);
      const setlistForm = $('[data-setlist-form]', outlet) as HTMLFormElement;
      const onSetlistSubmit = (event: SubmitEvent) => {
        event.preventDefault();
        void ensureAccountData().then(async (data) => {
          if (!data) {
            navigate('/account');
            return;
          }
          const setlistId = Number(($('[data-setlist-select]', setlistForm) as HTMLSelectElement).value);
          if (!setlistId) {
            toast('Choose a setlist first.', 'info');
            return;
          }
          await api.account.mutate({ action: 'setlist-song', setlistId, postId: p.id, operation: 'add' });
          toast('Added to setlist.', 'ok');
        }).catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not add song.', 'error'));
      };
      setlistForm.addEventListener('submit', onSetlistSubmit);
      const collectionForm = $('[data-collection-form]', outlet) as HTMLFormElement;
      const onCollectionSubmit = (event: SubmitEvent) => {
        event.preventDefault();
        void ensureAccountData().then(async (data) => {
          if (!data) {
            navigate('/account');
            return;
          }
          const collectionId = Number(($('[data-collection-select]', collectionForm) as HTMLSelectElement).value);
          if (!collectionId) {
            toast('Choose a collection first.', 'info');
            return;
          }
          await api.account.mutate({ action: 'collection-song', collectionId, postId: p.id, active: true });
          toast('Added to collection.', 'ok');
        }).catch((error: unknown) => toast(error instanceof Error ? error.message : 'Could not add song.', 'error'));
      };
      collectionForm.addEventListener('submit', onCollectionSubmit);
      cleanups.push(
        () => outlet.removeEventListener('click', onSongAction),
        () => setlistForm.removeEventListener('submit', onSetlistSubmit),
        () => collectionForm.removeEventListener('submit', onCollectionSubmit),
      );
      $('[data-act="speed"]', outlet)!.addEventListener('input', (e) => {
        prefs.scrollSpeed = Number((e.target as HTMLInputElement).value);
        savePrefs();
      });

      const onKey = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement;
        if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Escape' && document.body.classList.contains('song-performance-mode')) {
          e.preventDefault();
          void togglePerformance();
          return;
        }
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
