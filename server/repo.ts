import type {
  Album,
  AlbumSummary,
  Category,
  Paginated,
  Post,
  PostInput,
  PostRevision,
  PostSummary,
  SongComment,
  SongInstrument,
  SongRatingSummary,
  TrackingSettings,
} from '../shared/types';
import { toFts5Query } from '../shared/search';
import { HttpError } from './http';
import type { CleanAlbum, CleanCategory, CleanPost } from './validate';

// ── Row mapping ───────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;

const SUMMARY_COLUMNS = `
  p.id, p.title, p.slug, p.artist, p.artist_id, p.album_id, a.title AS album_title, a.slug AS album_slug,
  a.cover_art_key AS album_cover_key, p.category_id, p.song_key, p.capo, p.difficulty,
  p.tags, p.status, p.featured, p.views, p.published_at, p.updated_at, p.album_art_key, p.instrument,
  c.name AS category_name, c.slug AS category_slug, c.color AS category_color`;

const FULL_COLUMNS = `${SUMMARY_COLUMNS},
  p.content, p.content_format, p.tuning, p.tempo, p.rhythm, p.video_url, p.notes, p.created_at`;
const ADMIN_FULL_COLUMNS = `${FULL_COLUMNS}, p.internal_notes`;
const POSTS_JOIN = `FROM posts p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN albums a ON a.id = p.album_id`;

function toSummary(r: Row): PostSummary {
  return {
    id: r.id as number,
    title: r.title as string,
    slug: r.slug as string,
    artist: r.artist as string,
    artist_id: (r.artist_id as number | null) ?? null,
    album_id: (r.album_id as number | null) ?? null,
    album_title: (r.album_title as string | null) ?? null,
    album_slug: (r.album_slug as string | null) ?? null,
    album_cover_key: (r.album_cover_key as string | null) ?? null,
    category_id: (r.category_id as number | null) ?? null,
    category_name: (r.category_name as string | null) ?? null,
    category_slug: (r.category_slug as string | null) ?? null,
    category_color: (r.category_color as string | null) ?? null,
    album_art_key: (r.album_art_key as string | null) ?? '',
    instrument: r.instrument as PostSummary['instrument'],
    song_key: r.song_key as string,
    capo: r.capo as number,
    difficulty: r.difficulty as PostSummary['difficulty'],
    tags: r.tags ? String(r.tags).split(',').filter(Boolean) : [],
    status: r.status as PostSummary['status'],
    featured: Boolean(r.featured),
    views: r.views as number,
    published_at: (r.published_at as string | null) ?? null,
    updated_at: r.updated_at as string,
  };
}

