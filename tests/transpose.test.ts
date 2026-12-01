import { describe, expect, it } from 'vitest';
import { semitonesBetween, transposeChord, transposeKey } from '../src/render/transpose';

describe('transposeKey', () => {
  it('uses conventional spellings', () => {
    expect(transposeKey('G', 2)).toBe('A');
    expect(transposeKey('F', 5)).toBe('Bb');
    expect(transposeKey('C', 1)).toBe('Db');
    expect(transposeKey('E', 2)).toBe('F#');
    expect(transposeKey('Am', 5)).toBe('Dm');
    expect(transposeKey('Em', 2)).toBe('F#m');
    expect(transposeKey('G', -12)).toBe('G');
  });
});

describe('transposeChord', () => {
  it('transposes root, suffix and bass', () => {
    expect(transposeChord('D/F#', 2, 'A')).toBe('E/G#');
    expect(transposeChord('Am7', 2, 'A')).toBe('Bm7');
    expect(transposeChord('C7', 5, 'Bb')).toBe('F7');
    expect(transposeChord('Bbmaj7', 2, 'C')).toBe('Cmaj7');
  });
  it('spells flats in flat keys', () => {
    expect(transposeChord('G', 3, 'Bb')).toBe('Bb');
    expect(transposeChord('D', 1, 'Eb')).toBe('Eb');
  });
  it('keeps accidental style when no key is known', () => {
    expect(transposeChord('Bb', 1)).toBe('B');
    expect(transposeChord('Eb', 2)).toBe('F');
    expect(transposeChord('Ab', 1)).toBe('A');
    expect(transposeChord('C', 1)).toBe('C#');
    expect(transposeChord('Db', 1)).toBe('D');
    expect(transposeChord('Bb', 3)).toBe('Db');
  });
  it('leaves non-chords and zero shifts alone', () => {
    expect(transposeChord('N.C.', 3)).toBe('N.C.');
    expect(transposeChord('G', 0)).toBe('G');
    expect(transposeChord('(G)', 2, 'A')).toBe('(A)');
  });
});

describe('semitonesBetween', () => {
  it('measures upward distance', () => {
    expect(semitonesBetween('G', 'A')).toBe(2);
    expect(semitonesBetween('A', 'G')).toBe(10);
    expect(semitonesBetween('Em', 'Gm')).toBe(3);
  });
});
