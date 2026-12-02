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
});