function toPost(r: Row): Post {
  return {
    ...toSummary(r),
    content: r.content as string,
    content_format: r.content_format as Post['content_format'],
    tuning: r.tuning as string,
    tempo: (r.tempo as number | null) ?? null,
    rhythm: (r.rhythm as string | null) ?? '',
    video_url: r.video_url as string,
    notes: r.notes as string,
    ...(typeof r.internal_notes === 'string' ? { internal_notes: r.internal_notes } : {}),
    created_at: r.created_at as string,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

const now = () => new Date().toISOString();

// ── Categories ────────────────────────────────────────────────────────────────
export async function listCategories(db: D1Database, opts: { publishedCountsOnly: boolean }): Promise<Category[]> {
  const countFilter = opts.publishedCountsOnly ? "AND p.status = 'published'" : '';
  const { results } = await db
    .prepare(
      `SELECT c.*, COUNT(p.id) AS post_count
       FROM categories c LEFT JOIN posts p ON p.category_id = c.id ${countFilter}
       GROUP BY c.id ORDER BY c.sort_order, c.name COLLATE NOCASE`,
    )
    .all<Category>();
  return results;
}

export async function getCategoryBySlug(db: D1Database, slug: string): Promise<Category | null> {
  return db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id AND p.status = 'published') AS post_count
       FROM categories c WHERE c.slug = ?`,
    )
    .bind(slug)
    .first<Category>();
}

export async function createCategory(db: D1Database, c: CleanCategory): Promise<Category> {
  try {
    const row = await db
      .prepare('INSERT INTO categories (name, slug, description, color, sort_order) VALUES (?, ?, ?, ?, ?) RETURNING *')
      .bind(c.name, c.slug, c.description, c.color, c.sort_order)
      .first<Category>();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Slug already in use', { slug: 'Already used by another category' });
    throw err;
  }
}

export async function updateCategory(db: D1Database, id: number, c: CleanCategory): Promise<Category> {
  try {
    const row = await db
      .prepare(
        `UPDATE categories SET name = ?, slug = ?, description = ?, color = ?, sort_order = ?, updated_at = ?
         WHERE id = ? RETURNING *`,
      )
      .bind(c.name, c.slug, c.description, c.color, c.sort_order, now(), id)
      .first<Category>();
    if (!row) throw new HttpError(404, 'Category not found');
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Slug already in use', { slug: 'Already used by another category' });
    throw err;
  }
}

export async function deleteCategory(db: D1Database, id: number): Promise<void> {
  // D1 enforces foreign keys, but be explicit so behaviour never depends on PRAGMAs.
  const [, del] = await db.batch([
    db.prepare('UPDATE posts SET category_id = NULL WHERE category_id = ?').bind(id),
    db.prepare('DELETE FROM categories WHERE id = ?').bind(id),
  ]);
  if (!del?.meta.changes) throw new HttpError(404, 'Category not found');
}

// ── Posts ─────────────────────────────────────────────────────────────────────
export interface PostQuery {
  status?: 'published' | 'draft' | 'all';
  categorySlug?: string;
  categoryId?: number | 'none';
  tag?: string;
  artist?: string;
  instrument?: SongInstrument;
  q?: string;
  featured?: boolean;
  sort?:
    | 'recent'
    | 'updated'
    | 'updated_asc'
    | 'title'
    | 'title_desc'
    | 'artist'
    | 'artist_desc'
    | 'status'
    | 'status_desc'
    | 'popular'
    | 'popular_asc';
  page: number;
  pageSize: number;
}

const SORTS: Record<NonNullable<PostQuery['sort']>, string> = {
  recent: 'COALESCE(p.published_at, p.created_at) DESC, p.id DESC',
  updated: 'p.updated_at DESC, p.id DESC',
  updated_asc: 'p.updated_at ASC, p.id ASC',
  title: 'p.title COLLATE NOCASE ASC, p.id ASC',
  title_desc: 'p.title COLLATE NOCASE DESC, p.id DESC',
  artist: 'p.artist COLLATE NOCASE ASC, p.title COLLATE NOCASE ASC, p.id ASC',
  artist_desc: 'p.artist COLLATE NOCASE DESC, p.title COLLATE NOCASE DESC, p.id DESC',
  status: "CASE WHEN p.status = 'published' THEN 0 ELSE 1 END ASC, p.title COLLATE NOCASE ASC, p.id ASC",
  status_desc: "CASE WHEN p.status = 'draft' THEN 0 ELSE 1 END ASC, p.title COLLATE NOCASE ASC, p.id ASC",
  popular: 'p.views DESC, p.id DESC',
  popular_asc: 'p.views ASC, p.id ASC',
};

function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listPosts(db: D1Database, q: PostQuery): Promise<Paginated<PostSummary>> {
  const where: string[] = [];
  const params: unknown[] = [];
  const status = q.status ?? 'published';
  if (status !== 'all') {
    where.push('p.status = ?');
    params.push(status);
  }
  if (q.categorySlug) {
    where.push('c.slug = ?');
    params.push(q.categorySlug);
  }
  if (q.categoryId === 'none') where.push('p.category_id IS NULL');
  else if (q.categoryId) {
    where.push('p.category_id = ?');
    params.push(q.categoryId);
  }
  if (q.tag) {
    where.push("(',' || p.tags || ',') LIKE ? ESCAPE '\\'");
    params.push(`%,${likeEscape(q.tag)},%`);
  }
  if (q.artist) {
    where.push('p.artist = ? COLLATE NOCASE');
    params.push(q.artist);
  }
  if (q.instrument) {
    where.push('p.instrument = ?');
    params.push(q.instrument);
  }
  if (q.featured) where.push('p.featured = 1');
  if (q.q) {
    const ftsQuery = toFts5Query(q.q);
    if (ftsQuery) {
      where.push('p.id IN (SELECT rowid FROM posts_fts WHERE posts_fts MATCH ?)');
      params.push(ftsQuery);
    } else {
      where.push('0');
    }
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = POSTS_JOIN;
  const order = SORTS[q.sort ?? 'recent'] ?? SORTS.recent;
  const offset = (q.page - 1) * q.pageSize;

  const [countRes, rowsRes] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS total ${from} ${whereSql}`).bind(...params),
    db.prepare(`SELECT ${SUMMARY_COLUMNS} ${from} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...params, q.pageSize, offset),
  ]);
  const total = ((countRes?.results?.[0] as Row | undefined)?.total as number) ?? 0;
  return {
    items: ((rowsRes?.results ?? []) as Row[]).map(toSummary),
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

export async function getPostBySlug(db: D1Database, slug: string, publishedOnly = true): Promise<Post | null> {
  const row = await db
    .prepare(
      `SELECT ${FULL_COLUMNS} ${POSTS_JOIN}
       WHERE p.slug = ? ${publishedOnly ? "AND p.status = 'published'" : ''}`,
    )
    .bind(slug)
    .first<Row>();
  return row ? toPost(row) : null;
}

export async function getSongFeedback(db: D1Database, postId: number): Promise<{
  rating: SongRatingSummary;
  comments: SongComment[];
  comment_count: number;
}> {
  const [ratingResult, commentResult, commentCountResult] = await db.batch([
    db
      .prepare('SELECT ROUND(COALESCE(AVG(rating), 0), 1) AS average, COUNT(*) AS count FROM song_ratings WHERE post_id = ?')
      .bind(postId),
    db
      .prepare('SELECT id, nickname, content, created_at FROM song_comments WHERE post_id = ? ORDER BY created_at DESC, id DESC LIMIT 50')
      .bind(postId),
    db.prepare('SELECT COUNT(*) AS count FROM song_comments WHERE post_id = ?').bind(postId),
  ]);
  const rating = ratingResult?.results?.[0] as SongRatingSummary | undefined;
  const commentCount = commentCountResult?.results?.[0] as { count: number } | undefined;
  return {
    rating: rating ?? { average: 0, count: 0 },
    comments: (commentResult?.results ?? []) as SongComment[],
    comment_count: commentCount?.count ?? 0,
  };
}

export async function saveSongRating(
  db: D1Database,
  postId: number,
  voterId: string,
  rating: number,
): Promise<SongRatingSummary> {
  await db
    .prepare(
      `INSERT INTO song_ratings (post_id, voter_id, rating) VALUES (?, ?, ?)
       ON CONFLICT(post_id, voter_id) DO UPDATE SET rating = excluded.rating, updated_at = ?`,
    )
    .bind(postId, voterId, rating, now())
    .run();
  const row = await db
    .prepare('SELECT ROUND(COALESCE(AVG(rating), 0), 1) AS average, COUNT(*) AS count FROM song_ratings WHERE post_id = ?')
    .bind(postId)
    .first<SongRatingSummary>();
  return row ?? { average: 0, count: 0 };
}

export async function createSongComment(
  db: D1Database,
  postId: number,
  nickname: string,
  content: string,
): Promise<SongComment> {
  const row = await db
    .prepare('INSERT INTO song_comments (post_id, nickname, content) VALUES (?, ?, ?) RETURNING id, nickname, content, created_at')
    .bind(postId, nickname, content)
    .first<SongComment>();
  if (!row) throw new Error('Could not create song comment');
  return row;
}

export async function listSongComments(
  db: D1Database,
  postId: number,
  page: number,
  pageSize: number,
): Promise<Paginated<SongComment>> {
  const offset = (page - 1) * pageSize;
  const [postResult, countResult, commentsResult] = await db.batch([
    db.prepare('SELECT id FROM posts WHERE id = ?').bind(postId),
    db.prepare('SELECT COUNT(*) AS total FROM song_comments WHERE post_id = ?').bind(postId),
    db
      .prepare(
        'SELECT id, nickname, content, created_at FROM song_comments WHERE post_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
      )
      .bind(postId, pageSize, offset),
  ]);
  if (!postResult?.results?.length) throw new HttpError(404, 'Post not found');
  const total = ((countResult?.results?.[0] as { total: number } | undefined)?.total) ?? 0;
  return {
    items: (commentsResult?.results ?? []) as SongComment[],
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function updateSongComment(
  db: D1Database,
  postId: number,
  commentId: number,
  nickname: string,
  content: string,
): Promise<SongComment> {
  const row = await db
    .prepare(
      'UPDATE song_comments SET nickname = ?, content = ? WHERE post_id = ? AND id = ? RETURNING id, nickname, content, created_at',
    )
    .bind(nickname, content, postId, commentId)
    .first<SongComment>();
  if (!row) throw new HttpError(404, 'Comment not found');
  return row;
}

export async function deleteSongComment(db: D1Database, postId: number, commentId: number): Promise<void> {
  const result = await db.prepare('DELETE FROM song_comments WHERE post_id = ? AND id = ?').bind(postId, commentId).run();
  if (!result.meta.changes) throw new HttpError(404, 'Comment not found');
}

export async function consumeFeedbackRateLimit(
  db: D1Database,
  ipHash: string,
  action: 'rating' | 'comment',
  nowSeconds: number,
  windowSeconds: number,
  maxRequests: number,
): Promise<boolean> {
  const windowStart = nowSeconds - (nowSeconds % windowSeconds);
  const [, result] = await db.batch([
    db.prepare('DELETE FROM feedback_rate_limits WHERE window_start < ?').bind(nowSeconds - 86_400),
    db
      .prepare(
        `INSERT INTO feedback_rate_limits (ip_hash, action, window_start, count) VALUES (?, ?, ?, 1)
         ON CONFLICT(ip_hash, action, window_start) DO UPDATE SET count = count + 1
         WHERE count < ?`,
      )
      .bind(ipHash, action, windowStart, maxRequests),
  ]);
  return (result?.meta.changes ?? 0) > 0;
}

export async function getPostById(db: D1Database, id: number): Promise<Post | null> {
  const row = await db
    .prepare(`SELECT ${ADMIN_FULL_COLUMNS} ${POSTS_JOIN} WHERE p.id = ?`)
    .bind(id)
    .first<Row>();
  return row ? toPost(row) : null;
}

async function assertCategoryExists(db: D1Database, id: number | null): Promise<void> {
  if (id === null) return;
  const row = await db.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(422, 'Validation failed', { category_id: 'Category does not exist' });
}

async function resolvePostRelations(
  db: D1Database,
  post: CleanPost,
): Promise<{ artist: string; artistId: number | null; albumId: number | null }> {
  let artist = post.artist;
  let artistId = post.artist_id;
  if (artistId !== null) {
    const row = await db.prepare('SELECT name FROM artists WHERE id = ?').bind(artistId).first<{ name: string }>();
    if (!row) throw new HttpError(422, 'Validation failed', { artist_id: 'Artist does not exist' });
    artist = row.name;
  } else if (artist) {
    await db.prepare('INSERT INTO artists (name) VALUES (?) ON CONFLICT(name) DO NOTHING').bind(artist).run();
    const row = await db.prepare('SELECT id, name FROM artists WHERE name = ? COLLATE NOCASE').bind(artist).first<{ id: number; name: string }>();
    artistId = row?.id ?? null;
    artist = row?.name ?? artist;
  }

  if (post.album_id !== null) {
    const album = await db.prepare('SELECT artist_id FROM albums WHERE id = ?').bind(post.album_id).first<{ artist_id: number }>();
    if (!album) throw new HttpError(422, 'Validation failed', { album_id: 'Album does not exist' });
    if (album.artist_id !== artistId) {
      throw new HttpError(422, 'Validation failed', { album_id: 'Choose an album by the selected artist' });
    }
  }
  return { artist, artistId, albumId: post.album_id };
}

export async function createPost(db: D1Database, p: CleanPost): Promise<Post> {
  await assertCategoryExists(db, p.category_id);
  const relations = await resolvePostRelations(db, p);
  const publishedAt = p.status === 'published' ? now() : null;
  try {
    const row = await db
      .prepare(
        `INSERT INTO posts (title, slug, artist, artist_id, album_id, category_id, album_art_key, content, content_format, song_key,
           capo, tuning, instrument, tempo, rhythm, difficulty, video_url, notes, internal_notes, tags, status, featured, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        p.title, p.slug, relations.artist, relations.artistId, relations.albumId, p.category_id, p.album_art_key, p.content,
        p.content_format, p.song_key, p.capo, p.tuning, p.instrument, p.tempo, p.rhythm, p.difficulty, p.video_url, p.notes,
        p.internal_notes, p.tags,
        p.status, p.featured, publishedAt,
      )
      .first<{ id: number }>();
    return (await getPostById(db, row!.id))!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Slug already in use', { slug: 'Already used by another post' });
    throw err;
  }
}

