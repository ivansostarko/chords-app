/**
 * alphaTab integration (https://alphatab.net) — renders alphaTex blocks as
 * standard notation + tablature with built-in MIDI playback.
 *
 * We load alphaTab's UMD bundle from /vendor/alphatab (copied by scripts/copy-vendor.mjs)
 * on demand, so pages without tabs never download it. The UMD build can bootstrap its own
 * web workers / audio worklets from the same file, which keeps setup bundler-agnostic.
 */
import type * as AlphaTabNs from '@coderline/alphatab';
import { icon } from '../ui/icons';

type AlphaTab = typeof AlphaTabNs;
declare global {
  interface Window {
    alphaTab?: AlphaTab;
  }
}

const BASE = '/vendor/alphatab/';
let loader: Promise<AlphaTab> | null = null;

export function loadAlphaTab(): Promise<AlphaTab> {
  if (window.alphaTab) return Promise.resolve(window.alphaTab);
  loader ??= new Promise<AlphaTab>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${BASE}alphaTab.min.js`;
    s.async = true;
    s.onload = () => (window.alphaTab ? resolve(window.alphaTab) : reject(new Error('alphaTab failed to initialise')));
    s.onerror = () => {
      loader = null;
      reject(new Error('Could not load alphaTab'));
    };
    document.head.appendChild(s);
  });
  return loader;
}

export async function importGuitarPro(file: File): Promise<string> {
  const at = await loadAlphaTab();
  const bytes = await file.arrayBuffer();
  const target = document.createElement('div');
  const api = new at.AlphaTabApi(target, {
    core: { fontDirectory: `${BASE}font/`, engine: 'svg' },
    player: { enablePlayer: false },
  } as unknown as AlphaTabNs.Settings);
  try {
    return await new Promise<string>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Guitar Pro import timed out')), 30_000);
      api.error.on((error: Error) => {
        window.clearTimeout(timeout);
        reject(new Error(`Could not import Guitar Pro file: ${error.message}`));
      });
      api.scoreLoaded.on((score) => {
        window.clearTimeout(timeout);
        try {
          resolve(new at.exporter.AlphaTexExporter().exportToString(score));
        } catch (error) {
          reject(error);
        }
      });
      if (!api.load(bytes)) {
        window.clearTimeout(timeout);
        reject(new Error('Unsupported or invalid Guitar Pro file'));
      }
    });
  } finally {
    api.destroy();
  }
}

export async function exportGuitarPro(source: string): Promise<Uint8Array> {
  const at = await loadAlphaTab();
  const target = document.createElement('div');
  const api = new at.AlphaTabApi(target, {
    core: { fontDirectory: `${BASE}font/`, engine: 'svg' },
    player: { enablePlayer: false },
  } as unknown as AlphaTabNs.Settings);
  let timeout = 0;
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      timeout = window.setTimeout(() => reject(new Error('Guitar Pro export timed out')), 30_000);
      api.error.on((error: Error) => {
        reject(new Error(`Could not export Guitar Pro file: ${error.message}`));
      });
      api.scoreLoaded.on((score) => {
        try {
          resolve(new at.exporter.Gp7Exporter().export(score));
        } catch (error) {
          reject(error);
        }
      });
      api.tex(source);
    });
  } finally {
    window.clearTimeout(timeout);
    api.destroy();
  }
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export interface TabInstance {
  destroy(): void;
}

/**
 * Renders one alphaTex block. `figure` is the placeholder produced by renderSheet()
 * (contains .alphatex-target and .alphatex-toolbar).
 */
export async function renderAlphaTex(
  figure: HTMLElement,
  source: string,
  opts: {
    player: boolean;
    initialTrackIndex?: number | 'all';
    onTrackChange?: (trackIndex: number | 'all') => void;
  },
): Promise<TabInstance> {
  const target = figure.querySelector<HTMLElement>('.alphatex-target')!;
  const toolbar = figure.querySelector<HTMLElement>('.alphatex-toolbar')!;
  const at = await loadAlphaTab();
  target.innerHTML = '';

  const ink = cssVar('--ink') || '#222';
  const muted = cssVar('--muted') || '#888';
  const api = new at.AlphaTabApi(target, {
    core: { fontDirectory: `${BASE}font/`, engine: 'svg', enableLazyLoading: false },
    display: {
      scale: window.innerWidth < 640 ? 0.8 : 1,
      layoutMode: at.LayoutMode.Page,
      resources: {
        staffLineColor: muted,
        barSeparatorColor: muted,
        barNumberColor: muted,
        mainGlyphColor: ink,
        secondaryGlyphColor: muted,
        scoreInfoColor: ink,
      },
    },
    player: {
      enablePlayer: opts.player,
      enableCursor: true,
      soundFont: `${BASE}soundfont/sonivox.sf2`,
      scrollMode: at.ScrollMode.Off,
    },
    notation: {
      elements: {
        // Title is shown in our own <figcaption>.
        scoreTitle: false,
        scoreSubTitle: false,
        scoreArtist: false,
        scoreAlbum: false,
        scoreWords: false,
        scoreMusic: false,
        scoreWordsAndMusic: false,
        scoreCopyright: false,
        guitarTuning: true,
      },
    },
  } as unknown as AlphaTabNs.Settings);

  let rejectRender: (error: Error) => void = () => {};
  const rendered = new Promise<void>((resolve, reject) => {
    rejectRender = reject;
    api.renderFinished.on(() => resolve());
  });
  api.error.on((e: Error) => {
    const message = e.message || String(e);
    const error = document.createElement('div');
    error.className = 'parse-error';
    error.textContent = `alphaTex error: ${message}`;
    target.replaceChildren(error);
    rejectRender(new Error(message));
  });

  if (opts.player) {
    toolbar.innerHTML = `
      <button type="button" class="btn btn-sm" data-at="play" disabled aria-label="Play">${icon('play', 16).value}<span>Play</span></button>
      <button type="button" class="btn btn-sm btn-ghost" data-at="stop" disabled aria-label="Stop">${icon('stop', 16).value}</button>
      <label class="at-speed">Speed <select data-at="speed">
        <option value="0.5">50%</option><option value="0.75">75%</option><option value="1" selected>100%</option><option value="1.25">125%</option>
      </select></label>
      <label class="at-volume">Volume <input type="range" min="0" max="100" value="100" data-at="volume" aria-label="Playback volume" />
        <output data-at="volume-value">100%</output></label>
      <span class="at-status">Loading sounds…</span>`;
    const play = toolbar.querySelector<HTMLButtonElement>('[data-at="play"]')!;
    const stop = toolbar.querySelector<HTMLButtonElement>('[data-at="stop"]')!;
    const status = toolbar.querySelector<HTMLElement>('.at-status')!;
    toolbar.querySelector<HTMLSelectElement>('[data-at="speed"]')!.addEventListener('change', (e) => {
      api.playbackSpeed = Number((e.target as HTMLSelectElement).value);
    });
    const volume = toolbar.querySelector<HTMLInputElement>('[data-at="volume"]')!;
    const volumeValue = toolbar.querySelector<HTMLOutputElement>('[data-at="volume-value"]')!;
    volume.addEventListener('input', () => {
      const percent = Number(volume.value);
      api.masterVolume = percent / 100;
      volumeValue.value = `${percent}%`;
      volumeValue.textContent = `${percent}%`;
    });
    api.soundFontLoad.on((e: { loaded: number; total: number }) => {
      status.textContent = `Loading sounds… ${Math.round((e.loaded / Math.max(1, e.total)) * 100)}%`;
    });
    api.playerReady.on(() => {
      play.disabled = false;
      stop.disabled = false;
      status.textContent = '';
    });
    api.playerStateChanged.on((e: { state: number }) => {
      const playing = e.state === 1;
      play.innerHTML = `${icon(playing ? 'pause' : 'play', 16).value}<span>${playing ? 'Pause' : 'Play'}</span>`;
    });
    play.addEventListener('click', () => api.playPause());
    stop.addEventListener('click', () => api.stop());
  }

  let trackSelectorAdded = false;
  api.scoreLoaded.on((score) => {
    if (trackSelectorAdded || score.tracks.length < 2) return;
    trackSelectorAdded = true;
    const label = document.createElement('label');
    label.className = 'at-track';
    const labelText = document.createElement('span');
    labelText.textContent = 'Track';
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Choose tablature track');
    select.add(new Option('All tracks', 'all'));
    score.tracks.forEach((track) => select.add(new Option(track.name || `Track ${track.index + 1}`, String(track.index))));
    const selectedTrack = typeof opts.initialTrackIndex === 'number'
      ? score.tracks[opts.initialTrackIndex] ?? score.tracks[0]!
      : score.tracks[0]!;
    select.value = opts.initialTrackIndex === 'all' ? 'all' : String(selectedTrack.index);
    select.addEventListener('change', () => {
      if (opts.player) {
        api.stop();
        api.changeTrackSolo(score.tracks, false);
      }
      const tracks = select.value === 'all'
        ? score.tracks
        : score.tracks.filter((track) => track.index === Number(select.value));
      if (opts.player && tracks.length === 1) api.changeTrackSolo(tracks, true);
      api.renderTracks(tracks);
      const selectedIndex = select.value === 'all'
        ? 'all'
        : score.tracks.findIndex((track) => track.index === Number(select.value));
      if (selectedIndex !== -1) opts.onTrackChange?.(selectedIndex);
    });
    label.append(labelText, select);
    toolbar.prepend(label);
    if (opts.player) {
      api.changeTrackSolo(score.tracks, false);
      if (opts.initialTrackIndex !== 'all') api.changeTrackSolo([selectedTrack], true);
    }
    if (opts.initialTrackIndex !== undefined) {
      api.renderTracks(opts.initialTrackIndex === 'all' ? score.tracks : [selectedTrack]);
      opts.onTrackChange?.(opts.initialTrackIndex);
    }
  });

  try {
    api.tex(source);
    await rendered;
    return { destroy: () => api.destroy() };
  } catch (error) {
    api.destroy();
    throw error;
  }
}
