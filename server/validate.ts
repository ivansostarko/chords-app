import {
  CONTENT_FORMATS,
  DIFFICULTIES,
  STATUSES,
  type AlbumInput,
  type ArtistInput,
  type CategoryInput,
  type ContentFormat,
  type Difficulty,
  type PostInput,
  type PostStatus,
  type SongInstrument,
  type TrackingSettings,
} from '../shared/types';
import { normalizeTags, slugify } from '../shared/slug';
import { HttpError } from './http';

type Errors = Record<string, string>;

function str(v: unknown, max: number, field: string, errors: Errors, required = false): string {
  if (v === undefined || v === null) {
    if (required) errors[field] = 'Required';
    return '';
  }
  if (typeof v !== 'string') {
    errors[field] = 'Must be a string';
    return '';
  }
  const s = v.trim();
  if (required && !s) errors[field] = 'Required';
  if (s.length > max) errors[field] = `Max ${max} characters`;
  return s;
}

function fail(errors: Errors): void {
  if (Object.keys(errors).length) throw new HttpError(422, 'Validation failed', errors);
}

export interface CleanCategory {
  name: string;
  slug: string;
  description: string;
  color: string;
  sort_order: number;
}

export function validateCategory(input: CategoryInput): CleanCategory {
  const e: Errors = {};
  const name = str(input?.name, 80, 'name', e, true);
  const slug = slugify(str(input?.slug, 80, 'slug', e) || name);
  if (!slug && !e.name) e.slug = 'Could not create a slug — use latin letters or digits';
  const description = str(input?.description, 500, 'description', e);
  const color = str(input?.color, 7, 'color', e) || '#f2a541';
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) e.color = 'Use a hex colour like #f2a541';
  const sort = Number(input?.sort_order ?? 0);
  if (!Number.isInteger(sort) || sort < -9999 || sort > 9999) e.sort_order = 'Integer between -9999 and 9999';
  fail(e);
  return { name, slug, description, color: color.toLowerCase(), sort_order: sort };
}

export interface CleanPost {
  title: string;
  slug: string;
  artist: string;
  artist_id: number | null;
  album_id: number | null;
  category_id: number | null;
  album_art_key: string;
  content: string;
  content_format: ContentFormat;
  instrument: SongInstrument;
  song_key: string;
  capo: number;
  tuning: string;
  tempo: number | null;
  rhythm: string;
  difficulty: Difficulty;
  video_url: string;
  notes: string;
  internal_notes: string;
  tags: string;
  status: PostStatus;
  featured: number;
}

export interface CleanAlbum {
  title: string;
  slug: string;
  artist_id: number;
  description: string;
  release_year: number | null;
  cover_art_key: string;
}

export function validateArtist(input: ArtistInput): { name: string; image_key?: string } {
  const errors: Errors = {};
  const name = str(input?.name, 120, 'name', errors, true);
  const image_key = input?.image_key === undefined ? undefined : str(input.image_key, 41, 'image_key', errors);
  if (
    image_key &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/.test(
      image_key,
    )
  ) {
    errors.image_key = 'Invalid artist image key';
  }
  fail(errors);
  return image_key === undefined ? { name } : { name, image_key };
}

export function validateAlbum(input: AlbumInput): CleanAlbum {
  const errors: Errors = {};
  const title = str(input?.title, 120, 'title', errors, true);
  const slug = slugify(str(input?.slug, 100, 'slug', errors) || title);
  if (!slug && !errors.title) errors.slug = 'Could not create a slug — use latin letters or digits';
  const artistId = Number(input?.artist_id);
  if (!Number.isInteger(artistId) || artistId <= 0) errors.artist_id = 'Choose a valid artist';
  const description = str(input?.description, 1000, 'description', errors);
  let releaseYear: number | null = null;
  if (input?.release_year !== undefined && input.release_year !== null && String(input.release_year) !== '') {
    releaseYear = Number(input.release_year);
    if (!Number.isInteger(releaseYear) || releaseYear < 1800 || releaseYear > 2100) errors.release_year = 'Use a year between 1800 and 2100';
  }
  const cover_art_key = str(input?.cover_art_key, 41, 'cover_art_key', errors);
  if (
    cover_art_key &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/.test(
      cover_art_key,
    )
  ) {
    errors.cover_art_key = 'Invalid cover image key';
  }
  fail(errors);
  return { title, slug, artist_id: artistId, description, release_year: releaseYear, cover_art_key };
}

export function validateTrackingSettings(input: TrackingSettings): TrackingSettings {
  const e: Errors = {};
  const google_analytics_id = str(input?.google_analytics_id, 24, 'google_analytics_id', e).toUpperCase();
  if (google_analytics_id && !/^G-[A-Z0-9]{4,20}$/.test(google_analytics_id)) {
    e.google_analytics_id = 'Use a GA4 measurement ID such as G-ABC123DEF4';
  }
  const microsoft_clarity_id = str(input?.microsoft_clarity_id, 32, 'microsoft_clarity_id', e);
  if (microsoft_clarity_id && !/^[a-zA-Z0-9]{6,32}$/.test(microsoft_clarity_id)) {
    e.microsoft_clarity_id = 'Use the alphanumeric project ID from Microsoft Clarity';
  }
  fail(e);
  return { google_analytics_id, microsoft_clarity_id };
}

