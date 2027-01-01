import { ChordProParser, ChordsOverWordsParser, HtmlDivFormatter, UltimateGuitarParser } from 'chordsheetjs';
import type { ContentFormat, SongInstrument } from '../../shared/types';
import { esc } from '../ui/dom';
import { alphaTexInstrument, splitSegments, type Segment } from './segments';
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

function normalizeRefrenMarkers(source: string): string {
  return source
    .replace(/\{\s*(?:start_of_refren|sor)\s*(?::\s*([^}]*))?\}/gi, (_match, label: string | undefined) =>
      `{start_of_verse${label === undefined ? '' : `: ${label}`}}`)
    .replace(/\{\s*(?:end_of_refren|eor)\s*\}/gi, '{end_of_verse}');
}

/** Renders the whole song body to HTML. alphaTex blocks become placeholders hydrated by alphatab.ts. */
export function renderSheet(
  content: string,
  format: ContentFormat,
  semitones: number,
  targetKey: string,
  instrument: SongInstrument = 'guitar',
): RenderedSheet {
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
      const alphaInstrument = alphaTexInstrument(seg.source, seg.label, instrument);
      const label = seg.label.replace(/^(?:guitar|ukulele)\s*:\s*/i, '');
      return `<figure class="tab-block alphatex-block" data-alphatex-index="${alphaIndex++}" data-alphatex-instrument="${alphaInstrument}">${
        label ? `<figcaption>${esc(label)}</figcaption>` : ''
      }<div class="alphatex-toolbar"></div><div class="alphatex-target"><div class="alphatex-loading">Loading tablature…</div></div></figure>`;
    }
    const chunks: { bar: number | null; source: string }[] = [];
    if (format === 'chordpro') {
      let bar: number | null = null;
      let lines: string[] = [];
      const flush = () => {
        if (lines.length) chunks.push({ bar, source: lines.join('\n') });
        lines = [];
      };
      for (const line of seg.source.split('\n')) {
        const marker = /^\s*\{sync:\s*(\d{1,5})\}\s*$/i.exec(line);
        if (marker) {
          flush();
          bar = Number(marker[1]);
        } else {
          lines.push(line);
        }
      }
      flush();
    } else {
      chunks.push({ bar: null, source: seg.source });
    }
    const rendered = chunks.map(({ bar, source }) => {
      try {
        // ChordSheetJS' HTML formatter does not escape text, so escape the source up front.
        // (Chord names never contain &, < or >, so transposition is unaffected.)
        const normalizedSource = format === 'chordpro' ? normalizeRefrenMarkers(source) : source;
        const song = parserFor(format).parse(escapeSource(normalizedSource));
        for (const line of song.lines) {
          for (const item of line.items as unknown as { chords?: unknown }[]) {
            if (typeof item.chords === 'string' && item.chords.trim()) {
              const next = transposeChord(item.chords, semitones, targetKey);
              item.chords = next;
              for (const c of next.split(/\s+/)) if (c && !chords.includes(c)) chords.push(c);
            }
          }
        }
        const markup = formatter.format(song).replace(/<h[12] class="(?:title|subtitle)">[\s\S]*?<\/h[12]>/g, '');
        return bar === null ? markup : `<div class="sync-cue" data-sync-beat="${bar}">${markup}</div>`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(msg);
        return `<div class="parse-error"><strong>Could not parse this section:</strong> ${esc(msg)}<pre>${esc(source)}</pre></div>`;
      }
    }).join('\n');
    return seg.type === 'intro'
      ? `<section class="song-intro"><h2>${esc(seg.label || 'Intro')}</h2>${rendered}</section>`
      : rendered;
  });

  return { html: parts.join('\n'), chords, segments, errors };
}
