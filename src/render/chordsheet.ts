import { ChordProParser, ChordsOverWordsParser, HtmlDivFormatter, UltimateGuitarParser } from 'chordsheetjs';
import type { ContentFormat } from '../../shared/types';
import { esc } from '../ui/dom';
import { splitSegments, type Segment } from './segments';
import { transposeChord } from './transpose';

/** Escapes HTML-significant characters in song text before parsing (XSS protection). */
export function escapeSource(src: string): string {
  return src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export interface RenderedSheet {
  html: string;
  /** Unique chords in order of appearance (after transposition). */
  chords: string[];
  segments: Segment[];
  errors: string[];
}

function parserFor(format: ContentFormat) {
  switch (format) {
    case 'chords_over_words':
      return new ChordsOverWordsParser();
    case 'ultimate_guitar':
      return new UltimateGuitarParser();
    default:
      return new ChordProParser();
  }
}

/** Renders the whole song body to HTML. alphaTex blocks become placeholders hydrated by alphatab.ts. */
export function renderSheet(content: string, format: ContentFormat, semitones: number, targetKey: string): RenderedSheet {
  const segments = splitSegments(content);
  const chords: string[] = [];
  const errors: string[] = [];
  const formatter = new HtmlDivFormatter();
  let alphaIndex = 0;

  const parts = segments.map((seg) => {
    if (seg.type === 'tab') {
      return `<figure class="tab-block">${seg.label ? `<figcaption>${esc(seg.label)}</figcaption>` : ''}<pre class="ascii-tab">${esc(seg.source)}</pre></figure>`;
    }
    if (seg.type === 'alphatex') {
      return `<figure class="tab-block alphatex-block" data-alphatex-index="${alphaIndex++}">${
        seg.label ? `<figcaption>${esc(seg.label)}</figcaption>` : ''
      }<div class="alphatex-toolbar"></div><div class="alphatex-target"><div class="alphatex-loading">Loading tablature…</div></div></figure>`;
    }
    try {
      // ChordSheetJS' HTML formatter does not escape text, so escape the source up front.
      // (Chord names never contain &, < or >, so transposition is unaffected.)
      const song = parserFor(format).parse(escapeSource(seg.source));
      for (const line of song.lines) {
        for (const item of line.items as unknown as { chords?: unknown }[]) {
          if (typeof item.chords === 'string' && item.chords.trim()) {
            const next = transposeChord(item.chords, semitones, targetKey);
            item.chords = next;
            for (const c of next.split(/\s+/)) if (c && !chords.includes(c)) chords.push(c);
          }
        }
      }
      // Song-level metadata (title etc.) comes from post fields, so drop formatter headings.
      return formatter.format(song).replace(/<h[12] class="(?:title|subtitle)">[\s\S]*?<\/h[12]>/g, '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(msg);
      return `<div class="parse-error"><strong>Could not parse this section:</strong> ${esc(msg)}<pre>${esc(seg.source)}</pre></div>`;
    }
  });

  return { html: parts.join('\n'), chords, segments, errors };
}
