import type { SongInstrument } from '../../shared/types';
import { alphaTexInstrument, alphaTexLabelInstrument, alphaTexTrackCount } from './segments';

export interface TabBeat {
  duration: number;
  frets: string[];
  pitch?: string;
  articulation?: string;
  rest?: boolean;
  effect?: string;
  tie?: boolean;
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

export const MAX_TAB_BEATS = 64;
const DEFAULT_BEATS = 8;
const DURATIONS = [-4, -2, 1, 2, 4, 8, 16, 32, 64, 128, 256];
const NOTE_EFFECTS: Record<string, string> = {
  hammer: 'h',
  pull: 'p',
  bend: 'b (0 4)',
  vibrato: 'v',
  slide: 'sl',
  shift: 'ss',
  slideIn: 'sib',
  slideOut: 'sod',
  palmMute: 'pm',
  staccato: 'st',
  ghost: 'g',
  accent: 'ac',
  tenuto: 'ten',
  letRing: 'lr',
};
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
    const braceEnd = openingBrace >= 0 ? matchingBrace(source, openingBrace) : null;
    const braceBody = braceEnd === null ? '' : source.slice(openingBrace + 1, braceEnd - 1);
    const hasInlineBody = Boolean(braceEnd && /\\(?:staff|voice)\b|:\s*[-\d]+|\d+\.\d+|[A-G](?:##|bb|#|b|x)?-?\d+/i.test(braceBody));
    const bodyStart = hasInlineBody ? openingBrace + 1 : braceEnd ?? cursor;
    const end = hasInlineBody && braceEnd ? Math.min(braceEnd, nextStart) : nextStart;
    const bodyEnd = hasInlineBody && braceEnd && end === braceEnd ? braceEnd - 1 : end;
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

function tabEventTokens(source: string): string[] {
  const cleaned = source
    .replace(/"(?:\\.|[^"\\])*"/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/\{([^{}]*)\}/g, (_property, body: string) => /\d+\.\d+|\br\b|:\s*[-\d]+/.test(body) ? body : ' ');
  return cleaned.match(/:(-?\d+)|\(([^)]*)\)|(\d+\.\d+)|\br\b|\|/g) ?? [];
}

export function parseAlphaTexTab(source: string, stringCount: number): TabBeat[] {
  const beats: TabBeat[] = [];
  let duration = 4;
  const tokens = tabEventTokens(source);
  for (const token of tokens) {
    if (token.startsWith(':')) {
      const parsed = Number(token.slice(1));
      duration = DURATIONS.includes(parsed) ? parsed : 4;
      continue;
    }
    if (token === '|') continue;

    const frets = Array.from({ length: stringCount }, () => '');
    const notes = token.startsWith('(') ? token.slice(1, -1).match(/\d+\.\d+/g) ?? [] : token === 'r' ? [] : [token];
    if (token !== 'r' && !notes.length) continue;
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

export function alphaTexTabEventCount(source: string): number {
  return tabEventTokens(source).filter((token) => token === 'r'
    || token.startsWith('(') && /\d+\.\d+/.test(token)
    || /^\d+\.\d+$/.test(token)).length;
}

export function tabGridToAlphaTex(
  beats: TabBeat[],
  instrument: SongInstrument,
  tabsOnly: boolean,
  tempo: number | null,
  lyrics = '',
  options: {
    mode?: 'fretboard' | 'pitched' | 'percussion';
    trackName?: string;
    staffMode?: 'score' | 'tabs' | 'score-tabs';
    timeSignature?: string;
    tuning?: string;
    bodyOnly?: boolean;
  } = {},
): string {
  const mode = options.mode ?? 'fretboard';
  const stringCount = tabStringNames(instrument).length;
  const timeSignature = options.timeSignature?.trim();
  if (tempo !== null && (!Number.isInteger(tempo) || tempo < 20 || tempo > 400)) {
    throw new Error('Tempo must be a whole number between 20 and 400 BPM.');
  }
  if (timeSignature && !/^(?:[1-9]|1[0-6])\/(?:1|2|4|8|16|32)$/.test(timeSignature)) {
    throw new Error('Choose a valid time signature.');
  }
  if (beats.length === 0) throw new Error('Add at least one beat before creating the score.');
  let lastEvent = -1;
  for (let index = beats.length - 1; index >= 0; index--) {
    const beat = beats[index]!;
    const hasNote = mode === 'fretboard'
      ? beat.frets.some((fret) => fret !== '')
      : mode === 'pitched' ? Boolean(beat.pitch?.trim()) : Boolean(beat.articulation?.trim());
    if (beat.rest || hasNote) {
      lastEvent = index;
      break;
    }
  }
  if (lastEvent < 0) {
    throw new Error(options.mode
      ? 'Enter a note or mark a rest before creating the score.'
      : 'Enter at least one fret before converting the tablature.');
  }
  const scoreBeats = beats.slice(0, lastEvent + 1);
  const [meterNumerator, meterDenominator] = (timeSignature ?? '4/4').split('/').map(Number);
  const measureLength = meterNumerator! * 4 / meterDenominator!;
  let measurePosition = 0;
  const tokens = scoreBeats.map((beat, index) => {
    if (!DURATIONS.includes(beat.duration)) throw new Error(`Unsupported duration at beat ${index + 1}.`);
    const effect = beat.effect ? NOTE_EFFECTS[beat.effect] : undefined;
    if (beat.effect && !effect) throw new Error(`Unsupported note effect at beat ${index + 1}.`);
    const tie = beat.tie ? 't' : '';
    const annotations = [effect, tie].filter(Boolean).join(' ');
    let notes: string[];
    if (beat.rest) {
      notes = [];
    } else if (mode === 'fretboard') {
      if (beat.frets.length !== stringCount) throw new Error('The tablature grid does not match the selected instrument.');
      notes = beat.frets.flatMap((fret, stringIndex) => {
        if (fret === '') return [];
        if (!/^(?:0|[1-9]\d?)$/.test(fret) || Number(fret) > 36) {
          throw new Error(`Enter a fret from 0 to 36 at beat ${index + 1}.`);
        }
        return [`${fret}.${stringIndex + 1}`];
      });
    } else if (mode === 'pitched') {
      const pitches = beat.pitch?.trim().split(/\s+/).filter(Boolean) ?? [];
      if (pitches.some((pitch) => !/^[A-G](?:##|bb|#|b|x)?-?\d+$/.test(pitch))) {
        throw new Error(`Enter notes like C4 or F#3 at beat ${index + 1}.`);
      }
      notes = pitches;
    } else {
      const articulations = beat.articulation?.trim().split(/\s+/).filter(Boolean) ?? [];
      if (articulations.some((articulation) => !/^(?:[A-Za-z][A-Za-z0-9]*|\d{1,3})$/.test(articulation))) {
        throw new Error(`Use drum articulation names or numeric values at beat ${index + 1}.`);
      }
      notes = articulations;
    }
    const decoratedNotes = notes.map((note) => annotations ? `${note}{${annotations}}` : note);
    const event = decoratedNotes.length > 1 ? `(${decoratedNotes.join(' ')})` : decoratedNotes[0] ?? 'r';
    const quarterUnits = beat.duration === -4 ? 16 : beat.duration === -2 ? 8 : 4 / beat.duration;
    const bar = index < scoreBeats.length - 1 && measurePosition + quarterUnits >= measureLength - 1e-8
      ? ' |'
      : '';
    measurePosition = bar ? (measurePosition + quarterUnits) % measureLength : measurePosition + quarterUnits;
    return `:${beat.duration} ${event}${bar}`;
  });
  const tuning = options.tuning === undefined
    ? (instrument === 'ukulele' ? 'A4 E4 C4 G4' : 'E4 B3 G3 D3 A2 E2')
    : options.tuning.trim();
  const tuningNotes = tuning.split(/\s+/);
  if (mode === 'fretboard' && (tuningNotes.length !== stringCount
    || tuningNotes.some((note) => !/^[A-G](?:##|bb|#|b|x)?-?\d+$/.test(note)))) {
    throw new Error(`Enter ${stringCount} tuning notes from highest string to lowest string.`);
  }
  const staffMode = options.staffMode ?? (tabsOnly ? 'tabs' : 'score-tabs');
  const staff = mode === 'percussion' || mode === 'pitched'
    ? 'score'
    : staffMode === 'tabs' ? 'tabs' : staffMode === 'score' ? 'score' : 'score tabs';
  const rawName = options.trackName?.trim().replace(/[{}\r\n]/g, ' ').slice(0, 80)
    || (mode === 'pitched' ? 'Pitched Track' : mode === 'percussion' ? 'Drums' : instrument === 'ukulele' ? 'Ukulele' : 'Guitar');
  const trackName = rawName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const track = mode === 'percussion'
    ? `\\track ("${trackName}" "Drums") { instrument percussion }`
    : `\\track "${trackName}"`;
  const lyricText = lyrics.trim().replace(/\s+/g, ' ');
  return [
    ...(!options.bodyOnly && tempo ? [`\\tempo ${tempo}`] : []),
    ...(!options.bodyOnly && timeSignature ? [`\\ts (${meterNumerator} ${meterDenominator})`] : []),
    ...(!options.bodyOnly ? ['.'] : []),
    ...(!options.bodyOnly ? [track] : []),
    ...(mode === 'fretboard' ? [`\\staff {${staff}}`, `\\tuning (${tuning})`] : ['\\staff {score}']),
    ...(mode === 'percussion' ? ['\\articulation defaults'] : []),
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

export function upsertAlphaTexBlockByLabel(content: string, source: string, label: string): string {
  const safeLabel = label.trim().replace(/[{}]/g, '').slice(0, 80) || 'Score';
  const block = `{start_of_alphatex: ${safeLabel}}\n${source}\n{end_of_alphatex}`;
  const expression = /\{\s*start_of_alphatex(?:\s*:\s*([^}]*))?\s*\}[\s\S]*?\{\s*end_of_alphatex\s*\}/gi;
  const match = [...content.matchAll(expression)].find((entry) => (entry[1] ?? '').trim() === safeLabel);
  if (match?.index !== undefined) {
    return `${content.slice(0, match.index)}${block}${content.slice(match.index + match[0].length)}`;
  }
  return `${content.trimEnd()}${content.trim() ? '\n\n' : ''}${block}\n`;
}

export function initialTabGrid(source?: string, instrument: SongInstrument = 'guitar'): TabBeat[] {
  const count = tabStringNames(instrument).length;
  return source
    ? parseAlphaTexTab(source, count)
    : Array.from({ length: DEFAULT_BEATS }, () => ({ duration: 4, frets: Array.from({ length: count }, () => '') }));
}
