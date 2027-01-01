import type { SongInstrument } from '../../shared/types';
import { alphaTexInstrument, alphaTexLabelInstrument, alphaTexTrackCount } from './segments';

export interface TabBeat {
  duration: number;
  frets: string[];
}

export interface AlphaTexTrack {
  index: number;
  name: string;
  start: number;
  end: number;
  nameStart: number;
  nameEnd: number;
  bodyStart: number;
  bodyEnd: number;
}

export const MAX_TAB_BEATS = 16;
const DEFAULT_BEATS = 8;
const DURATIONS = [1, 2, 4, 8, 16, 32];
const TRACK_DIRECTIVE = /\\track\b\s*(\(\s*)?("(?:\\.|[^"\\])*")/gi;

function trackDeclarations(source: string): RegExpExecArray[] {
  const declarations: RegExpExecArray[] = [];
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
    TRACK_DIRECTIVE.lastIndex = index;
    const match = TRACK_DIRECTIVE.exec(source);
    if (match) {
      declarations.push(match);
      index = TRACK_DIRECTIVE.lastIndex - 1;
    }
  }
  return declarations;
}

function matchingBrace(source: string, openingBrace: number): number {
  let depth = 0;
  let quoted = false;
  for (let index = openingBrace; index < source.length; index++) {
    const char = source[index]!;
    if (quoted) {
      if (char === '\\') index++;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return index + 1;
  }
  return source.length;
}

function alphaTexTrackRanges(source: string): AlphaTexTrack[] {
  const declarations = trackDeclarations(source);
  return declarations.map((match, index) => {
    const start = match.index ?? 0;
    const quotedName = match[2] ?? '';
    const nameStart = start + match[0].lastIndexOf(quotedName);
    const nameEnd = nameStart + quotedName.length;
    let cursor = start + match[0].length;

    if (match[1]) {
      let quoted = false;
      for (; cursor < source.length; cursor++) {
        const char = source[cursor]!;
        if (quoted) {
          if (char === '\\') cursor++;
          else if (char === '"') quoted = false;
        } else if (char === '"') {
          quoted = true;
        } else if (char === ')') {
          cursor++;
          break;
        }
      }
    }

    while (/\s/.test(source[cursor] ?? '')) cursor++;
    const nextStart = declarations[index + 1]?.index ?? source.length;
    const openingBrace = source[cursor] === '{' ? cursor : -1;
    const bodyStart = openingBrace >= 0 ? openingBrace + 1 : cursor;
    const braceEnd = openingBrace >= 0 ? matchingBrace(source, openingBrace) : null;
    const end = braceEnd === null ? nextStart : Math.min(braceEnd, nextStart);
    const bodyEnd = braceEnd === null || end < braceEnd ? end : braceEnd - 1;
    const name = quotedName.slice(1, -1).replace(/\\(["\\])/g, '$1');
    return { index, name, start, end, nameStart, nameEnd, bodyStart, bodyEnd };
  });
}

export function parseAlphaTexTracks(source: string): AlphaTexTrack[] {
  return alphaTexTrackRanges(source);
}

function safeTrackName(name: string, fallback = 'Track'): string {
  return name.trim().replace(/[\r\n]+/g, ' ').slice(0, 80) || fallback;
}

function escapeAlphaTexString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function renameAlphaTexTrack(source: string, trackIndex: number, name: string): string {
  const track = alphaTexTrackRanges(source).find((entry) => entry.index === trackIndex);
  if (!track) return source;
  const quotedName = `"${escapeAlphaTexString(safeTrackName(name, track.name || `Track ${trackIndex + 1}`))}"`;
  return `${source.slice(0, track.nameStart)}${quotedName}${source.slice(track.nameEnd)}`;
}

export function replaceAlphaTexTrackSource(source: string, trackIndex: number, trackSource: string): string {
  const track = alphaTexTrackRanges(source).find((entry) => entry.index === trackIndex);
  if (!track) return source;
  const normalized = trackSource.replace(/\r\n?/g, '\n');
  return `${source.slice(0, track.bodyStart)}${normalized}${source.slice(track.bodyEnd)}`;
}

export function removeAlphaTexTrack(source: string, trackIndex: number): string {
  const track = alphaTexTrackRanges(source).find((entry) => entry.index === trackIndex);
  if (!track) return source;
  const before = source.slice(0, track.start).trimEnd();
  const after = source.slice(track.end).trimStart();
  return [before, after].filter(Boolean).join('\n\n');
}

export function appendAlphaTexTrack(source: string, name: string, instrument: SongInstrument): string {
  const trackName = escapeAlphaTexString(safeTrackName(name, 'New track'));
  const tuning = instrument === 'ukulele' ? 'A4 E4 C4 G4' : 'E4 B3 G3 D3 A2 E2';
  const track = [
    `\\track "${trackName}"`,
    '\\staff {score tabs}',
    `\\tuning (${tuning})`,
    ':4 r',
  ].join('\n');
  return `${source.trimEnd()}${source.trim() ? '\n\n' : ''}${track}\n`;
}

export function replaceAlphaTexBlockSource(content: string, blockIndex: number, source: string): string {
  const expression = /(\{\s*start_of_alphatex(?:\s*:\s*[^}]*)?\s*\})([\s\S]*?)(\{\s*end_of_alphatex\s*\})/gi;
  const matches = [...content.matchAll(expression)];
  const selected = matches[blockIndex];
  if (!selected || selected.index === undefined) return content;
  const body = source.trim();
  const replacement = `${selected[1]}\n${body}${body ? '\n' : ''}${selected[3]}`;
  return `${content.slice(0, selected.index)}${replacement}${content.slice(selected.index + selected[0].length)}`;
}

export function tabStringNames(instrument: SongInstrument): string[] {
  return instrument === 'ukulele' ? ['A', 'E', 'C', 'G'] : ['e', 'B', 'G', 'D', 'A', 'E'];
}

export function parseAlphaTexTab(source: string, stringCount: number): TabBeat[] {
  const beats: TabBeat[] = [];
  let duration = 4;
  const tokens = source.match(/:(\d+)|\(([^)]*)\)|(\d+\.\d+)|\br\b|\|/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith(':')) {
      const parsed = Number(token.slice(1));
      duration = DURATIONS.includes(parsed) ? parsed : 4;
      continue;
    }
    if (token === '|') continue;

    const frets = Array.from({ length: stringCount }, () => '');
    const notes = token.startsWith('(') ? token.slice(1, -1).match(/\d+\.\d+/g) ?? [] : token === 'r' ? [] : [token];
    for (const note of notes) {
      const [fret, string] = note.split('.').map(Number);
      if (Number.isInteger(fret) && Number.isInteger(string) && string >= 1 && string <= stringCount) {
        frets[string - 1] = String(fret);
      }
    }
    beats.push({ duration, frets });
    if (beats.length === MAX_TAB_BEATS) break;
  }
  while (beats.length < DEFAULT_BEATS) beats.push({ duration: 4, frets: Array.from({ length: stringCount }, () => '') });
  return beats;
}

export function tabGridToAlphaTex(
  beats: TabBeat[],
  instrument: SongInstrument,
  tabsOnly: boolean,
  tempo: number | null,
  lyrics = '',
): string {
  const stringCount = tabStringNames(instrument).length;
  if (tempo !== null && (!Number.isInteger(tempo) || tempo < 20 || tempo > 400)) {
    throw new Error('Tempo must be a whole number between 20 and 400 BPM.');
  }
  let lastNote = -1;
  for (let index = beats.length - 1; index >= 0; index--) {
    if (beats[index]!.frets.some((fret) => fret !== '')) {
      lastNote = index;
      break;
    }
  }
  if (lastNote < 0) throw new Error('Enter at least one fret before converting the tablature.');

  const tokens = beats.slice(0, lastNote + 1).map((beat, index) => {
    if (!DURATIONS.includes(beat.duration)) throw new Error(`Unsupported duration at beat ${index + 1}.`);
    if (beat.frets.length !== stringCount) throw new Error('The tablature grid does not match the selected instrument.');
    const notes = beat.frets.flatMap((fret, stringIndex) => {
      if (fret === '') return [];
      if (!/^(?:0|[1-9]\d?)$/.test(fret) || Number(fret) > 36) {
        throw new Error(`Enter a fret from 0 to 36 at beat ${index + 1}.`);
      }
      return [`${fret}.${stringIndex + 1}`];
    });
    const event = notes.length > 1 ? `(${notes.join(' ')})` : notes[0] ?? 'r';
    const bar = (index + 1) % 4 === 0 && index < lastNote ? ' |' : '';
    return `:${beat.duration} ${event}${bar}`;
  });
  const tuning = instrument === 'ukulele' ? 'A4 E4 C4 G4' : 'E4 B3 G3 D3 A2 E2';
  const score = tabsOnly ? 'tabs' : 'score tabs';
  const lyricText = lyrics.trim().replace(/\s+/g, ' ');
  return [
    ...(tempo ? [`\\tempo ${tempo}`] : []),
    '.',
    `\\track "${instrument === 'ukulele' ? 'Ukulele' : 'Guitar'}"`,
    `\\staff {${score}}`,
    `\\tuning (${tuning})`,
    ...(lyricText ? [`\\lyrics "${lyricText.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`] : []),
    tokens.join(' '),
  ].join('\n');
}

export function extractAlphaTexLyrics(source: string): string {
  const match = /^[ \t\r]*\\lyrics(?:[ \t]+\d+)?[ \t]+"((?:\\.|[^"\\])*)"[ \t\r]*$/im.exec(source);
  return match?.[1]?.replace(/\\(["\\])/g, '$1') ?? '';
}

export function hasTabsOnlyAlphaTex(
  content: string,
  instrument?: SongInstrument,
  fallback: SongInstrument = 'guitar',
): boolean {
  const blocks = /\{\s*start_of_alphatex(?:\s*:\s*([^}]*))?\s*\}([\s\S]*?)\{\s*end_of_alphatex\s*\}/gi;
  const matches = [...content.matchAll(blocks)];
  const candidates = instrument
    ? matches.filter((match) => alphaTexInstrument(match[2] ?? '', match[1] ?? '', fallback) === instrument)
    : matches;
  const selected = instrument
    ? candidates.find((match) => alphaTexLabelInstrument(match[1] ?? '') === instrument)
      ?? candidates.find((match) => alphaTexTrackCount(match[2] ?? '') <= 1)
      ?? candidates[0]
    : candidates[0];
  const staff = selected?.[2]?.match(/\\staff\s*\{([^}]*)\}/i)?.[1];
  return Boolean(staff && /\btabs\b/i.test(staff) && !/\bscore\b/i.test(staff));
}