export async function updatePost(db: D1Database, id: number, p: CleanPost): Promise<Post> {
  await assertCategoryExists(db, p.category_id);
  const relations = await resolvePostRelations(db, p);
  try {
    const [history, res] = await db.batch([
      db
        .prepare(
          `INSERT INTO post_revisions (post_id, snapshot)
           SELECT id, json_object(
             'title', title, 'slug', slug, 'artist', artist, 'artist_id', artist_id, 'album_id', album_id,
             'category_id', category_id, 'album_art_key', album_art_key,
             'content', content, 'content_format', content_format, 'song_key', song_key, 'capo', capo, 'tuning', tuning,
             'instrument', instrument,
             'tempo', tempo, 'rhythm', rhythm, 'difficulty', difficulty, 'video_url', video_url, 'notes', notes,
             'internal_notes', internal_notes, 'tags', tags,
             'status', status, 'featured', featured
           ) FROM posts WHERE id = ?`,
        )
        .bind(id),
      db.prepare(
        `UPDATE posts SET title = ?, slug = ?, artist = ?, artist_id = ?, album_id = ?, category_id = ?, album_art_key = ?,
           content = ?, content_format = ?, song_key = ?, capo = ?, tuning = ?, instrument = ?, tempo = ?, rhythm = ?, difficulty = ?, video_url = ?, notes = ?,
           internal_notes = ?, tags = ?, status = ?, featured = ?,
           published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END,
           updated_at = ?
         WHERE id = ?`,
      ).bind(
        p.title, p.slug, relations.artist, relations.artistId, relations.albumId, p.category_id, p.album_art_key, p.content,
        p.content_format, p.song_key, p.capo, p.tuning, p.instrument, p.tempo, p.rhythm, p.difficulty, p.video_url, p.notes,
        p.internal_notes, p.tags,
        p.status, p.featured, p.status, now(), now(), id,
      ),
    ]);
    if (!res.meta.changes) throw new HttpError(404, 'Post not found');
    if (!history.meta.changes) throw new HttpError(404, 'Post not found');
    return (await getPostById(db, id))!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Slug already in use', { slug: 'Already used by another post' });
    throw err;
  }
}

