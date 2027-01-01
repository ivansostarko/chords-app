import type { SongInstrument } from '../../shared/types';

/**
 * Splits a song body into renderable segments:
 *  - text      → lyrics + chords, rendered by ChordSheetJS
 *  - intro     → an explicitly marked intro, rendered with the song's input format
 *  - tab       → ASCII tablature ({start_of_tab}/{sot} … {end_of_tab}/{eot}), rendered monospace
 *  - alphatex  → notation/tab in alphaTex ({start_of_alphatex} … {end_of_alphatex}), rendered by alphaTab
 * Pure function — unit tested in tests/segments.test.ts.
 */
export type Segment =
  | { type: 'text'; source: string }
  | { type: 'intro'; label: string; source: string }
  | { type: 'tab'; label: string; source: string }
  | { type: 'alphatex'; label: string; source: string };

export function alphaTexLabelInstrument(label: string): SongInstrument | null {
  const namedInstrument = /^(guitar|ukulele)\s*(?::|-|\|)\s*/i.exec(label)?.[1]?.toLowerCase();
  return namedInstrument === 'guitar' || namedInstrument === 'ukulele' ? namedInstrument : null;
}

function alphaTexTrackNames(source: string): string[] {
  const names: string[] = [];
  let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (quoted) {
      if (char === '\\') index++;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (!source.startsWith('\\track', index) || /[A-Za-z0-9_]/.test(source[index + 6] ?? '')) continue;
    const match = /\\track\b\s*(?:\(\s*)?"((?:\\.|[^"\\])*)"/i.exec(source.slice(index));
    if (!match) continue;
    names.push((match[1] ?? '').replace(/\\(["\\])/g, '$1'));
    index += match[0].length - 1;
  }
  return names;
}

export function alphaTexTrackCount(source: string): number {
  return alphaTexTrackNames(source).length;
}

export function alphaTexInstrument(
  source: string,
  label: string,
  fallback: SongInstrument = 'guitar',
): SongInstrument {
  const namedInstrument = alphaTexLabelInstrument(label);
  if (namedInstrument) return namedInstrument;
  const trackName = alphaTexTrackNames(source)[0] ?? '';
  if (/ukulele/i.test(trackName)) return 'ukulele';
  if (/guitar/i.test(trackName)) return 'guitar';
  if (/\b(?:bass|drums?|vocals?|piano|keyboard)\b/i.test(trackName)) return fallback;
  const tuning = /\\tuning\s*\(([^)]*)\)/i.exec(source)?.[1];
  if (tuning) {
    const stringCount = tuning.trim().split(/\s+/).length;
    if (stringCount === 4) return 'ukulele';
    if (stringCount === 6) return 'guitar';
  }
  return fallback;
}

const START = /^\s*\{\s*(start_of_tab|sot|start_of_alphatex|start_of_intro|soi)\s*(?::\s*([^}]*))?\}\s*$/i;
const END: Record<string, RegExp> = {
  tab: /^\s*\{\s*(end_of_tab|eot)\s*\}\s*$/i,
  alphatex: /^\s*\{\s*end_of_alphatex\s*\}\s*$/i,
  intro: /^\s*\{\s*(end_of_intro|eoi)\s*\}\s*$/i,
};

export function splitSegments(content: string): Segment[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const segments: Segment[] = [];
  let buffer: string[] = [];
  let block: { type: 'tab' | 'alphatex' | 'intro'; label: string; lines: string[] } | null = null;

  const flushText = () => {
    const source = buffer.join('\n');
    if (source.trim()) segments.push({ type: 'text', source });
    buffer = [];
  };

  for (const line of lines) {
    if (block) {
      if (END[block.type]!.test(line)) {
        segments.push({ type: block.type, label: block.label, source: trimBlankEdges(block.lines).join('\n') });
        block = null;
      } else {
        block.lines.push(line);
      }
      continue;
    }
    const m = START.exec(line);
    if (m) {
      flushText();
      const start = m[1]!.toLowerCase();
      const kind = start === 'start_of_alphatex' ? 'alphatex' : start === 'start_of_intro' || start === 'soi' ? 'intro' : 'tab';
      block = { type: kind, label: (m[2] ?? '').trim(), lines: [] };
      continue;
    }
    buffer.push(line);
  }
  // Unterminated block: treat what we collected as the block anyway (forgiving for editors).
  if (block) segments.push({ type: block.type, label: block.label, source: trimBlankEdges(block.lines).join('\n') });
  flushText();
  return segments;
}

function trimBlankEdges(lines: string[]): string[] {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a]!.trim()) a++;
  while (b > a && !lines[b - 1]!.trim()) b--;
  return lines.slice(a, b);
}