export function setAlphaTexStaffMode(
  content: string,
  tabsOnly: boolean,
  instrument?: SongInstrument,
  fallback: SongInstrument = 'guitar',
): string {
  const staff = tabsOnly ? '\\staff {tabs}' : '\\staff {score tabs}';
  const expression = /(\{\s*start_of_alphatex(?:\s*:\s*([^}]*))?\s*\})([\s\S]*?)(\{\s*end_of_alphatex\s*\})/gi;
  const matches = [...content.matchAll(expression)];
  if (instrument) {
    const candidates = matches.filter((match) => alphaTexInstrument(match[3] ?? '', match[2] ?? '', fallback) === instrument);
    const selected = candidates.find((match) => alphaTexLabelInstrument(match[2] ?? '') === instrument)
      ?? candidates.find((match) => alphaTexTrackCount(match[3] ?? '') <= 1)
      ?? candidates[0];
    if (!selected || selected.index === undefined) return content;
    const body = selected[3] ?? '';
    const updated = /\\staff\s*\{[^}]*\}/i.test(body)
      ? body.replace(/\\staff\s*\{[^}]*\}/i, staff)
      : `\n${staff}\n${body.replace(/^\r?\n/, '')}`;
    const replacement = `${selected[1]}${updated}${selected[4]}`;
    return `${content.slice(0, selected.index)}${replacement}${content.slice(selected.index + selected[0].length)}`;
  }
  let updatedBlock = false;
  return content.replace(
    expression,
    (_block, start: string, label: string | undefined, body: string, end: string) => {
      if (instrument && (updatedBlock || alphaTexInstrument(body, label ?? '', fallback) !== instrument)) return _block;
      updatedBlock = true;
      const updated = /\\staff\s*\{[^}]*\}/i.test(body)
        ? body.replace(/\\staff\s*\{[^}]*\}/i, staff)
        : `\n${staff}\n${body.replace(/^\r?\n/, '')}`;
      return `${start}${updated}${end}`;
    },
  );
}