export async function deletePost(db: D1Database, id: number): Promise<void> {
  const res = await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
  if (!res.meta.changes) throw new HttpError(404, 'Post not found');
}

export async function incrementViews(db: D1Database, id: number): Promise<void> {
  await db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').bind(id).run();
}

export async function listTags(db: D1Database): Promise<{ tag: string; count: number }[]> {
  const { results } = await db.prepare("SELECT tags FROM posts WHERE status = 'published' AND tags != ''").all<{ tags: string }>();
  const counts = new Map<string, number>();
  for (const r of results) for (const t of r.tags.split(',')) if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export async function listArtists(db: D1Database, includeDrafts = false): Promise<
  { id: number; artist: string; image_key: string; latest_song_image_key: string | null; count: number; album_count: number }[]
> {
  const publishedFilter = includeDrafts ? '' : "AND p.status = 'published'";
  const having = includeDrafts ? '' : 'HAVING COUNT(p.id) > 0';
  const { results } = await db
    .prepare(
      `SELECT a.id, a.name AS artist, a.image_key,
       (SELECT COALESCE(NULLIF(song.album_art_key, ''), album.cover_art_key)
        FROM posts song LEFT JOIN albums album ON album.id = song.album_id
        WHERE song.artist_id = a.id AND song.status = 'published'
          AND COALESCE(NULLIF(song.album_art_key, ''), NULLIF(album.cover_art_key, '')) IS NOT NULL
        ORDER BY song.published_at DESC, song.id DESC LIMIT 1) AS latest_song_image_key,
       COUNT(DISTINCT p.id) AS count, COUNT(DISTINCT al.id) AS album_count FROM artists a
       LEFT JOIN posts p ON p.artist_id = a.id ${publishedFilter}
       LEFT JOIN albums al ON al.artist_id = a.id
       GROUP BY a.id ${having} ORDER BY a.name COLLATE NOCASE`,
    )
    .all<{ id: number; artist: string; image_key: string; latest_song_image_key: string | null; count: number; album_count: number }>();
  return results;
}

export async function createArtist(
  db: D1Database,
  name: string,
  imageKey: string,
): Promise<{ id: number; name: string; image_key: string }> {
  try {
    const row = await db
      .prepare('INSERT INTO artists (name, image_key) VALUES (?, ?) RETURNING id, name, image_key')
      .bind(name, imageKey)
      .first<{ id: number; name: string; image_key: string }>();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Artist already exists', { name: 'Already used by another artist' });
    throw err;
  }
}

export async function updateArtist(
  db: D1Database,
  id: number,
  name: string,
  imageKey: string | undefined,
): Promise<{ id: number; name: string; image_key: string }> {
  const updatedAt = now();
  try {
    const [updated] = await db.batch([
      db.prepare('UPDATE artists SET name = ?, image_key = COALESCE(?, image_key), updated_at = ? WHERE id = ? RETURNING id, name, image_key')
        .bind(name, imageKey ?? null, updatedAt, id),
      db.prepare('UPDATE posts SET artist = ?, updated_at = ? WHERE artist_id = ?').bind(name, updatedAt, id),
    ]);
    const row = updated?.results?.[0] as { id: number; name: string; image_key: string } | undefined;
    if (!row) throw new HttpError(404, 'Artist not found');
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Artist already exists', { name: 'Already used by another artist' });
    throw err;
  }
}

export async function deleteArtist(db: D1Database, id: number): Promise<void> {
  const [artist, albums, deleted] = await db.batch([
    db.prepare('SELECT id FROM artists WHERE id = ?').bind(id),
    db.prepare('SELECT id FROM albums WHERE artist_id = ? LIMIT 1').bind(id),
    db.prepare('DELETE FROM artists WHERE id = ? AND NOT EXISTS (SELECT 1 FROM albums WHERE artist_id = ?)').bind(id, id),
  ]);
  if (!artist?.results?.length) throw new HttpError(404, 'Artist not found');
  if (albums?.results?.length) throw new HttpError(409, 'Delete or reassign this artist’s albums before deleting the artist');
  if (!deleted?.meta.changes) throw new HttpError(404, 'Artist not found');
}

function albumSummary(row: Row): AlbumSummary {
  return {
    id: row.id as number,
    title: row.title as string,
    slug: row.slug as string,
    artist_id: row.artist_id as number,
    artist: row.artist as string,
    description: row.description as string,
    release_year: (row.release_year as number | null) ?? null,
    cover_art_key: row.cover_art_key as string,
    song_count: row.song_count as number,
  };
}

const ALBUM_SELECT = `SELECT a.*, ar.name AS artist, COUNT(CASE WHEN p.status = 'published' THEN 1 END) AS song_count
  FROM albums a JOIN artists ar ON ar.id = a.artist_id
  LEFT JOIN posts p ON p.album_id = a.id`;

export async function listAlbums(db: D1Database, includeUnpublished = false): Promise<AlbumSummary[]> {
  const having = includeUnpublished ? '' : 'HAVING COUNT(CASE WHEN p.status = \'published\' THEN 1 END) > 0';
  const { results } = await db
    .prepare(`${ALBUM_SELECT} GROUP BY a.id ${having} ORDER BY a.title COLLATE NOCASE`)
    .all<Row>();
  return results.map(albumSummary);
}

export async function getPublicAlbum(db: D1Database, slug: string): Promise<Album | null> {
  const row = await db
    .prepare(`${ALBUM_SELECT} WHERE a.slug = ? GROUP BY a.id HAVING COUNT(CASE WHEN p.status = 'published' THEN 1 END) > 0`)
    .bind(slug)
    .first<Row>();
  if (!row) return null;
  const summary = albumSummary(row);
  const { results } = await db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS} ${POSTS_JOIN}
       WHERE p.album_id = ? AND p.status = 'published' ORDER BY COALESCE(p.published_at, p.created_at) DESC, p.id DESC`,
    )
    .bind(summary.id)
    .all<Row>();
  return { ...summary, songs: results.map(toSummary) };
}

async function assertArtistExists(db: D1Database, id: number): Promise<void> {
  const row = await db.prepare('SELECT id FROM artists WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(422, 'Validation failed', { artist_id: 'Artist does not exist' });
}

export async function createAlbum(db: D1Database, album: CleanAlbum): Promise<AlbumSummary> {
  await assertArtistExists(db, album.artist_id);
  try {
    const row = await db
      .prepare(
        `INSERT INTO albums (artist_id, title, slug, description, release_year, cover_art_key)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(album.artist_id, album.title, album.slug, album.description, album.release_year, album.cover_art_key)
      .first<{ id: number }>();
    return (await listAlbums(db, true)).find((item) => item.id === row!.id)!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Album slug already in use', { slug: 'Already used by another album' });
    throw err;
  }
}

