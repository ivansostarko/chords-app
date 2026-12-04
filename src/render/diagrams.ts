/**
 * Guitar chord diagrams: looks up voicings in @tombatossals/chords-db and draws them with SVGuitar.
 * The chord database (~230 KB) is lazy-loaded the first time diagrams are shown.
 */
import { esc } from '../ui/dom';
import type { SongInstrument } from '../../shared/types';

interface DbPosition {
  frets: number[];
  fingers: number[];
  baseFret: number;
  barres: number[];
}
interface DbChord {
  key: string;
  suffix: string;
  positions: DbPosition[];
}
interface GuitarDb {
  chords: Record<string, DbChord[]>;
}

const dbPromises: Partial<Record<'guitar' | 'ukulele', Promise<GuitarDb>>> = {};
function loadDb(instrument: 'guitar' | 'ukulele'): Promise<GuitarDb> {
  dbPromises[instrument] ??=
    instrument === 'ukulele'
      ? import('@tombatossals/chords-db/lib/ukulele.json').then((m) => (m.default ?? m) as unknown as GuitarDb)
      : import('@tombatossals/chords-db/lib/guitar.json').then((m) => (m.default ?? m) as unknown as GuitarDb);
  return dbPromises[instrument]!;
}

const DB_KEY: Record<string, string> = {
  C: 'C', 'B#': 'C', 'C#': 'Csharp', Db: 'Csharp', D: 'D', 'D#': 'Eb', Eb: 'Eb', E: 'E', Fb: 'E',
  F: 'F', 'E#': 'F', 'F#': 'Fsharp', Gb: 'Fsharp', G: 'G', 'G#': 'Ab', Ab: 'Ab', A: 'A',
  'A#': 'Bb', Bb: 'Bb', B: 'B', Cb: 'B',
};

const SUFFIX_ALIASES: Record<string, string> = {
  '': 'major', M: 'major', maj: 'major',
  m: 'minor', min: 'minor', mi: 'minor', '-': 'minor',
  M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', '∆': 'maj7', '∆7': 'maj7', ma7: 'maj7',
  M9: 'maj9', M11: 'maj11', M13: 'maj13',
  min7: 'm7', '-7': 'm7',
  sus: 'sus4', '°': 'dim', o: 'dim', '°7': 'dim7', o7: 'dim7',
  '+': 'aug', ø: 'm7b5', 'ø7': 'm7b5', 'm7-5': 'm7b5',
  '2': 'sus2', '7sus': '7sus4', add2: 'add9', madd2: 'madd9', '6/9': '69', mmaj7: 'mmaj7', mM7: 'mmaj7',
  'mMaj7': 'mmaj7', 'm(maj7)': 'mmaj7', '5': 'power',
  'maj6': '6', 'mMaj9': 'mmaj9', 'mMaj11': 'mmaj11',
  '7alt': 'alt', '7#5': 'aug7', '7+': 'aug7', '7-5': '7b5',
  '9-5': '9b5', 'maj7+5': 'maj7#5', 'maj7-5': 'maj7b5',
};

export interface Voicing {
  name: string;
  positions: DbPosition[];
  strings: number;
}

const NOTE: Record<string, number> = {
  C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};
const CHORD_INTERVALS: Record<string, number[]> = {
  major: [0, 4, 7], minor: [0, 3, 7], power: [0, 7],
  '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], add9: [0, 2, 4, 7], madd9: [0, 2, 3, 7],
  '69': [0, 2, 4, 7, 9], m69: [0, 2, 3, 7, 9], mmaj7: [0, 3, 7, 11],
  '7b5': [0, 4, 6, 10], '7#9': [0, 4, 7, 10, 3], '7b9': [0, 4, 7, 10, 1],
  aug7: [0, 4, 8, 10], '7sg': [0, 4, 7, 10], '9': [0, 2, 4, 7, 10],
  '9b5': [0, 2, 4, 6, 10], '9#11': [0, 2, 4, 6, 7, 10],
  '11': [0, 2, 4, 5, 7, 10], '13': [0, 2, 4, 5, 7, 9, 10],
  aug9: [0, 2, 4, 8, 10], alt: [0, 1, 3, 4, 6, 8, 10],
  m9: [0, 2, 3, 7, 10], m9b5: [0, 2, 3, 6, 10],
  m11: [0, 2, 3, 5, 7, 10], maj9: [0, 2, 4, 7, 11],
  maj11: [0, 2, 4, 5, 7, 11], maj13: [0, 2, 4, 5, 7, 9, 11],
  'maj7b5': [0, 4, 6, 11], 'maj7#5': [0, 4, 8, 11],
  mmaj9: [0, 2, 3, 7, 11], mmaj11: [0, 2, 3, 5, 7, 11],
  mmaj7b5: [0, 3, 6, 11], '13b5b9': [0, 1, 4, 6, 7, 9, 10],
  '13b9': [0, 1, 4, 7, 9, 10], '7b9#5': [0, 1, 4, 8, 10],
  'b13#9': [0, 3, 4, 7, 8, 10], 'b13b9': [0, 1, 4, 7, 8, 10],
};

