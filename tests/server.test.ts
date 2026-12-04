import { describe, expect, it } from 'vitest';
import { normalizeTags, slugify } from '../shared/slug';
import { HttpError } from '../server/http';
import { plainLyrics } from '../server/seo';
import {
  validateAlbum,
  validateArtist,
  validateCategory,
  validatePost,
  validateSongComment,
  validateSongRating,
  validateTrackingSettings,
} from '../server/validate';
import { toFts5Query } from '../shared/search';

describe('slugify', () => {
  it('handles Croatian and other diacritics', () => {
    expect(slugify('Čudna Šuma – Đurđevac')).toBe('cudna-suma-durdevac');
    expect(slugify('  Rock & Roll!! ')).toBe('rock-and-roll');
    expect(slugify('Straße')).toBe('strasse');
  });

  describe('toFts5Query', () => {
    it('creates safe prefix terms and ignores punctuation', () => {
      expect(toFts5Query('  guitars & Lyrics! ')).toBe('"guitars"* AND "Lyrics"*');
      expect(toFts5Query('***')).toBe('');
      expect(toFts5Query('one two three four five six seven eight nine ten eleven twelve thirteen').split(' AND ')).toHaveLength(12);
    });
  });
  it('normalises tag lists', () => {
    expect(normalizeTags('Rock, rock ,90s,, Folk Rock')).toEqual(['rock', '90s', 'folk-rock']);
  });
});

describe('validatePost', () => {
  it('fills defaults and builds a slug', () => {
    const p = validatePost({ title: 'Hello', artist: 'World' });
    expect(p).toMatchObject({
      slug: 'hello-world',
      status: 'draft',
      capo: 0,
      content_format: 'chordpro',
      featured: 0,
      instrument: 'guitar',
      rhythm: '',
    });
    expect(p.internal_notes).toBe('');
  });
  it('validates private internal notes independently from public song notes', () => {
    expect(validatePost({ title: 'Song', notes: 'Public note', internal_notes: 'Private note' })).toMatchObject({
      notes: 'Public note',
      internal_notes: 'Private note',
    });
    expect(() => validatePost({ title: 'Song', internal_notes: 'x'.repeat(5001) })).toThrow(HttpError);
  });
  it('normalizes and validates song strumming patterns', () => {
    expect(validatePost({ title: 'Song', rhythm: '  D   - U x  ' }).rhythm).toBe('D - U x');
    expect(() => validatePost({ title: 'Song', rhythm: 'D X U' })).toThrow(HttpError);
    expect(() => validatePost({ title: 'Song', rhythm: Array(33).fill('D').join(' ') })).toThrow(HttpError);
  });
  it('infers ukulele for legacy tuning strings and validates explicit instrument choices', () => {
    expect(validatePost({ title: 'Ukulele tune', tuning: 'Ukulele (G C E A)' }).instrument).toBe('ukulele');
    expect(validatePost({ title: 'Ukulele tune', instrument: 'ukulele' }).instrument).toBe('ukulele');
    expect(() => validatePost({ title: 'Invalid instrument', instrument: 'banjo' as never })).toThrow(HttpError);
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

describe('album relationships', () => {
  it('validates artist names and generates album slugs', () => {
    expect(validateArtist({ name: 'The Example Band' })).toEqual({ name: 'The Example Band' });
    expect(validateArtist({ name: 'The Example Band', image_key: '550e8400-e29b-41d4-a716-446655440000.webp' })).toEqual({
      name: 'The Example Band',
      image_key: '550e8400-e29b-41d4-a716-446655440000.webp',
    });
    expect(validateAlbum({ title: 'Live & Loud', artist_id: 3, release_year: 2020 })).toMatchObject({
      slug: 'live-and-loud',
      artist_id: 3,
      release_year: 2020,
      cover_art_key: '',
    });
  });

  it('rejects invalid artist references, years, and cover keys', () => {
    expect(() => validateAlbum({ title: 'Album', artist_id: 0, release_year: 1700, cover_art_key: 'cover.jpg' })).toThrow(HttpError);
    expect(() => validateArtist({ name: 'Band', image_key: 'not-an-image-key' })).toThrow(HttpError);
  });

  it('accepts explicit artist and album references for a song', () => {
    expect(validatePost({ title: 'Track', artist: 'Band', artist_id: 2, album_id: 7 })).toMatchObject({
      artist: 'Band',
      artist_id: 2,
      album_id: 7,
    });
    expect(() => validatePost({ title: 'Track', album_id: 7 })).toThrow(HttpError);
  });
});

describe('validateTrackingSettings', () => {
  it('accepts provider IDs and normalizes the GA measurement ID', () => {
    expect(validateTrackingSettings({ google_analytics_id: 'g-abc123def4', microsoft_clarity_id: 'abc123def' })).toEqual({
      google_analytics_id: 'G-ABC123DEF4',
      microsoft_clarity_id: 'abc123def',
    });
  });

  it('rejects pasted tracking scripts', () => {
    expect(() => validateTrackingSettings({
      google_analytics_id: '<script>track()</script>',
      microsoft_clarity_id: '',
    })).toThrow(HttpError);
  });
});

describe('song feedback validation', () => {
  it('accepts ratings from 1 to 5 and bounded comments', () => {
    expect(validateSongRating({
      rating: 5,
      voter_id: '7f4e3a18-462d-4fc6-9c18-46aa96de7f20',
    })).toEqual({ rating: 5, voter_id: '7f4e3a18-462d-4fc6-9c18-46aa96de7f20' });
    expect(validateSongComment({ nickname: '  Alex ', content: '  Great arrangement! ' })).toEqual({
      nickname: 'Alex',
      content: 'Great arrangement!',
    });
  });

  it('rejects invalid stars, identifiers, empty comments, and oversized fields', () => {
    expect(() => validateSongRating({ rating: 6, voter_id: 'not-a-uuid' })).toThrow(HttpError);
    expect(() => validateSongComment({ nickname: ' ', content: 'Hello' })).toThrow(HttpError);
    expect(() => validateSongComment({ nickname: 'A'.repeat(41), content: 'B'.repeat(2001) })).toThrow(HttpError);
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