export async function updateAlbum(db: D1Database, id: number, album: CleanAlbum): Promise<AlbumSummary> {
  await assertArtistExists(db, album.artist_id);
  try {
    const result = await db
      .prepare(
        `UPDATE albums SET artist_id = ?, title = ?, slug = ?, description = ?, release_year = ?, cover_art_key = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(album.artist_id, album.title, album.slug, album.description, album.release_year, album.cover_art_key, now(), id)
      .run();
    if (!result.meta.changes) throw new HttpError(404, 'Album not found');
    return (await listAlbums(db, true)).find((item) => item.id === id)!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Album slug already in use', { slug: 'Already used by another album' });
    throw err;
  }
}

export async function deleteAlbum(db: D1Database, id: number): Promise<void> {
  const result = await db.prepare('DELETE FROM albums WHERE id = ?').bind(id).run();
  if (!result.meta.changes) throw new HttpError(404, 'Album not found');
}

export async function listPostRevisions(db: D1Database, postId: number): Promise<PostRevision[]> {
  const { results } = await db
    .prepare('SELECT id, snapshot, created_at FROM post_revisions WHERE post_id = ? ORDER BY id DESC LIMIT 50')
    .bind(postId)
    .all<{ id: number; snapshot: string; created_at: string }>();
  return results.map((row) => ({
    id: row.id,
    created_at: row.created_at,
    snapshot: JSON.parse(row.snapshot) as PostInput,
  }));
}

export async function getPostRevision(db: D1Database, postId: number, revisionId: number): Promise<PostInput> {
  const row = await db
    .prepare('SELECT snapshot FROM post_revisions WHERE post_id = ? AND id = ?')
    .bind(postId, revisionId)
    .first<{ snapshot: string }>();
  if (!row) throw new HttpError(404, 'Revision not found');
  return JSON.parse(row.snapshot) as PostInput;
}

export async function stats(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM posts) AS posts,
         (SELECT COUNT(*) FROM posts WHERE status = 'published') AS published,
         (SELECT COUNT(*) FROM posts WHERE status = 'draft') AS drafts,
         (SELECT COUNT(DISTINCT artist) FROM posts WHERE artist != '') AS artists,
         (SELECT COALESCE(SUM(views), 0) FROM posts) AS views,
         (SELECT COUNT(*) FROM accounts) AS accounts,
         (SELECT COUNT(*) FROM user_favorites) AS favorites,
         (SELECT COUNT(*) FROM practice_sessions) AS practice_sessions,
         (SELECT COALESCE(SUM(duration_seconds), 0) FROM practice_sessions) AS practice_seconds`,
    )
    .first<{
      posts: number;
      published: number;
      drafts: number;
      artists: number;
      views: number;
      accounts: number;
      favorites: number;
      practice_sessions: number;
      practice_seconds: number;
    }>();
  return row!;
}

export async function adminEngagement(db: D1Database): Promise<{
  mostSaved: { post: PostSummary; saves: number }[];
  mostPracticed: { post: PostSummary; sessions: number; seconds: number }[];
}> {
  const [saved, practiced] = await Promise.all([
    db.prepare(`SELECT ${SUMMARY_COLUMNS}, COUNT(*) AS saves ${POSTS_JOIN}
      JOIN user_favorites f ON f.post_id = p.id WHERE p.status = 'published'
      GROUP BY p.id ORDER BY saves DESC, p.title COLLATE NOCASE LIMIT 5`).all<Row>(),
    db.prepare(`SELECT ${SUMMARY_COLUMNS}, COUNT(*) AS sessions, SUM(ps.duration_seconds) AS seconds ${POSTS_JOIN}
      JOIN practice_sessions ps ON ps.post_id = p.id WHERE p.status = 'published'
      GROUP BY p.id ORDER BY sessions DESC, seconds DESC LIMIT 5`).all<Row>(),
  ]);
  return {
    mostSaved: saved.results.map((row) => ({ post: toSummary(row), saves: row.saves as number })),
    mostPracticed: practiced.results.map((row) => ({
      post: toSummary(row),
      sessions: row.sessions as number,
      seconds: row.seconds as number,
    })),
  };
}

export interface AccountData {
  favorites: { id: number; slug: string; title: string; artist: string }[];
  collections: {
    id: number;
    name: string;
    songs: { id: number; slug: string; title: string; artist: string }[];
  }[];
  setlists: {
    id: number;
    name: string;
    songs: { id: number; slug: string; title: string; artist: string; position: number; transpose: number; notes: string }[];
  }[];
  patterns: { id: number; name: string; pattern: string }[];
  practice: {
    sessions: number;
    seconds: number;
    recent: { title: string; slug: string; artist: string; bpm: number | null; duration_seconds: number; practiced_at: string }[];
  };
}

export type AccountMutation =
  | { action: 'favorite'; postId: number; active: boolean }
  | { action: 'collection-create'; name: string }
  | { action: 'collection-delete'; collectionId: number }
  | { action: 'collection-song'; collectionId: number; postId: number; active: boolean }
  | { action: 'setlist-create'; name: string }
  | { action: 'setlist-delete'; setlistId: number }
  | {
      action: 'setlist-song';
      setlistId: number;
      postId: number;
      operation: 'add' | 'remove' | 'transpose' | 'move';
      transpose?: number;
      direction?: -1 | 1;
    }
  | { action: 'pattern-create'; name: string; pattern: string }
  | { action: 'pattern-delete'; patternId: number }
  | { action: 'practice'; postId: number; durationSeconds: number; bpm: number | null };

export async function accountByUsername(
  db: D1Database,
  username: string,
): Promise<{ id: string; username: string; password_hash: string } | null> {
  return db.prepare('SELECT id, username, password_hash FROM accounts WHERE username = ? COLLATE NOCASE')
    .bind(username).first();
}

export async function accountById(db: D1Database, id: string): Promise<{ id: string; username: string } | null> {
  return db.prepare('SELECT id, username FROM accounts WHERE id = ?').bind(id).first();
}

export async function accountByIdWithPassword(
  db: D1Database,
  id: string,
): Promise<{ id: string; username: string; password_hash: string } | null> {
  return db.prepare('SELECT id, username, password_hash FROM accounts WHERE id = ?').bind(id).first();
}

export async function createAccount(db: D1Database, username: string, passwordHash: string): Promise<{ id: string; username: string }> {
  const id = crypto.randomUUID();
  try {
    const row = await db.prepare('INSERT INTO accounts (id, username, password_hash) VALUES (?, ?, ?) RETURNING id, username')
      .bind(id, username, passwordHash).first<{ id: string; username: string }>();
    if (!row) throw new Error('Could not create account');
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'That username is already taken');
    throw err;
  }
}

