import type { SongInstrument } from '../../shared/types';
import { alphaTexInstrument, alphaTexLabelInstrument, alphaTexTrackCount } from './segments';

export interface TabBeat {
  duration: number;
  frets: string[];
}

export const MAX_TAB_BEATS = 16;
const DEFAULT_BEATS = 8;
const DURATIONS = [1, 2, 4, 8, 16, 32];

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
