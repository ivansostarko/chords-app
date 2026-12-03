import { describe, expect, it } from 'vitest';
import { parseRhythmPattern, strokeForBeat } from '../src/practice/rhythm';

describe('rhythm patterns', () => {
  it('parses valid down, up, muted, and rest strokes and repeats them', () => {
    const strokes = parseRhythmPattern('D - x U');
    expect(strokes).toEqual(['D', '-', 'x', 'U']);
    expect(strokeForBeat(strokes, 5)).toBe('D');
  });

  it('rejects unknown strokes and patterns longer than 32 beats', () => {
    expect(() => parseRhythmPattern('D Q')).toThrow('D, U, x, or -');
    expect(() => parseRhythmPattern(Array(33).fill('D').join(' '))).toThrow('32 strokes');
  });
});