export async function deleteAccount(db: D1Database, accountId: string): Promise<void> {
  const result = await db.prepare('DELETE FROM accounts WHERE id = ?').bind(accountId).run();
  if (!result.meta.changes) throw new HttpError(404, 'Account not found');
}

export async function getAccountData(db: D1Database, accountId: string): Promise<AccountData> {
  const [favorites, collections, collectionSongs, setlists, setlistSongs, patterns, practice] = await Promise.all([
    db.prepare(`SELECT p.id, p.slug, p.title, p.artist FROM user_favorites f JOIN posts p ON p.id = f.post_id
      WHERE f.account_id = ? AND p.status = 'published' ORDER BY f.created_at DESC LIMIT 200`).bind(accountId).all(),
    db.prepare('SELECT id, name FROM user_collections WHERE account_id = ? ORDER BY created_at DESC').bind(accountId).all(),
    db.prepare(`SELECT c.id AS collection_id, p.id, p.slug, p.title, p.artist FROM user_collection_songs cs
      JOIN user_collections c ON c.id = cs.collection_id JOIN posts p ON p.id = cs.post_id
      WHERE c.account_id = ? AND p.status = 'published' ORDER BY cs.created_at DESC`).bind(accountId).all(),
    db.prepare('SELECT id, name FROM user_setlists WHERE account_id = ? ORDER BY created_at DESC').bind(accountId).all(),
    db.prepare(`SELECT s.id AS setlist_id, p.id, p.slug, p.title, p.artist, ss.position, ss.transpose, ss.notes
      FROM user_setlist_songs ss JOIN user_setlists s ON s.id = ss.setlist_id JOIN posts p ON p.id = ss.post_id
      WHERE s.account_id = ? AND p.status = 'published' ORDER BY s.id, ss.position, p.title COLLATE NOCASE`).bind(accountId).all(),
    db.prepare('SELECT id, name, pattern FROM user_rhythm_patterns WHERE account_id = ? ORDER BY created_at DESC').bind(accountId).all(),
    db.prepare(`SELECT COUNT(*) AS sessions, COALESCE(SUM(duration_seconds), 0) AS seconds FROM practice_sessions
      WHERE account_id = ?`).bind(accountId).first<{ sessions: number; seconds: number }>(),
  ]);
  const recent = await db.prepare(`SELECT p.title, p.slug, p.artist, ps.bpm, ps.duration_seconds, ps.practiced_at
    FROM practice_sessions ps JOIN posts p ON p.id = ps.post_id
    WHERE ps.account_id = ? AND p.status = 'published' ORDER BY ps.practiced_at DESC LIMIT 8`).bind(accountId).all();
  const collectionSongRows = collectionSongs.results as (AccountData['collections'][number]['songs'][number] & { collection_id: number })[];
  const setlistSongRows = setlistSongs.results as (AccountData['setlists'][number]['songs'][number] & { setlist_id: number })[];
  return {
    favorites: favorites.results as AccountData['favorites'],
    collections: (collections.results as { id: number; name: string }[]).map((collection) => ({
      ...collection,
      songs: collectionSongRows.filter((song) => song.collection_id === collection.id).map(({ collection_id: _id, ...song }) => song),
    })),
    setlists: (setlists.results as { id: number; name: string }[]).map((setlist) => ({
      ...setlist,
      songs: setlistSongRows.filter((song) => song.setlist_id === setlist.id).map(({ setlist_id: _id, ...song }) => song),
    })),
    patterns: patterns.results as AccountData['patterns'],
    practice: {
      sessions: practice?.sessions ?? 0,
      seconds: practice?.seconds ?? 0,
      recent: recent.results as AccountData['practice']['recent'],
    },
  };
}

