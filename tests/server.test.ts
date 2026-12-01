import { describe, expect, it } from 'vitest';
import { normalizeTags, slugify } from '../shared/slug';
import { HttpError } from '../server/http';
import { plainLyrics } from '../server/seo';
import { validateCategory, validatePost } from '../server/validate';

describe('slugify', () => {
  it('handles Croatian and other diacritics', () => {
    expect(slugify('Čudna Šuma – Đurđevac')).toBe('cudna-suma-durdevac');
    expect(slugify('  Rock & Roll!! ')).toBe('rock-and-roll');
    expect(slugify('Straße')).toBe('strasse');
  });
  it('normalises tag lists', () => {
    expect(normalizeTags('Rock, rock ,90s,, Folk Rock')).toEqual(['rock', '90s', 'folk-rock']);
  });
});

describe('validatePost', () => {
  it('fills defaults and builds a slug', () => {
    const p = validatePost({ title: 'Hello', artist: 'World' });
    expect(p).toMatchObject({ slug: 'hello-world', status: 'draft', capo: 0, content_format: 'chordpro', featured: 0 });
  });
  it('rejects bad values with field details', () => {
    try {
      validatePost({ title: '', capo: 20, song_key: 'H', video_url: 'http://x.com', tempo: 5, status: 'nope' as never });
      throw new Error('should fail');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect(Object.keys((e as HttpError).details!)).toEqual(
        expect.arrayContaining(['title', 'capo', 'song_key', 'video_url', 'tempo', 'status']),
      );
    }
  });
});

describe('validateCategory', () => {
  it('requires a hex colour', () => {
    expect(() => validateCategory({ name: 'X', color: 'red' })).toThrow(HttpError);
    expect(validateCategory({ name: 'Blues Rock' }).slug).toBe('blues-rock');
  });
});

describe('plainLyrics', () => {
  it('strips chords, directives and tab blocks', () => {
    const text = plainLyrics({
      content_format: 'chordpro',
      content: '{start_of_verse}\n[G]Hello [C]world\n{end_of_verse}\n{c: Repeat}\n{start_of_tab}\ne|--|\n{end_of_tab}',
    });
    expect(text).toBe('Hello world\n\n(Repeat)');
  });
});
