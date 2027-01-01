import type { ContentFormat, SongInstrument } from '../../shared/types';
import { renderAlphaTex, type TabInstance } from './alphatab';
import { renderSheet } from './chordsheet';

export interface MountedSheet {
  chords: string[];
  errors: string[];
  prepareForPrint(): Promise<void>;
  destroy(): void;
}

/**
 * Renders a song body into `el` and hydrates alphaTex blocks.
 * Used by the public song page and the admin live preview.
 */
export function mountSheet(
  el: HTMLElement,
  content: string,
  format: ContentFormat,
  opts: {
    semitones?: number;
    targetKey?: string;
    player?: boolean;
    instrument?: SongInstrument;
    alphaTexTrack?: { blockIndex: number; trackIndex: number | 'all' };
    onAlphaTexTrackChange?: (blockIndex: number, trackIndex: number | 'all') => void;
  } = {},
): MountedSheet {
  const result = renderSheet(content, format, opts.semitones ?? 0, opts.targetKey ?? '', opts.instrument);
  el.innerHTML = result.html;
  el.querySelectorAll<HTMLElement>('.chord').forEach((chord) => {
    const symbol = chord.textContent?.trim();
    if (symbol) chord.setAttribute('aria-label', `Chord ${symbol}`);
  });
  const tabs: TabInstance[] = [];
  const observers = new Map<HTMLElement, IntersectionObserver>();
  const renders = new Map<HTMLElement, Promise<void>>();
  let destroyed = false;

  const alphaSegments = result.segments.filter((s) => s.type === 'alphatex');
  const initialTrackIndex = (figure: HTMLElement) => {
    const blockIndex = Number(figure.dataset.alphatexIndex);
    return opts.alphaTexTrack?.blockIndex === blockIndex ? opts.alphaTexTrack.trackIndex : undefined;
  };
  const alphaTexRenderOptions = (figure: HTMLElement, player: boolean) => {
    const trackIndex = initialTrackIndex(figure);
    const onTrackChange = opts.onAlphaTexTrackChange;
    return {
      player,
      ...(trackIndex !== undefined ? { initialTrackIndex: trackIndex } : {}),
      ...(onTrackChange
        ? { onTrackChange: (selected: number | 'all') => onTrackChange(Number(figure.dataset.alphatexIndex), selected) }
        : {}),
    };
  };
  el.querySelectorAll<HTMLElement>('[data-alphatex-index]').forEach((fig) => {
    const seg = alphaSegments[Number(fig.dataset.alphatexIndex)];
    if (!seg) return;
    const render = () => {
      const current = renders.get(fig);
      if (current) return current;
      observers.get(fig)?.disconnect();
      const pending = renderAlphaTex(fig, seg.source, alphaTexRenderOptions(fig, opts.player ?? true))
        .then((tab) => {
          if (destroyed) tab.destroy();
          else tabs.push(tab);
        })
        .catch((err: Error) => {
          const target = fig.querySelector<HTMLElement>('.alphatex-target');
          if (target) {
            const message = document.createElement('div');
            message.className = 'parse-error';
            message.textContent = `Could not load tablature renderer: ${err.message}`;
            target.replaceChildren(message);
          }
        });
      renders.set(fig, pending);
      return pending;
    };
    const io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void render();
    }, { rootMargin: '400px' });
    observers.set(fig, io);
    io.observe(fig);
    tabs.push({ destroy: () => io.disconnect() });
  });

  return {
    chords: result.chords,
    errors: result.errors,
    async prepareForPrint() {
      await Promise.all([...el.querySelectorAll<HTMLElement>('[data-alphatex-index]')].map((fig) => {
        const index = Number(fig.dataset.alphatexIndex);
        const segment = alphaSegments[index];
        if (!segment) return Promise.resolve();
        const existing = renders.get(fig);
        if (existing) return existing;
        observers.get(fig)?.disconnect();
        const pending = renderAlphaTex(fig, segment.source, alphaTexRenderOptions(fig, false))
          .then((tab) => {
            if (destroyed) tab.destroy();
            else tabs.push(tab);
          })
          .catch((err: Error) => {
            const target = fig.querySelector<HTMLElement>('.alphatex-target');
            if (target) {
              const message = document.createElement('div');
              message.className = 'parse-error';
              message.textContent = `Could not load tablature renderer: ${err.message}`;
              target.replaceChildren(message);
            }
          });
        renders.set(fig, pending);
        return pending;
      }));
    },
    destroy() {
      destroyed = true;
      tabs.forEach((t) => t.destroy());
    },
  };
}
