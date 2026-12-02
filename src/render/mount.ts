import type { ContentFormat } from '../../shared/types';
import { renderAlphaTex, type TabInstance } from './alphatab';
import { renderSheet } from './chordsheet';

export interface MountedSheet {
  chords: string[];
  errors: string[];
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
  opts: { semitones?: number; targetKey?: string; player?: boolean } = {},
): MountedSheet {
  const result = renderSheet(content, format, opts.semitones ?? 0, opts.targetKey ?? '');
  el.innerHTML = result.html;
  el.querySelectorAll<HTMLElement>('.chord').forEach((chord) => {
    const symbol = chord.textContent?.trim();
    if (symbol) chord.setAttribute('aria-label', `Chord ${symbol}`);
  });
  const tabs: TabInstance[] = [];
  let destroyed = false;

  const alphaSegments = result.segments.filter((s) => s.type === 'alphatex');
  el.querySelectorAll<HTMLElement>('[data-alphatex-index]').forEach((fig) => {
    const seg = alphaSegments[Number(fig.dataset.alphatexIndex)];
    if (!seg) return;
    // Render lazily when scrolled near the viewport.
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        renderAlphaTex(fig, seg.source, { player: opts.player ?? true })
          .then((t) => (destroyed ? t.destroy() : tabs.push(t)))
          .catch((err: Error) => {
            fig.querySelector('.alphatex-target')!.innerHTML =
              `<div class="parse-error">Could not load tablature renderer: ${String(err.message).replace(/</g, '&lt;')}</div>`;
          });
      },
      { rootMargin: '400px' },
    );
    io.observe(fig);
    tabs.push({ destroy: () => io.disconnect() });
  });

  return {
    chords: result.chords,
    errors: result.errors,
    destroy() {
      destroyed = true;
      tabs.forEach((t) => t.destroy());
    },
  };
}
