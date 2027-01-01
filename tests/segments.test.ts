import { describe, expect, it } from 'vitest';
import { alphaTexInstrument, alphaTexTrackCount, splitSegments } from '../src/render/segments';

describe('splitSegments', () => {
  it('returns one text segment for plain ChordPro', () => {
    expect(splitSegments('[G]Hello [C]world')).toEqual([{ type: 'text', source: '[G]Hello [C]world' }]);
  });

  it('extracts ASCII tab blocks with labels (long and short directives)', () => {
    const segs = splitSegments('[G]A\n{start_of_tab: Intro}\ne|--0--|\n{end_of_tab}\n[C]B\n{sot}\nB|--1--|\n{eot}');
    expect(segs.map((s) => s.type)).toEqual(['text', 'tab', 'text', 'tab']);
    expect(segs[1]).toEqual({ type: 'tab', label: 'Intro', source: 'e|--0--|' });
    expect(segs[3]).toMatchObject({ type: 'tab', label: '' });
  });

  it('extracts alphaTex blocks', () => {
    const segs = splitSegments('{start_of_alphatex: Riff}\n\\title "x"\n.\n:4 0.6 |\n{end_of_alphatex}');
    expect(segs).toEqual([{ type: 'alphatex', label: 'Riff', source: '\\title "x"\n.\n:4 0.6 |' }]);
  });

  it('extracts labeled and shorthand intro blocks', () => {
    expect(splitSegments('{start_of_intro: Opening}\n[G]First phrase\n{end_of_intro}\n{soi}\n[C]Second phrase\n{eoi}')).toEqual([
      { type: 'intro', label: 'Opening', source: '[G]First phrase' },
      { type: 'intro', label: '', source: '[C]Second phrase' },
    ]);
  });

  it('is forgiving about unterminated blocks and CRLF', () => {
    const segs = splitSegments('{start_of_tab}\r\ne|--|\r\n');
    expect(segs).toEqual([{ type: 'tab', label: '', source: 'e|--|' }]);
  });

  it('does not end an alphaTex block on {end_of_tab}', () => {
    const segs = splitSegments('{start_of_alphatex}\n{end_of_tab}\n{end_of_alphatex}');
    expect(segs).toEqual([{ type: 'alphatex', label: '', source: '{end_of_tab}' }]);
  });

  it('identifies instrument-specific alphaTex blocks from their label, track, or tuning', () => {
    expect(alphaTexInstrument(':4 0.1', 'Ukulele: Intro')).toBe('ukulele');
    expect(alphaTexInstrument('\\track "Ukulele"\n:4 0.1', 'Intro')).toBe('ukulele');
    expect(alphaTexInstrument('\\track ("Lead Guitar" "s.guit.") { :4 0.1 }', 'Intro')).toBe('guitar');
    expect(alphaTexInstrument('\\tuning (A4 E4 C4 G4)\n:4 0.1', 'Intro')).toBe('ukulele');
    expect(alphaTexInstrument(':4 0.1', 'Intro', 'ukulele')).toBe('ukulele');
    expect(alphaTexTrackCount('\\track "Guitar"\n:4 0.1\n\\track "Bass"\n:4 0.1')).toBe(2);
    expect(alphaTexTrackCount('\\lyrics "literal \\\\track text"\n\\track "Bass"')).toBe(1);
  });
});
