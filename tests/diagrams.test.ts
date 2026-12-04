import { describe, expect, it } from 'vitest';
import { findVoicing } from '../src/render/diagrams';

describe('chord diagrams', () => {
  it('uses the ukulele voicing database for four-string tuning', async () => {
    const voicing = await findVoicing('C', 'Ukulele (G C E A)');
    expect(voicing?.strings).toBe(4);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });

  it('uses the selected instrument even when the tuning label is not instrument-specific', async () => {
    const voicing = await findVoicing('C', 'Standard (E A D G B E)', 'ukulele');
    expect(voicing?.strings).toBe(4);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });

  it('generates voicings for a non-standard ukulele tuning', async () => {
    const voicing = await findVoicing('D', 'Ukulele (A D F# B)');
    expect(voicing?.strings).toBe(4);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });

  it('generates guitar voicings for alternate tunings', async () => {
    const voicing = await findVoicing('G', 'DADGAD (D A D G A D)');
    expect(voicing?.strings).toBe(6);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });

  it.each([
    'C7#9', 'C7b9', 'C7b5', 'C9', 'C11', 'C13', 'Cmaj9', 'Cmaj11', 'Cmaj13',
    'Cm6', 'Cm9', 'Cm11', 'Cmmaj7', 'Cmmaj9', 'Cadd9', 'C69', 'Calt', 'C7sg',
    'C/E', 'Cm/E', 'C5', 'C13b9', 'C13b5b9', 'C7b9#5', 'Cb13#9', 'Cb13b9', 'D2', 'Dsus2',
  ])('finds a voicing for %s', async (name) => {
    const voicing = await findVoicing(name);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });

  it('uses the same voicings for D2 and Dsus2', async () => {
    const [d2, dsus2] = await Promise.all([findVoicing('D2'), findVoicing('Dsus2')]);
    expect(d2?.positions).toEqual(dsus2?.positions);
  });

  it('generates extended chord voicings for alternate tunings', async () => {
    const voicing = await findVoicing('Cmaj9', 'DADGAD (D A D G A D)');
    expect(voicing?.strings).toBe(6);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });

  it('supports flat extension names from the ukulele chord database', async () => {
    const voicing = await findVoicing('Cb13#9', 'Ukulele (G C E A)');
    expect(voicing?.strings).toBe(4);
    expect(voicing?.positions.length).toBeGreaterThan(0);
  });
});
