export interface RhythmPattern {
  name: string;
  strokes: string[];
}

export const RHYTHM_PATTERNS: RhythmPattern[] = [
  { name: 'Straight downstrokes', strokes: ['D', 'D', 'D', 'D'] },
  { name: 'Down-up', strokes: ['D', 'U', 'D', 'U'] },
  { name: 'Pop strum', strokes: ['D', '-', 'D', 'U', '-', 'U'] },
  { name: 'Muted groove', strokes: ['D', 'x', 'U', 'D', 'x', 'U', 'D', 'U'] },
];

export function parseRhythmPattern(value: string): string[] {
  const strokes = value.trim().split(/\s+/);
  if (!strokes.length || strokes.length > 32 || strokes.some((stroke) => !['D', 'U', 'x', '-'].includes(stroke))) {
    throw new Error('Rhythm patterns use up to 32 strokes: D, U, x, or -.');
  }
  return strokes;
}

export function strokeForBeat(pattern: string[], beat: number): string {
  return pattern[(beat - 1) % pattern.length] ?? '-';
}