export function validateSongRating(input: unknown): { rating: number; voter_id: string } {
  const errors: Errors = {};
  const value = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {};
  const rating = value.rating;
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    errors.rating = 'Must be a whole number from 1 to 5';
  }
  const voter_id = str(value.voter_id, 36, 'voter_id', errors, true);
  if (voter_id && !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(voter_id)) {
    errors.voter_id = 'Must be a valid browser identifier';
  }
  fail(errors);
  return { rating: rating as number, voter_id };
}

export function validateSongComment(input: unknown): { nickname: string; content: string } {
  const errors: Errors = {};
  const value = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {};
  const nickname = str(value.nickname, 40, 'nickname', errors, true);
  const content = str(value.content, 2000, 'content', errors, true);
  fail(errors);
  return { nickname, content };
}

export function validatePost(input: PostInput): CleanPost {
  const e: Errors = {};
  const title = str(input?.title, 160, 'title', e, true);
  const slug = slugify(str(input?.slug, 80, 'slug', e) || `${title}${input?.artist ? ` ${input.artist}` : ''}`);
  if (!slug && !e.title) e.slug = 'Could not create a slug — use latin letters or digits';
  const artist = str(input?.artist, 120, 'artist', e);
  let artist_id: number | null = null;
  if (input?.artist_id !== undefined && input.artist_id !== null && String(input.artist_id) !== '') {
    artist_id = Number(input.artist_id);
    if (!Number.isInteger(artist_id) || artist_id <= 0) e.artist_id = 'Choose a valid artist';
  }
  let album_id: number | null = null;
  if (input?.album_id !== undefined && input.album_id !== null && String(input.album_id) !== '') {
    album_id = Number(input.album_id);
    if (!Number.isInteger(album_id) || album_id <= 0) e.album_id = 'Choose a valid album';
    if (!artist_id) e.album_id = 'Choose an artist before assigning an album';
  }
  const album_art_key = str(input?.album_art_key, 41, 'album_art_key', e);
  if (
    album_art_key &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/.test(
      album_art_key,
    )
  ) {
    e.album_art_key = 'Invalid album art key';
  }
  const content = typeof input?.content === 'string' ? input.content.replace(/\r\n/g, '\n') : '';
  if (content.length > 200_000) e.content = 'Max 200 000 characters';

  const content_format = (input?.content_format ?? 'chordpro') as ContentFormat;
  if (!CONTENT_FORMATS.includes(content_format)) e.content_format = `One of ${CONTENT_FORMATS.join(', ')}`;
  const difficulty = (input?.difficulty ?? 'beginner') as Difficulty;
  if (!DIFFICULTIES.includes(difficulty)) e.difficulty = `One of ${DIFFICULTIES.join(', ')}`;
  const status = (input?.status ?? 'draft') as PostStatus;
  if (!STATUSES.includes(status)) e.status = `One of ${STATUSES.join(', ')}`;

  const song_key = str(input?.song_key, 8, 'song_key', e);
  if (song_key && !/^[A-G][#b]?m?$/.test(song_key)) e.song_key = 'Use a key like G, F#m, Bb';

  const capo = Number(input?.capo ?? 0);
  if (!Number.isInteger(capo) || capo < 0 || capo > 12) e.capo = 'Integer 0–12';

  let tempo: number | null = null;
  if (input?.tempo !== undefined && input?.tempo !== null && String(input.tempo) !== '') {
    tempo = Number(input.tempo);
    if (!Number.isInteger(tempo) || tempo < 20 || tempo > 400) e.tempo = 'Integer 20–400';
  }

  let category_id: number | null = null;
  if (input?.category_id !== undefined && input?.category_id !== null && String(input.category_id) !== '') {
    category_id = Number(input.category_id);
    if (!Number.isInteger(category_id) || category_id <= 0) e.category_id = 'Invalid category';
  }

  const video_url = str(input?.video_url, 300, 'video_url', e);
  if (video_url) {
    try {
      const u = new URL(video_url);
      if (u.protocol !== 'https:') e.video_url = 'Must be an https:// URL';
    } catch {
      e.video_url = 'Invalid URL';
    }
  }

  const tuning = str(input?.tuning, 80, 'tuning', e) || 'Standard (E A D G B E)';
  const rawInstrument: unknown = input?.instrument;
  let instrument: SongInstrument = /ukulele/i.test(tuning) ? 'ukulele' : 'guitar';
  if (rawInstrument !== undefined && rawInstrument !== null && rawInstrument !== '') {
    if (rawInstrument === 'guitar' || rawInstrument === 'ukulele') instrument = rawInstrument;
    else e.instrument = 'Choose guitar or ukulele';
  }
  const notes = str(input?.notes, 5000, 'notes', e);
  const rawRhythm = str(input?.rhythm, 100, 'rhythm', e);
  const rhythm = rawRhythm ? rawRhythm.split(/\s+/).join(' ') : '';
  if (rhythm) {
    const strokes = rhythm.split(' ');
    if (strokes.length > 32 || strokes.some((stroke) => !['D', 'U', 'x', '-'].includes(stroke))) {
      e.rhythm = 'Use up to 32 strokes: D, U, x, or -';
    }
  }
  const internal_notes = str(input?.internal_notes, 5000, 'internal_notes', e);
  const tags = normalizeTags(input?.tags).join(',');
  fail(e);

  return {
    title,
    slug,
    artist,
    artist_id,
    album_id,
    category_id,
    album_art_key,
    content,
    content_format,
    instrument,
    song_key,
    capo,
    tuning,
    tempo,
    rhythm,
    difficulty,
    video_url,
    notes,
    internal_notes,
    tags,
    status,
    featured: input?.featured ? 1 : 0,
  };
}
