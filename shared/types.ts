// Types shared by the frontend (src/) and Pages Functions (functions/, server/).

export type ContentFormat = 'chordpro' | 'chords_over_words' | 'ultimate_guitar';
export type Difficulty = 'beginner' | 'intermediate' | 'advanced';
export type PostStatus = 'draft' | 'published';
export type SongInstrument = 'guitar' | 'ukulele';

export const CONTENT_FORMATS: ContentFormat[] = ['chordpro', 'chords_over_words', 'ultimate_guitar'];
export const DIFFICULTIES: Difficulty[] = ['beginner', 'intermediate', 'advanced'];
export const STATUSES: PostStatus[] = ['draft', 'published'];

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  color: string;
  sort_order: number;
  post_count?: number;
  created_at: string;
  updated_at: string;
}

export interface PostSummary {
  id: number;
  title: string;
  slug: string;
  artist: string;
  artist_id: number | null;
  album_id: number | null;
  album_title: string | null;
  album_slug: string | null;
  album_cover_key: string | null;
  category_id: number | null;
  category_name: string | null;
  category_slug: string | null;
  category_color: string | null;
  album_art_key: string;
  instrument: SongInstrument;
  song_key: string;
  capo: number;
  difficulty: Difficulty;
  tags: string[];
  status: PostStatus;
  featured: boolean;
  views: number;
  published_at: string | null;
  updated_at: string;
}

export interface Post extends PostSummary {
  content: string;
  content_format: ContentFormat;
  tuning: string;
  tempo: number | null;
  rhythm: string;
  video_url: string;
  notes: string;
  internal_notes?: string;
  created_at: string;
}

export interface SongRatingSummary {
  average: number;
  count: number;
}

export interface SongComment {
  id: number;
  nickname: string;
  content: string;
  created_at: string;
}

export interface SongFeedback {
  rating: SongRatingSummary;
  comments: SongComment[];
  comment_count: number;
}

/** Payload accepted by POST/PUT /api/admin/posts */
export interface PostInput {
  title: string;
  slug?: string;
  artist?: string;
  artist_id?: number | null;
  album_id?: number | null;
  category_id?: number | null;
  album_art_key?: string;
  content?: string;
  content_format?: ContentFormat;
  instrument?: SongInstrument;
  song_key?: string;
  capo?: number;
  tuning?: string;
  tempo?: number | null;
  rhythm?: string;
  difficulty?: Difficulty;
  video_url?: string;
  notes?: string;
  internal_notes?: string;
  tags?: string[] | string;
  status?: PostStatus;
  featured?: boolean;
}

export interface CategoryInput {
  name: string;
  slug?: string;
  description?: string;
  color?: string;
  sort_order?: number;
}

export interface PostRevision {
  id: number;
  created_at: string;
  snapshot: PostInput;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SiteInfo {
  name: string;
  description: string;
  url: string;
  google_analytics_id: string;
  microsoft_clarity_id: string;
  turnstile_site_key: string;
}

export interface TrackingSettings {
  google_analytics_id: string;
  microsoft_clarity_id: string;
}

export interface ArtistSummary {
  id: number;
  artist: string;
  image_key: string;
  latest_song_image_key: string | null;
  count: number;
  album_count: number;
}

export interface ArtistInput {
  name: string;
  image_key?: string;
}

export interface AlbumSummary {
  id: number;
  title: string;
  slug: string;
  artist_id: number;
  artist: string;
  description: string;
  release_year: number | null;
  cover_art_key: string;
  song_count: number;
}

export interface Album extends AlbumSummary {
  songs: PostSummary[];
}

export interface AlbumInput {
  title: string;
  slug?: string;
  artist_id: number;
  description?: string;
  release_year?: number | null;
  cover_art_key?: string;
}

export interface BackupSummary {
  id: string;
  created_at: string;
  size: number;
}

export interface ApiError {
  error: string;
  details?: Record<string, string>;
}
