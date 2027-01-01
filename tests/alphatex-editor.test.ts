import { describe, expect, it } from 'vitest';
import { exporter, importer } from '@coderline/alphatab';
import {
  alphaTexTabEventCount,
  appendAlphaTexTrack,
  extractAlphaTexLyrics,
  hasTabsOnlyAlphaTex,
  initialTabGrid,
  parseAlphaTexTracks,
  parseAlphaTexTab,
  removeAlphaTexTrack,
  replaceAlphaTexBlockSource,
  replaceAlphaTexTrackSource,
  renameAlphaTexTrack,
  renameAlphaTexBlock,
  setAlphaTexStaffMode,
  tabGridToAlphaTex,
  upsertAlphaTexBlockByLabel,
  upsertAlphaTexBlock,
} from '../src/render/alphatex-editor';

describe('alphaTex visual editor', () => {
  it('parses note events and chords into a tablature grid', () => {
    const beats = parseAlphaTexTab(':8 0.6 (0.3 2.2) r | :4 3.1', 6);
    expect(beats.slice(0, 4)).toEqual([
      { duration: 8, frets: ['', '', '', '', '', '0'] },
      { duration: 8, frets: ['', '2', '0', '', '', ''] },
      { duration: 8, frets: ['', '', '', '', '', ''] },
      { duration: 4, frets: ['3', '', '', '', '', ''] },
    ]);
  });

  it('converts grid entries into playable alphaTex for each instrument', () => {
    const guitar = initialTabGrid();
    guitar[0]!.frets[0] = '0';
    guitar[1]!.frets[1] = '2';
    expect(tabGridToAlphaTex(guitar, 'guitar', false, 100)).toContain(
      '\\tempo 100\n.\n\\track "Guitar"\n\\staff {score tabs}\n\\tuning (E4 B3 G3 D3 A2 E2)\n:4 0.1 :4 2.2',
    );
    const guitarScore = importer.ScoreLoader.loadAlphaTex(tabGridToAlphaTex(guitar, 'guitar', false, 100));
    const guitarProBytes = new exporter.Gp7Exporter().export(guitarScore);
    expect(guitarProBytes).toBeInstanceOf(Uint8Array);
    expect(guitarProBytes.byteLength).toBeGreaterThan(0);

    const ukulele = initialTabGrid(undefined, 'ukulele');
    ukulele[0]!.frets[0] = '3';
    expect(tabGridToAlphaTex(ukulele, 'ukulele', true, null)).toContain(
      '\\track "Ukulele"\n\\staff {tabs}\n\\tuning (A4 E4 C4 G4)\n:4 3.1',
    );
    expect(() => importer.ScoreLoader.loadAlphaTex(tabGridToAlphaTex(ukulele, 'ukulele', true, null))).not.toThrow();
  });

  it('writes and reads alphaTex lyrics aligned to notes', () => {
    const beats = initialTabGrid();
    beats[0]!.frets[0] = '0';
    const alphaTex = tabGridToAlphaTex(beats, 'guitar', false, null, 'Hello "world"');
    expect(alphaTex).toContain('\\lyrics "Hello \\"world\\""');
    expect(extractAlphaTexLyrics(alphaTex)).toBe('Hello "world"');
    expect(extractAlphaTexLyrics('.\n\\lyrics 0 "First verse"\n:4 0.1')).toBe('First verse');
    expect(extractAlphaTexLyrics('.\n:4 0.1')).toBe('');
  });

  it('rejects empty or invalid fret grids', () => {
    expect(() => tabGridToAlphaTex(initialTabGrid(), 'guitar', false, null)).toThrow('Enter at least one fret');
    const beats = initialTabGrid();
    beats[0]!.frets[0] = '3';
    const invalidFret = initialTabGrid();
    invalidFret[0]!.frets[0] = '37';
    expect(() => tabGridToAlphaTex(invalidFret, 'guitar', false, null)).toThrow('Enter a fret from 0 to 36');
    expect(() => tabGridToAlphaTex(initialTabGrid(), 'guitar', false, 401)).toThrow('Tempo must be a whole number');
    expect(() => tabGridToAlphaTex(beats, 'guitar', false, null, '', {
      mode: 'fretboard',
      tuning: '',
    })).toThrow('6 tuning notes');
    expect(() => tabGridToAlphaTex(beats, 'guitar', false, null, '', {
      mode: 'fretboard',
      timeSignature: '4/3',
    })).toThrow('valid time signature');
  });

  it('serializes pitched notes, rests, common note effects, ties, and meter-aware bars', () => {
    const beats = initialTabGrid();
    beats[0]!.pitch = 'C4 E4 G4';
    beats[0]!.effect = 'hammer';
    beats[1]!.pitch = 'D4';
    beats[1]!.tie = true;
    beats[2]!.rest = true;
    beats[3]!.pitch = 'F#3';
    beats[3]!.effect = 'bend';
    const alphaTex = tabGridToAlphaTex(beats.slice(0, 4), 'guitar', false, 100, '', {
      mode: 'pitched',
      trackName: 'Lead Piano',
      timeSignature: '3/4',
    });

    expect(alphaTex).toContain('\\tempo 100\n\\ts (3 4)\n.\n\\track "Lead Piano"');
    expect(alphaTex).toContain('\\staff {score}');
    expect(alphaTex).toContain(':4 (C4{h} E4{h} G4{h}) :4 D4{t} :4 r | :4 F#3{b (0 4)}');
    expect(() => importer.ScoreLoader.loadAlphaTex(alphaTex)).not.toThrow();
  });

  it('creates a percussion track and keeps its notes outside track metadata', () => {
    const beats = initialTabGrid();
    beats[0]!.articulation = 'KickHit';
    beats[1]!.articulation = 'SnareHit';
    const alphaTex = tabGridToAlphaTex(beats.slice(0, 2), 'guitar', false, null, '', {
      mode: 'percussion',
      trackName: 'Drums',
    });
    const track = parseAlphaTexTracks(alphaTex)[0]!;

    expect(alphaTex).toContain('\\track ("Drums" "Drums") { instrument percussion }');
    expect(alphaTex).toContain('\\articulation defaults\n:4 KickHit :4 SnareHit');
    expect(alphaTex.slice(track.bodyStart, track.bodyEnd)).toContain('\\staff {score}');
    expect(() => importer.ScoreLoader.loadAlphaTex(alphaTex)).not.toThrow();
  });

  it('counts visual tablature events and updates a score block by its label', () => {
    expect(alphaTexTabEventCount(':4 0.1 (2.2 3.3) r |')).toBe(3);
    const effectedTab = ':4 3.3{b (0 4)} 4.3{t} r |';
    expect(alphaTexTabEventCount(effectedTab)).toBe(3);
    expect(parseAlphaTexTab(effectedTab, 6).slice(0, 3)).toEqual([
      { duration: 4, frets: ['', '', '3', '', '', ''] },
      { duration: 4, frets: ['', '', '4', '', '', ''] },
      { duration: 4, frets: ['', '', '', '', '', ''] },
    ]);
    const original = '{start_of_alphatex: Lead}\nold\n{end_of_alphatex}\n{start_of_alphatex: Drums}\nkit\n{end_of_alphatex}';
    const updated = upsertAlphaTexBlockByLabel(original, 'new lead', 'Lead');
    expect(updated).toContain('{start_of_alphatex: Lead}\nnew lead\n{end_of_alphatex}');
    expect(updated).toContain('{start_of_alphatex: Drums}\nkit\n{end_of_alphatex}');
  });

  it('updates alphaTex blocks to tablature-only mode without changing surrounding lyrics', () => {
    const content = '[G]Verse\n{start_of_alphatex: Riff}\n\\staff {score tabs}\n:4 0.1\n{end_of_alphatex}\n[C]Outro';
    const tabsOnly = setAlphaTexStaffMode(content, true);
    expect(tabsOnly).toContain('[G]Verse\n{start_of_alphatex: Riff}\n\\staff {tabs}\n:4 0.1\n{end_of_alphatex}\n[C]Outro');
    expect(hasTabsOnlyAlphaTex(tabsOnly)).toBe(true);
    expect(hasTabsOnlyAlphaTex(setAlphaTexStaffMode(tabsOnly, false))).toBe(false);
    expect(setAlphaTexStaffMode('{start_of_alphatex}\n:4 0.1\n{end_of_alphatex}', true)).toContain('\\staff {tabs}');
  });

  it('replaces an existing alphaTex block or appends one while preserving other content', () => {
    expect(upsertAlphaTexBlock('[G]Verse\n\n[C]Outro', '.\n\\staff {tabs}', 'Edited')).toContain(
      '[G]Verse\n\n[C]Outro\n\n{start_of_alphatex: Edited}',
    );
    expect(upsertAlphaTexBlock('{start_of_alphatex: Old}\nold\n{end_of_alphatex}', 'new', 'New')).toBe(
      '{start_of_alphatex: New}\nnew\n{end_of_alphatex}',
    );
  });

  it('updates only the selected instrument alphaTex block', () => {
    const content = [
      '{start_of_alphatex: Guitar: Intro}',
      '\\tuning (E4 B3 G3 D3 A2 E2)',
      'guitar-notes',
      '{end_of_alphatex}',
      '{start_of_alphatex: Ukulele: Intro}',
      '\\tuning (A4 E4 C4 G4)',
      'uke-notes',
      '{end_of_alphatex}',
    ].join('\n');

    const updated = upsertAlphaTexBlock(content, '\\tuning (A4 E4 C4 G4)\nnew-uke-notes', 'Riff', 'ukulele');
    expect(updated).toContain('guitar-notes');
    expect(updated).toContain('{start_of_alphatex: Ukulele: Riff}\n\\tuning (A4 E4 C4 G4)\nnew-uke-notes');
    expect(setAlphaTexStaffMode(updated, true, 'ukulele')).toContain('Guitar: Intro');
    expect(setAlphaTexStaffMode(updated, true, 'ukulele')).toContain(
      'Ukulele: Riff}\n\\staff {tabs}\n\\tuning (A4 E4 C4 G4)\nnew-uke-notes',
    );
  });

  it('renames the selected tab label without changing its alphaTex body', () => {
    const content = [
      '{start_of_alphatex: Imported}',
      '\\track ("Lead Guitar" "s.guit.") {',
      '\\staff {tabs}',
      ':4 0.1',
      '}',
      '{end_of_alphatex}',
    ].join('\n');

    const renamed = renameAlphaTexBlock(content, 'New label', 'guitar');
    expect(renamed).toContain('{start_of_alphatex: Guitar: New label}');
    expect(renamed).toContain('\\track ("Lead Guitar" "s.guit.") {\n\\staff {tabs}\n:4 0.1\n}');
  });

  it('preserves imported multi-track alphaTex when adding an editable instrument tab', () => {
    const imported = [
      '{start_of_alphatex: Imported score}',
      '\\track ("Lead Guitar" "s.guit.") { :4 0.1 }',
      '\\track ("Bass" "s.bass.") { :4 0.1 }',
      '{end_of_alphatex}',
    ].join('\n');

    const updated = upsertAlphaTexBlock(imported, '\\track "Guitar"\n:4 1.1', 'Editable tab', 'guitar');

    expect(updated).toContain(imported);
    expect(updated).toContain('{start_of_alphatex: Guitar: Editable tab}');
    expect(updated.match(/\\track\b/gi)).toHaveLength(3);
  });

  it('manages named tracks in both Guitar Pro and plain alphaTex syntax', () => {
    const source = [
      '\\lyrics "literal \\\\track text"',
      '\\title "Song"',
      '.',
      '\\track ("Lead Guitar" "s.guit.") {',
      '\\staff {tabs}',
      ':4 0.1',
      '}',
      '\\track "Bass"',
      '\\staff {tabs}',
      ':4 2.1',
    ].join('\n');

    expect(parseAlphaTexTracks(source).map((track) => track.name)).toEqual(['Lead Guitar', 'Bass']);
    expect(renameAlphaTexTrack(source, 0, 'Lead "A"')).toContain('\\track ("Lead \\"A\\"" "s.guit.") {');
    const editedLead = replaceAlphaTexTrackSource(source, 0, '\n\\staff {tabs}\n:4 3.1\n');
    expect(editedLead).toContain('\\track ("Lead Guitar" "s.guit.") {\n\\staff {tabs}\n:4 3.1\n}');
    expect(parseAlphaTexTracks(editedLead).map((track) => track.name)).toEqual(['Lead Guitar', 'Bass']);
    const editedBass = replaceAlphaTexTrackSource(source, 1, '\\staff {tabs}\n:4 5.1');
    expect(editedBass).toContain('\\track "Bass"\n\\staff {tabs}\n:4 5.1');

    const withoutLead = removeAlphaTexTrack(source, 0);
    expect(withoutLead).toContain('\\title "Song"');
    expect(withoutLead).not.toContain('Lead Guitar');
    expect(parseAlphaTexTracks(withoutLead).map((track) => track.name)).toEqual(['Bass']);
    expect(parseAlphaTexTracks(removeAlphaTexTrack(source, 1)).map((track) => track.name)).toEqual(['Lead Guitar']);
  });

  it('adds instrument-tuned tracks and replaces only the selected alphaTex block', () => {
    const content = [
      '[G]Verse',
      '{start_of_alphatex: Imported}',
      '\\track "Lead"',
      ':4 0.1',
      '{end_of_alphatex}',
      '{start_of_alphatex: Outro}',
      '\\track "Outro"',
      ':4 2.1',
      '{end_of_alphatex}',
    ].join('\n');
    const firstBlock = '\\track "Lead"\n:4 0.1';
    const appended = appendAlphaTexTrack(firstBlock, 'Ukulele', 'ukulele');
    expect(appended).toContain('\\tuning (A4 E4 C4 G4)');
    expect(appended).toContain(':4 r');

    const updated = replaceAlphaTexBlockSource(content, 0, appended);
    expect(updated).toContain('{start_of_alphatex: Imported}\n\\track "Lead"');
    expect(updated).toContain('\\track "Ukulele"');
    expect(updated).toContain('{start_of_alphatex: Outro}\n\\track "Outro"');
    expect(parseAlphaTexTracks(updated.split('{start_of_alphatex: Outro}')[0]!).map((track) => track.name))
      .toEqual(['Lead', 'Ukulele']);
  });
});
