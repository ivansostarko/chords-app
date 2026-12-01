/**
 * Guitar chord diagrams: looks up voicings in @tombatossals/chords-db and draws them with SVGuitar.
 * The chord database (~230 KB) is lazy-loaded the first time diagrams are shown.
 */
import { esc } from '../ui/dom';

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

let dbPromise: Promise<GuitarDb> | null = null;
function loadDb(): Promise<GuitarDb> {
  dbPromise ??= import('@tombatossals/chords-db/lib/guitar.json').then((m) => (m.default ?? m) as unknown as GuitarDb);
  return dbPromise;
}

const DB_KEY: Record<string, string> = {
  C: 'C', 'B#': 'C', 'C#': 'Csharp', Db: 'Csharp', D: 'D', 'D#': 'Eb', Eb: 'Eb', E: 'E', Fb: 'E',
  F: 'F', 'E#': 'F', 'F#': 'Fsharp', Gb: 'Fsharp', G: 'G', 'G#': 'Ab', Ab: 'Ab', A: 'A',
  'A#': 'Bb', Bb: 'Bb', B: 'B', Cb: 'B',
};

const SUFFIX_ALIASES: Record<string, string> = {
  '': 'major', M: 'major', maj: 'major',
  m: 'minor', min: 'minor', '-': 'minor',
  M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', ma7: 'maj7',
  min7: 'm7', '-7': 'm7',
  sus: 'sus4', '°': 'dim', o: 'dim', '°7': 'dim7', o7: 'dim7',
  '+': 'aug', ø: 'm7b5', 'ø7': 'm7b5', 'm7-5': 'm7b5',
  '7sus': '7sus4', add2: 'add9', madd2: 'madd9', '6/9': '69', mmaj7: 'mmaj7', mM7: 'mmaj7',
  '5': 'major', // power chords: show the full major shape as the closest helpful voicing
};

export interface Voicing {
  name: string;
  positions: DbPosition[];
}

export async function findVoicing(name: string): Promise<Voicing | null> {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(name.replace('♯', '#').replace('♭', 'b'));
  if (!m) return null;
  const key = DB_KEY[m[1]! + m[2]!];
  if (!key) return null;
  const db = await loadDb();
  const list = db.chords[key];
  if (!list) return null;
  const rawSuffix = m[3] ?? '';
  const suffix = SUFFIX_ALIASES[rawSuffix] ?? rawSuffix;
  const bass = m[4];

  let found: DbChord | undefined;
  if (bass && suffix === 'major') found = list.find((c) => c.suffix === `/${bass}`);
  if (bass && suffix === 'minor') found = list.find((c) => c.suffix === `m/${bass}`);
  found ??= list.find((c) => c.suffix === suffix);
  if (!found) return null;
  return { name, positions: found.positions };
}

export interface DiagramColors {
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
}

/** Renders diagrams for `chords` into `container`. Click a diagram to cycle voicings. */
export async function renderDiagrams(container: HTMLElement, chords: string[], colors: DiagramColors): Promise<void> {
  const { SVGuitarChord } = await import('svguitar');
  container.innerHTML = '';
  const voicings = await Promise.all(chords.map((c) => findVoicing(c)));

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
        const string = 6 - s; // db index 0 = low E; svguitar string 1 = high e
        if (fret === -1) fingers.push([string, 'x']);
        else if (fret === 0) fingers.push([string, 0]);
        else if (!pos.barres.includes(fret)) fingers.push([string, fret, pos.fingers[s] ? String(pos.fingers[s]) : undefined]);
      });
      const barres = pos.barres.map((fret) => {
        const strings = pos.frets.map((f, s) => (f === fret ? 6 - s : null)).filter((s): s is number => s !== null);
        return { fret, fromString: Math.max(...strings), toString: Math.min(...strings), text: '1' };
      });
      new SVGuitarChord(target)
        .configure({
          strings: 6,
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