export async function mutateAccountData(db: D1Database, accountId: string, input: AccountMutation): Promise<void> {
  const owned = async (table: 'user_collections' | 'user_setlists' | 'user_rhythm_patterns', id: number) => {
    const row = await db.prepare(`SELECT id FROM ${table} WHERE id = ? AND account_id = ?`).bind(id, accountId).first();
    if (!row) throw new HttpError(404, 'Item not found');
  };
  if (input.action === 'favorite') {
    if (input.active) {
      await db.prepare(`INSERT OR IGNORE INTO user_favorites (account_id, post_id)
        SELECT ?, id FROM posts WHERE id = ? AND status = 'published'`).bind(accountId, input.postId).run();
      const post = await db.prepare("SELECT id FROM posts WHERE id = ? AND status = 'published'").bind(input.postId).first();
      if (!post) throw new HttpError(404, 'Song not found');
    } else {
      await db.prepare('DELETE FROM user_favorites WHERE account_id = ? AND post_id = ?').bind(accountId, input.postId).run();
    }
    return;
  }
  if (input.action === 'collection-create') {
    try {
      await db.prepare('INSERT INTO user_collections (account_id, name) VALUES (?, ?)').bind(accountId, input.name).run();
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'A collection with that name already exists');
      throw err;
    }
    return;
  }
  if (input.action === 'collection-delete') {
    const result = await db.prepare('DELETE FROM user_collections WHERE id = ? AND account_id = ?').bind(input.collectionId, accountId).run();
    if (!result.meta.changes) throw new HttpError(404, 'Collection not found');
    return;
  }
  if (input.action === 'collection-song') {
    await owned('user_collections', input.collectionId);
    if (input.active) {
      const post = await db.prepare("SELECT id FROM posts WHERE id = ? AND status = 'published'").bind(input.postId).first();
      if (!post) throw new HttpError(404, 'Song not found');
      await db.prepare('INSERT OR IGNORE INTO user_collection_songs (collection_id, post_id) VALUES (?, ?)')
        .bind(input.collectionId, input.postId).run();
    } else {
      await db.prepare('DELETE FROM user_collection_songs WHERE collection_id = ? AND post_id = ?')
        .bind(input.collectionId, input.postId).run();
    }
    return;
  }
  if (input.action === 'setlist-create') {
    await db.prepare('INSERT INTO user_setlists (account_id, name) VALUES (?, ?)').bind(accountId, input.name).run();
    return;
  }
  if (input.action === 'setlist-delete') {
    const result = await db.prepare('DELETE FROM user_setlists WHERE id = ? AND account_id = ?').bind(input.setlistId, accountId).run();
    if (!result.meta.changes) throw new HttpError(404, 'Setlist not found');
    return;
  }
  if (input.action === 'setlist-song') {
    await owned('user_setlists', input.setlistId);
    if (input.operation === 'add') {
      const post = await db.prepare("SELECT id FROM posts WHERE id = ? AND status = 'published'").bind(input.postId).first();
      if (!post) throw new HttpError(404, 'Song not found');
      await db.prepare(`INSERT OR IGNORE INTO user_setlist_songs (setlist_id, post_id, position)
        SELECT ?, ?, COALESCE(MAX(position), -1) + 1 FROM user_setlist_songs WHERE setlist_id = ?`)
        .bind(input.setlistId, input.postId, input.setlistId).run();
    } else if (input.operation === 'remove') {
      await db.prepare('DELETE FROM user_setlist_songs WHERE setlist_id = ? AND post_id = ?')
        .bind(input.setlistId, input.postId).run();
    } else if (input.operation === 'transpose') {
      const result = await db.prepare('UPDATE user_setlist_songs SET transpose = ? WHERE setlist_id = ? AND post_id = ?')
        .bind(input.transpose ?? 0, input.setlistId, input.postId).run();
      if (!result.meta.changes) throw new HttpError(404, 'Song not found in setlist');
    } else {
      const current = await db.prepare('SELECT position FROM user_setlist_songs WHERE setlist_id = ? AND post_id = ?')
        .bind(input.setlistId, input.postId).first<{ position: number }>();
      if (!current) throw new HttpError(404, 'Song not found in setlist');
      const comparison = input.direction === -1 ? '<' : '>';
      const order = input.direction === -1 ? 'DESC' : 'ASC';
      const neighbor = await db.prepare(`SELECT post_id, position FROM user_setlist_songs
        WHERE setlist_id = ? AND position ${comparison} ? ORDER BY position ${order} LIMIT 1`)
        .bind(input.setlistId, current.position).first<{ post_id: number; position: number }>();
      if (neighbor) {
        await db.batch([
          db.prepare('UPDATE user_setlist_songs SET position = ? WHERE setlist_id = ? AND post_id = ?')
            .bind(neighbor.position, input.setlistId, input.postId),
          db.prepare('UPDATE user_setlist_songs SET position = ? WHERE setlist_id = ? AND post_id = ?')
            .bind(current.position, input.setlistId, neighbor.post_id),
        ]);
      }
    }
    return;
  }
  if (input.action === 'pattern-create') {
    try {
      await db.prepare('INSERT INTO user_rhythm_patterns (account_id, name, pattern) VALUES (?, ?, ?)')
        .bind(accountId, input.name, input.pattern).run();
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'A rhythm pattern with that name already exists');
      throw err;
    }
    return;
  }
  if (input.action === 'pattern-delete') {
    const result = await db.prepare('DELETE FROM user_rhythm_patterns WHERE id = ? AND account_id = ?')
      .bind(input.patternId, accountId).run();
    if (!result.meta.changes) throw new HttpError(404, 'Rhythm pattern not found');
    return;
  }
  const post = await db.prepare("SELECT id FROM posts WHERE id = ? AND status = 'published'").bind(input.postId).first();
  if (!post) throw new HttpError(404, 'Song not found');
  await db.prepare('INSERT INTO practice_sessions (account_id, post_id, duration_seconds, bpm) VALUES (?, ?, ?, ?)')
    .bind(accountId, input.postId, input.durationSeconds, input.bpm).run();
}

export async function getTrackingSettings(db: D1Database): Promise<TrackingSettings> {
  const { results } = await db
    .prepare("SELECT key, value FROM site_settings WHERE key IN ('google_analytics_id', 'microsoft_clarity_id')")
    .all<{ key: string; value: string }>();
  const settings: TrackingSettings = { google_analytics_id: '', microsoft_clarity_id: '' };
  for (const row of results) {
    if (row.key === 'google_analytics_id') settings.google_analytics_id = row.value;
    if (row.key === 'microsoft_clarity_id') settings.microsoft_clarity_id = row.value;
  }
  return settings;
}