function tuningNotes(tuning: string, selectedInstrument?: SongInstrument): { instrument: SongInstrument; notes: number[] } | null {
  const instrument = selectedInstrument ?? (/ukulele/i.test(tuning) ? 'ukulele' : 'guitar');
  const source = tuning.match(/\(([^)]*)\)/)?.[1] ?? tuning;
  const tokens = source.match(/[A-G](?:#|b)?/gi) ?? [];
  const notes = tokens.map((token) => NOTE[token[0]!.toUpperCase() + token.slice(1)]).filter((n) => n !== undefined);
  if (instrument === 'ukulele' && notes.length !== 4) return { instrument, notes: [7, 0, 4, 9] };
  if (instrument === 'ukulele' && notes.length === 4) return { instrument, notes };
  if (notes.length !== 6) return null;
  return { instrument, notes };
}

function generatedPositions(root: number, intervals: number[], tuning: number[], bass?: number): DbPosition[] {
  const tones = new Set(intervals.map((interval) => (root + interval) % 12));
  const choices = tuning.map((open) => [-1, ...Array.from({ length: 13 }, (_, fret) => fret).filter((fret) => tones.has((open + fret) % 12))]);
  const matches: { frets: number[]; score: number }[] = [];
  const current: number[] = [];
  const visit = (string: number) => {
    if (string === choices.length) {
      const sounding = current.filter((fret) => fret >= 0);
      if (sounding.length < Math.min(3, tuning.length)) return;
      const played = new Set(current.map((fret, index) => (fret < 0 ? -1 : (tuning[index]! + fret) % 12)));
      const missing = [...tones].filter((tone) => !played.has(tone)).length;
      const fretted = current.filter((fret) => fret > 0);
      const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
      if (span > 4) return;
      const lowest = current.find((fret) => fret >= 0);
      const bassPenalty = bass !== undefined && lowest !== undefined && (tuning[current.indexOf(lowest)]! + lowest) % 12 !== bass ? 4 : 0;
      const score = missing * 30 + span * 4 + fretted.reduce((sum, fret) => sum + fret, 0) + current.filter((fret) => fret < 0).length * 2 + bassPenalty;
      matches.push({ frets: [...current], score });
      return;
    }
    for (const fret of choices[string]!) {
      current.push(fret);
      visit(string + 1);
      current.pop();
    }
  };
  visit(0);
  matches.sort((a, b) => a.score - b.score);
  const unique = new Set<string>();
  return matches
    .filter(({ frets }) => {
      const key = frets.join(',');
      if (unique.has(key)) return false;
      unique.add(key);
      return true;
    })
    .slice(0, 5)
    .map(({ frets }) => {
      const positive = frets.filter((fret) => fret > 0);
      return { frets, fingers: frets.map(() => 0), baseFret: positive.length ? Math.max(1, Math.min(...positive)) : 1, barres: [] };
    });
}

export async function findVoicing(
  name: string,
  tuning = 'Standard (E A D G B E)',
  instrument?: SongInstrument,
): Promise<Voicing | null> {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(name.replace('♯', '#').replace('♭', 'b'));
  if (!m) return null;
  let rootName = m[1]! + m[2]!;
  let rawSuffix = m[3] ?? '';
  if (m[2] === 'b' && CHORD_INTERVALS[`b${rawSuffix}`]) {
    rootName = m[1]!;
    rawSuffix = `b${rawSuffix}`;
  }
  const key = DB_KEY[rootName];
  if (!key) return null;
  const parsedTuning = tuningNotes(tuning, instrument);
  const suffix = SUFFIX_ALIASES[rawSuffix] ?? rawSuffix;
  const bass = m[4];

  const standardTuning =
    parsedTuning?.instrument === 'ukulele'
      ? '7,0,4,9'
      : parsedTuning?.instrument === 'guitar'
        ? '4,9,2,7,11,4'
        : '';
  if (parsedTuning && parsedTuning.notes.join(',') !== standardTuning) {
    const root = NOTE[rootName];
    const intervals = CHORD_INTERVALS[suffix];
    if (root === undefined || !intervals) return null;
    const bassNote = bass ? NOTE[bass] : undefined;
    const positions = generatedPositions(root, intervals, parsedTuning.notes, bassNote);
    return positions.length ? { name, positions, strings: parsedTuning.notes.length } : null;
  }

  const resolvedInstrument = parsedTuning?.instrument ?? 'guitar';
  const db = await loadDb(resolvedInstrument);
  const list = db.chords[key];
  let found: DbChord | undefined;
  if (list) {
    if (bass && suffix === 'major') found = list.find((c) => c.suffix === `/${bass}`);
    if (bass && suffix === 'minor') found = list.find((c) => c.suffix === `m/${bass}`);
    found ??= list.find((c) => c.suffix === suffix);
  }
  if (!found) {
    const intervals = CHORD_INTERVALS[suffix];
    if (!intervals) return null;
    const root = NOTE[rootName];
    const bassNote = bass ? NOTE[bass] : undefined;
    const tuningNotes = parsedTuning?.notes ?? [4, 9, 2, 7, 11, 4];
    const positions = generatedPositions(root, intervals, tuningNotes, bassNote);
    return positions.length ? { name, positions, strings: tuningNotes.length } : null;
  }
  return { name, positions: found.positions, strings: resolvedInstrument === 'ukulele' ? 4 : 6 };
}

export interface DiagramColors {
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
}

/** Renders diagrams for `chords` into `container`. Click a diagram to cycle voicings. */
export async function renderDiagrams(
  container: HTMLElement,
  chords: string[],
  colors: DiagramColors,
  tuning?: string,
  instrument?: SongInstrument,
): Promise<void> {
  const { SVGuitarChord } = await import('svguitar');
  container.innerHTML = '';
  const voicings = await Promise.all(chords.map((c) => findVoicing(c, tuning, instrument)));

  chords.forEach((name, i) => {
    const v = voicings[i];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'diagram';
    card.setAttribute('aria-label', `Chord ${name}${v && v.positions.length > 1 ? ', click for next voicing' : ''}`);
    container.appendChild(card);

    if (!v || !v.positions.length) {
      card.classList.add('diagram--missing');
      card.innerHTML = `<span class="diagram-name">${esc(name)}</span><span class="diagram-na">no diagram</span>`;
      card.disabled = true;
      return;
    }

    let idx = 0;
    const draw = () => {
      const pos = v.positions[idx]!;
      card.innerHTML = '';
      const target = document.createElement('div');
      card.appendChild(target);
      const fingers: [number, number | 'x' | 0, string?][] = [];
      pos.frets.forEach((fret, s) => {
        const string = v.strings - s;
        if (fret === -1) fingers.push([string, 'x']);
        else if (fret === 0) fingers.push([string, 0]);
        else if (!pos.barres.includes(fret)) fingers.push([string, fret, pos.fingers[s] ? String(pos.fingers[s]) : undefined]);
      });
      const barres = pos.barres.map((fret) => {
        const strings = pos.frets.map((f, s) => (f === fret ? v.strings - s : null)).filter((s): s is number => s !== null);
        return { fret, fromString: Math.max(...strings), toString: Math.min(...strings), text: '1' };
      });
      new SVGuitarChord(target)
        .configure({
          strings: v.strings,
          frets: 4,
          position: pos.baseFret,
          title: name,
          titleFontSize: 56,
          titleBottomMargin: 6,
          fontFamily: 'JetBrains Mono Variable, ui-monospace, monospace',
          color: colors.ink,
          titleColor: colors.accent,
          stringColor: colors.muted,
          fretColor: colors.muted,
          fingerColor: colors.accent,
          fingerTextColor: colors.accentInk,
          fingerTextSize: 22,
          fretLabelColor: colors.muted,
          fingerSize: 0.7,
          strokeWidth: 2,
          nutWidth: 9,
          sidePadding: 0.2,
          fixedDiagramPosition: true,
          svgTitle: `${name} chord diagram`,
        })
        .chord({ fingers, barres })
        .draw();
      if (v.positions.length > 1) {
        const badge = document.createElement('span');
        badge.className = 'diagram-count';
        badge.textContent = `${idx + 1}/${v.positions.length}`;
        card.appendChild(badge);
      }
    };
    draw();
    if (v.positions.length > 1) {
      card.addEventListener('click', () => {
        idx = (idx + 1) % v.positions.length;
        draw();
      });
    } else {
      card.tabIndex = -1;
    }
  });
}
