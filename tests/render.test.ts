import { describe, expect, it } from 'vitest';
import { renderSheet } from '../src/render/chordsheet';

describe('renderSheet', () => {
  it('escapes HTML in lyrics', () => {
    const r = renderSheet('[Am]La <img src=x onerror=alert(1)> & co', 'chordpro', 0, '');
    expect(r.html).not.toContain('<img');
    expect(r.html).toContain('&lt;img');
  });
  it('transposes and collects unique chords', () => {
    const r = renderSheet('[G]a [D/F#]b [G]c', 'chordpro', 2, 'A');
    expect(r.chords).toEqual(['A', 'E/G#']);
  });
  it('renders tab and alphaTex placeholders', () => {
    const r = renderSheet('{sot: Riff}\ne|-0-|\n{eot}\n{start_of_alphatex}\n:4 0.6\n{end_of_alphatex}', 'chordpro', 0, '');
    expect(r.html).toContain('class="ascii-tab"');
    expect(r.html).toContain('data-alphatex-index="0"');
  });
  it('marks alphaTex blocks with their instrument for song-page switching', () => {
    const content = '{start_of_alphatex: Ukulele: Riff}\n:4 0.1\n{end_of_alphatex}';
    const rendered = renderSheet(content, 'chordpro', 0, '').html;
    expect(rendered).toContain('data-alphatex-instrument="ukulele"');
    expect(rendered).toContain('<figcaption>Riff</figcaption>');
  });
  it('renders intro blocks in the selected song format', () => {
    const r = renderSheet('{start_of_intro: Opening}\n[G]First phrase\n{end_of_intro}\n[C]Verse', 'chordpro', 0, '');
    expect(r.html).toContain('<section class="song-intro"><h2>Opening</h2>');
    expect(r.html).toContain('class="chord">G</div>');
    expect(r.html).toContain('class="chord">C</div>');
    expect(r.chords).toEqual(['G', 'C']);
  });
  it('renders refren markers as a verse and collects its chords', () => {
    const refren = renderSheet('{start_of_refren}\n[G]Refren\n{end_of_refren}', 'chordpro', 0, '');
    const verse = renderSheet('{start_of_verse}\n[G]Refren\n{end_of_verse}', 'chordpro', 0, '');
    const shorthand = renderSheet('{sor}\n[C]Refren\n{eor}', 'chordpro', 0, '');
    const labeled = renderSheet('{start_of_refren: Refren}\n[G]Text\n{end_of_refren}', 'chordpro', 0, '');
    const labeledVerse = renderSheet('{start_of_verse: Refren}\n[G]Text\n{end_of_verse}', 'chordpro', 0, '');
    expect(refren.html).toBe(verse.html);
    expect(labeled.html).toBe(labeledVerse.html);
    expect(labeled.html).toContain('Refren');
    expect(refren.html).toContain('paragraph verse');
    expect(refren.chords).toEqual(['G']);
    expect(shorthand.chords).toEqual(['C']);
    expect(shorthand.html).not.toContain('chorus');
    expect(shorthand.html).not.toContain('paragraph chorus');
  });
  it('supports chords-over-words input', () => {
    const r = renderSheet('G       C\nHello world', 'chords_over_words', 0, '');
    expect(r.chords).toEqual(['G', 'C']);
  });
  it('renders ChordPro sync markers as metronome-highlightable sections', () => {
    const r = renderSheet('{sync: 1}\n[G]First bar\n{sync: 3}\n[D]Third bar', 'chordpro', 0, '');
    expect(r.html).toContain('class="sync-cue" data-sync-beat="1"');
    expect(r.html).toContain('class="sync-cue" data-sync-beat="3"');
    expect(r.chords).toEqual(['G', 'D']);
  });
});