export async function updateTrackingSettings(db: D1Database, settings: TrackingSettings): Promise<TrackingSettings> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO site_settings (key, value, updated_at) VALUES ('google_analytics_id', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(settings.google_analytics_id, now()),
    db
      .prepare(
        `INSERT INTO site_settings (key, value, updated_at) VALUES ('microsoft_clarity_id', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(settings.microsoft_clarity_id, now()),
  ]);
  return getTrackingSettings(db);
}

export interface DatabaseBackup {
  format: 'chords-app-database-backup';
  version: 1;
  created_at: string;
  tables: {
    categories: Row[];
    artists: Row[];
    albums: Row[];
    posts: Row[];
    site_settings: Row[];
    login_attempts: Row[];
    post_revisions: Row[];
    song_ratings?: Row[];
    song_comments?: Row[];
    accounts?: Row[];
    user_favorites?: Row[];
    user_collections?: Row[];
    user_collection_songs?: Row[];
    user_setlists?: Row[];
    user_setlist_songs?: Row[];
    practice_sessions?: Row[];
    user_rhythm_patterns?: Row[];
  };
  media_keys: string[];
}

export async function exportDatabase(db: D1Database, mediaKeys: string[]): Promise<DatabaseBackup> {
  const [
    categories, artists, albums, posts, siteSettings, loginAttempts, revisions, ratings, comments, accounts,
    favorites, collections, collectionSongs, setlists, setlistSongs, practiceSessions, rhythmPatterns,
  ] = await Promise.all([
    db.prepare('SELECT * FROM categories ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM artists ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM albums ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM posts ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM site_settings ORDER BY key').all<Row>(),
    db.prepare('SELECT * FROM login_attempts ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM post_revisions ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM song_ratings ORDER BY post_id, voter_id').all<Row>(),
    db.prepare('SELECT * FROM song_comments ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM accounts ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM user_favorites ORDER BY account_id, post_id').all<Row>(),
    db.prepare('SELECT * FROM user_collections ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM user_collection_songs ORDER BY collection_id, post_id').all<Row>(),
    db.prepare('SELECT * FROM user_setlists ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM user_setlist_songs ORDER BY setlist_id, position').all<Row>(),
    db.prepare('SELECT * FROM practice_sessions ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM user_rhythm_patterns ORDER BY id').all<Row>(),
  ]);
  return {
    format: 'chords-app-database-backup',
    version: 1,
    created_at: now(),
    tables: {
      categories: categories.results,
      artists: artists.results,
      albums: albums.results,
      posts: posts.results,
      site_settings: siteSettings.results,
      login_attempts: loginAttempts.results,
      post_revisions: revisions.results,
      song_ratings: ratings.results,
      song_comments: comments.results,
      accounts: accounts.results,
      user_favorites: favorites.results,
      user_collections: collections.results,
      user_collection_songs: collectionSongs.results,
      user_setlists: setlists.results,
      user_setlist_songs: setlistSongs.results,
      practice_sessions: practiceSessions.results,
      user_rhythm_patterns: rhythmPatterns.results,
    },
    media_keys: mediaKeys,
  };
}

export async function restoreDatabase(db: D1Database, backup: DatabaseBackup): Promise<void> {
  const tables = backup.tables;
  const statements: D1PreparedStatement[] = [
    db.prepare('DELETE FROM song_comments'),
    db.prepare('DELETE FROM song_ratings'),
    db.prepare('DELETE FROM practice_sessions'),
    db.prepare('DELETE FROM user_setlist_songs'),
    db.prepare('DELETE FROM user_setlists'),
    db.prepare('DELETE FROM user_collection_songs'),
    db.prepare('DELETE FROM user_collections'),
    db.prepare('DELETE FROM user_favorites'),
    db.prepare('DELETE FROM user_rhythm_patterns'),
    db.prepare('DELETE FROM accounts'),
    db.prepare('DELETE FROM feedback_rate_limits'),
    db.prepare('DELETE FROM post_revisions'),
    db.prepare('DELETE FROM posts'),
    db.prepare('DELETE FROM albums'),
    db.prepare('DELETE FROM artists'),
    db.prepare('DELETE FROM categories'),
    db.prepare('DELETE FROM site_settings'),
    db.prepare('DELETE FROM login_attempts'),
  ];
  const insertJson = (table: string, columns: string[], rows: Row[]) => {
    if (!rows.length) return;
    const projection = columns
      .map((column) =>
        column === 'instrument'
          ? `COALESCE(json_extract(value, '$.instrument'), CASE WHEN lower(json_extract(value, '$.tuning')) LIKE '%ukulele%' THEN 'ukulele' ELSE 'guitar' END)`
          : column === 'image_key'
            ? `COALESCE(json_extract(value, '$.${column}'), '')`
            : column === 'rhythm'
              ? `COALESCE(json_extract(value, '$.${column}'), '')`
            : column === 'internal_notes'
              ? `COALESCE(json_extract(value, '$.${column}'), '')`
          : `json_extract(value, '$.${column}')`,
      )
      .join(', ');
    statements.push(
      db
        .prepare(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${projection} FROM json_each(?)`)
        .bind(JSON.stringify(rows)),
    );
  };
  insertJson('categories', ['id', 'name', 'slug', 'description', 'color', 'sort_order', 'created_at', 'updated_at'], tables.categories);
  insertJson('artists', ['id', 'name', 'image_key', 'created_at', 'updated_at'], tables.artists);
  insertJson(
    'albums',
    ['id', 'artist_id', 'title', 'slug', 'description', 'release_year', 'cover_art_key', 'created_at', 'updated_at'],
    tables.albums,
  );
  insertJson(
    'posts',
    [
      'id', 'title', 'slug', 'artist', 'category_id', 'content', 'content_format', 'song_key', 'capo', 'tuning', 'instrument', 'tempo',
      'rhythm', 'difficulty', 'video_url', 'notes', 'internal_notes', 'tags', 'status', 'featured', 'views', 'published_at', 'created_at', 'updated_at',
      'album_art_key', 'artist_id', 'album_id',
    ],
    tables.posts,
  );
  insertJson('site_settings', ['key', 'value', 'updated_at'], tables.site_settings);
  insertJson('login_attempts', ['id', 'ip', 'created_at'], tables.login_attempts);
  insertJson('post_revisions', ['id', 'post_id', 'snapshot', 'created_at'], tables.post_revisions);
  insertJson('song_ratings', ['post_id', 'voter_id', 'rating', 'created_at', 'updated_at'], tables.song_ratings ?? []);
  insertJson('song_comments', ['id', 'post_id', 'nickname', 'content', 'created_at'], tables.song_comments ?? []);
  insertJson('accounts', ['id', 'username', 'password_hash', 'created_at'], tables.accounts ?? []);
  insertJson('user_favorites', ['account_id', 'post_id', 'created_at'], tables.user_favorites ?? []);
  insertJson('user_collections', ['id', 'account_id', 'name', 'created_at'], tables.user_collections ?? []);
  insertJson('user_collection_songs', ['collection_id', 'post_id', 'created_at'], tables.user_collection_songs ?? []);
  insertJson('user_setlists', ['id', 'account_id', 'name', 'created_at'], tables.user_setlists ?? []);
  insertJson('user_setlist_songs', ['setlist_id', 'post_id', 'position', 'transpose', 'notes'], tables.user_setlist_songs ?? []);
  insertJson('practice_sessions', ['id', 'account_id', 'post_id', 'duration_seconds', 'bpm', 'practiced_at'], tables.practice_sessions ?? []);
  insertJson('user_rhythm_patterns', ['id', 'account_id', 'name', 'pattern', 'created_at'], tables.user_rhythm_patterns ?? []);
  await db.batch(statements);
}
