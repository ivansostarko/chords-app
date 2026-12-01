import {
  CONTENT_FORMATS,
  DIFFICULTIES,
  STATUSES,
  type CategoryInput,
  type ContentFormat,
  type Difficulty,
  type PostInput,
  type PostStatus,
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
  category_id: number | null;
  content: string;
  content_format: ContentFormat;
  song_key: string;
  capo: number;
  tuning: string;
  tempo: number | null;
  difficulty: Difficulty;
  video_url: string;
  notes: string;
  tags: string;
  status: PostStatus;
  featured: number;
}

export function validatePost(input: PostInput): CleanPost {
  const e: Errors = {};
  const title = str(input?.title, 160, 'title', e, true);
  const slug = slugify(str(input?.slug, 80, 'slug', e) || `${title}${input?.artist ? ` ${input.artist}` : ''}`);
  if (!slug && !e.title) e.slug = 'Could not create a slug — use latin letters or digits';
  const artist = str(input?.artist, 120, 'artist', e);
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
  const notes = str(input?.notes, 5000, 'notes', e);
  const tags = normalizeTags(input?.tags).join(',');
  fail(e);

  return {
    title,
    slug,
    artist,
    category_id,
    content,
    content_format,
    song_key,
    capo,
    tuning,
    tempo,
    difficulty,
    video_url,
    notes,
    tags,
    status,
    featured: input?.featured ? 1 : 0,
  };
}