export function renameAlphaTexBlock(
  content: string,
  label: string,
  instrument: SongInstrument,
  fallback: SongInstrument = 'guitar',
): string {
  const safeLabel = label.trim().replace(/^(?:guitar|ukulele)\s*:\s*/i, '').replace(/[{}]/g, '').slice(0, 80) || 'Tab';
  const namedLabel = `${instrument === 'ukulele' ? 'Ukulele' : 'Guitar'}: ${safeLabel}`;
  const blocks = /\{\s*start_of_alphatex(?:\s*:\s*([^}]*))?\s*\}([\s\S]*?)\{\s*end_of_alphatex\s*\}/gi;
  const matches = [...content.matchAll(blocks)];
  const candidates = matches.filter((match) => alphaTexInstrument(match[2] ?? '', match[1] ?? '', fallback) === instrument);
  const selected = candidates.find((match) => alphaTexLabelInstrument(match[1] ?? '') === instrument)
    ?? candidates.find((match) => alphaTexTrackCount(match[2] ?? '') <= 1)
    ?? candidates[0];
  if (!selected || selected.index === undefined) return content;
  const updated = selected[0].replace(
    /\{\s*start_of_alphatex(?:\s*:\s*[^}]*)?\s*\}/i,
    `{start_of_alphatex: ${namedLabel}}`,
  );
  return `${content.slice(0, selected.index)}${updated}${content.slice(selected.index + selected[0].length)}`;
}

