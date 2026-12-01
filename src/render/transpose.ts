/**
 * Key-aware chord transposition. ChordSheetJS' built-in transpose spells
 * keys like "A#" / "E#7"; this picks sharps or flats from the target key.
 * Pure functions — unit tested in tests/transpose.test.ts.
 */
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOTE_INDEX: Record<string, number> = {
  C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};
/** Major keys conventionally written with flats (and their relative minors). */
const FLAT_MAJOR = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db']); // F# preferred over Gb
const FLAT_MINOR = new Set(['Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

const CHORD_RE = /^([A-G])([#b♯♭]?)([^/]*)(?:\/([A-G])([#b♯♭]?))?$/;

function normAcc(a: string | undefined): string {
  return a === '♯' ? '#' : a === '♭' ? 'b' : (a ?? '');
}

export function noteIndex(note: string): number | undefined {
  return NOTE_INDEX[note];
}

export function transposeNote(note: string, semitones: number, preferFlats: boolean): string {
  const idx = NOTE_INDEX[note];
  if (idx === undefined) return note;
  const n = (((idx + semitones) % 12) + 12) % 12;
  return (preferFlats ? FLATS : SHARPS)[n]!;
}

/** Transposes a key like "G", "F#m", "Bb". Returns '' for empty input. */
export function transposeKey(key: string, semitones: number): string {
  const m = /^([A-G][#b]?)(m?)$/.exec(key.trim());
  if (!m) return key;
  const minor = m[2] === 'm';
  // Try sharps first, fall back to flats if the result is a flat-key.
  const sharp = transposeNote(m[1]!, semitones, false) + (minor ? 'm' : '');
  const flat = transposeNote(m[1]!, semitones, true) + (minor ? 'm' : '');
  if (minor) return FLAT_MINOR.has(flat) ? flat : sharp;
  return FLAT_MAJOR.has(flat) ? flat : sharp;
}

export function keyPrefersFlats(key: string): boolean {
  return FLAT_MAJOR.has(key) || FLAT_MINOR.has(key);
}

/**
 * Transposes a chord symbol. `targetKey` (already transposed) decides spelling;
 * without a key we keep the accidental style of the original chord.
 */
export function transposeChord(chord: string, semitones: number, targetKey = ''): string {
  if (!semitones) return chord;
  // Support decorations like "(G)" or "G*" by transposing the core token.
  const wrapped = /^(\(?)(.*?)(\)?\*?)$/.exec(chord.trim());
  const [, pre = '', core = chord, post = ''] = wrapped ?? [];
  const m = CHORD_RE.exec(core);
  if (!m) return chord;
  const root = m[1]! + normAcc(m[2]);
  const flats = targetKey ? keyPrefersFlats(targetKey) : normAcc(m[2]) === 'b';
  let out = transposeNote(root, semitones, flats) + m[3];
  if (m[4]) out += '/' + transposeNote(m[4] + normAcc(m[5]), semitones, flats);
  return pre + out + post;
}

/** Semitone distance from one key to another (0–11). */
export function semitonesBetween(from: string, to: string): number {
  const a = NOTE_INDEX[from.replace(/m$/, '')];
  const b = NOTE_INDEX[to.replace(/m$/, '')];
  if (a === undefined || b === undefined) return 0;
  return (((b - a) % 12) + 12) % 12;
}