export function upsertAlphaTexBlock(
  content: string,
  source: string,
  label: string,
  instrument?: SongInstrument,
  fallback: SongInstrument = 'guitar',
): string {
  const safeLabel = label.trim().replace(/^(?:guitar|ukulele)\s*:\s*/i, '').replace(/[{}]/g, '').slice(0, 80) || 'Tab';
  const namedLabel = instrument ? `${instrument === 'ukulele' ? 'Ukulele' : 'Guitar'}: ${safeLabel}` : safeLabel;
  const block = `{start_of_alphatex: ${namedLabel}}\n${source}\n{end_of_alphatex}`;
  const existing = /\{\s*start_of_alphatex(?:\s*:\s*([^}]*))?\s*\}([\s\S]*?)\{\s*end_of_alphatex\s*\}/gi;
  const matches = [...content.matchAll(existing)];
  const candidates = instrument
    ? matches.filter((match) => alphaTexInstrument(match[2] ?? '', match[1] ?? '', fallback) === instrument
      && alphaTexTrackCount(match[2] ?? '') <= 1)
    : matches;
  const selected = instrument
    ? candidates.find((match) => alphaTexLabelInstrument(match[1] ?? '') === instrument) ?? candidates[0]
    : candidates[0];
  if (selected?.index !== undefined) {
    return `${content.slice(0, selected.index)}${block}${content.slice(selected.index + selected[0].length)}`;
  }
  return `${content.trimEnd()}${content.trim() ? '\n\n' : ''}${block}\n`;
}

export function initialTabGrid(source?: string, instrument: SongInstrument = 'guitar'): TabBeat[] {
  const count = tabStringNames(instrument).length;
  return source
    ? parseAlphaTexTab(source, count)
    : Array.from({ length: DEFAULT_BEATS }, () => ({ duration: 4, frets: Array.from({ length: count }, () => '') }));
}
