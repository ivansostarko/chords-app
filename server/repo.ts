import type {
  Album,
  AlbumSummary,
  Category,
  Paginated,
  Post,
  PostInput,
  PostRevision,
  PostSummary,
  Setlist,
  SetlistSummary,
  TrackingSettings,
} from '../shared/types';
import { toFts5Query } from '../shared/search';
import { HttpError } from './http';
import type { CleanAlbum, CleanCategory, CleanPost, CleanSetlist } from './validate';

// ── Row mapping ───────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;

const SUMMARY_COLUMNS = `
  p.id, p.title, p.slug, p.artist, p.artist_id, p.album_id, a.title AS album_title, a.slug AS album_slug,
  a.cover_art_key AS album_cover_key, p.category_id, p.song_key, p.capo, p.difficulty,
  p.tags, p.status, p.featured, p.views, p.published_at, p.updated_at, p.album_art_key, p.instrument,
  c.name AS category_name, c.slug AS category_slug, c.color AS category_color`;

const FULL_COLUMNS = `${SUMMARY_COLUMNS},
  p.content, p.content_format, p.tuning, p.tempo, p.video_url, p.notes, p.created_at`;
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
    video_url: r.video_url as string,
    notes: r.notes as string,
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
  q?: string;
  featured?: boolean;
  sort?: 'recent' | 'title' | 'popular' | 'updated';
  page: number;
  pageSize: number;
}

const SORTS: Record<NonNullable<PostQuery['sort']>, string> = {
  recent: 'COALESCE(p.published_at, p.created_at) DESC, p.id DESC',
  updated: 'p.updated_at DESC, p.id DESC',
  title: 'p.title COLLATE NOCASE ASC',
  popular: 'p.views DESC, p.id DESC',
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

export async function getPostById(db: D1Database, id: number): Promise<Post | null> {
  const row = await db
    .prepare(`SELECT ${FULL_COLUMNS} ${POSTS_JOIN} WHERE p.id = ?`)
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
           capo, tuning, instrument, tempo, difficulty, video_url, notes, tags, status, featured, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        p.title, p.slug, relations.artist, relations.artistId, relations.albumId, p.category_id, p.album_art_key, p.content,
        p.content_format, p.song_key, p.capo, p.tuning, p.instrument, p.tempo, p.difficulty, p.video_url, p.notes, p.tags,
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
             'tempo', tempo, 'difficulty', difficulty, 'video_url', video_url, 'notes', notes, 'tags', tags,
             'status', status, 'featured', featured
           ) FROM posts WHERE id = ?`,
        )
        .bind(id),
      db.prepare(
        `UPDATE posts SET title = ?, slug = ?, artist = ?, artist_id = ?, album_id = ?, category_id = ?, album_art_key = ?,
           content = ?, content_format = ?, song_key = ?, capo = ?, tuning = ?, instrument = ?, tempo = ?, difficulty = ?, video_url = ?, notes = ?,
           tags = ?, status = ?, featured = ?,
           published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END,
           updated_at = ?
         WHERE id = ?`,
      ).bind(
        p.title, p.slug, relations.artist, relations.artistId, relations.albumId, p.category_id, p.album_art_key, p.content,
        p.content_format, p.song_key, p.capo, p.tuning, p.instrument, p.tempo, p.difficulty, p.video_url, p.notes, p.tags,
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
  { id: number; artist: string; count: number; album_count: number }[]
> {
  const publishedFilter = includeDrafts ? '' : "AND p.status = 'published'";
  const having = includeDrafts ? '' : 'HAVING COUNT(p.id) > 0';
  const { results } = await db
    .prepare(
      `SELECT a.id, a.name AS artist, COUNT(DISTINCT p.id) AS count, COUNT(DISTINCT al.id) AS album_count FROM artists a
       LEFT JOIN posts p ON p.artist_id = a.id ${publishedFilter}
       LEFT JOIN albums al ON al.artist_id = a.id
       GROUP BY a.id ${having} ORDER BY a.name COLLATE NOCASE`,
    )
    .all<{ id: number; artist: string; count: number; album_count: number }>();
  return results;
}

export async function createArtist(db: D1Database, name: string): Promise<{ id: number; name: string }> {
  try {
    const row = await db.prepare('INSERT INTO artists (name) VALUES (?) RETURNING id, name').bind(name).first<{ id: number; name: string }>();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Artist already exists', { name: 'Already used by another artist' });
    throw err;
  }
}

export async function updateArtist(db: D1Database, id: number, name: string): Promise<{ id: number; name: string }> {
  const updatedAt = now();
  try {
    const [updated] = await db.batch([
      db.prepare('UPDATE artists SET name = ?, updated_at = ? WHERE id = ? RETURNING id, name').bind(name, updatedAt, id),
      db.prepare('UPDATE posts SET artist = ?, updated_at = ? WHERE artist_id = ?').bind(name, updatedAt, id),
    ]);
    const row = updated?.results?.[0] as { id: number; name: string } | undefined;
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

function setlistSummary(row: Row): SetlistSummary {
  return {
    id: row.id as number,
    name: row.name as string,
    slug: row.slug as string,
    description: row.description as string,
    is_public: Boolean(row.is_public),
    song_count: row.song_count as number,
    updated_at: row.updated_at as string,
  };
}

export async function listSetlists(db: D1Database, includePrivate = false): Promise<SetlistSummary[]> {
  const where = includePrivate ? '' : 'WHERE s.is_public = 1';
  const { results } = await db
    .prepare(
      `SELECT s.*, COUNT(CASE WHEN p.status = 'published' THEN 1 END) AS song_count
       FROM setlists s
       LEFT JOIN setlist_items si ON si.setlist_id = s.id
       LEFT JOIN posts p ON p.id = si.post_id
       ${where}
       GROUP BY s.id ORDER BY s.name COLLATE NOCASE`,
    )
    .all<Row>();
  return results.map(setlistSummary);
}

export async function getPublicSetlist(db: D1Database, slug: string): Promise<Setlist | null> {
  const row = await db
    .prepare(
      `SELECT s.*, COUNT(CASE WHEN p.status = 'published' THEN 1 END) AS song_count
       FROM setlists s
       LEFT JOIN setlist_items si ON si.setlist_id = s.id
       LEFT JOIN posts p ON p.id = si.post_id
       WHERE s.slug = ? AND s.is_public = 1
       GROUP BY s.id`,
    )
    .bind(slug)
    .first<Row>();
  if (!row) return null;
  const summary = setlistSummary(row);
  const { results } = await db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS}
       FROM setlist_items si JOIN posts p ON p.id = si.post_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN albums a ON a.id = p.album_id
       WHERE si.setlist_id = ? AND p.status = 'published'
       ORDER BY si.position`,
    )
    .bind(summary.id)
    .all<Row>();
  return { ...summary, songs: results.map(toSummary) };
}

export async function getAdminSetlist(db: D1Database, id: number): Promise<Setlist> {
  const row = await db
    .prepare(
      `SELECT s.*, COUNT(p.id) AS song_count
       FROM setlists s LEFT JOIN setlist_items si ON si.setlist_id = s.id
       LEFT JOIN posts p ON p.id = si.post_id
       WHERE s.id = ? GROUP BY s.id`,
    )
    .bind(id)
    .first<Row>();
  if (!row) throw new HttpError(404, 'Setlist not found');
  const summary = setlistSummary(row);
  const { results } = await db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS}
       FROM setlist_items si JOIN posts p ON p.id = si.post_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN albums a ON a.id = p.album_id
       WHERE si.setlist_id = ? ORDER BY si.position`,
    )
    .bind(id)
    .all<Row>();
  return { ...summary, songs: results.map(toSummary) };
}

async function assertSetlistPostsExist(db: D1Database, postIds: number[]): Promise<void> {
  if (!postIds.length) return;
  const placeholders = postIds.map(() => '?').join(', ');
  const { results } = await db
    .prepare(`SELECT id FROM posts WHERE id IN (${placeholders})`)
    .bind(...postIds)
    .all<{ id: number }>();
  if (results.length !== postIds.length) {
    throw new HttpError(422, 'Validation failed', { post_ids: 'Every song must exist and appear only once' });
  }
}

async function insertSetlistItems(db: D1Database, setlistId: number, postIds: number[]): Promise<void> {
  if (postIds.length) {
    await db.batch(
      postIds.map((postId, position) =>
        db.prepare('INSERT INTO setlist_items (setlist_id, position, post_id) VALUES (?, ?, ?)').bind(setlistId, position, postId),
      ),
    );
  }
}

export async function createSetlist(db: D1Database, input: CleanSetlist): Promise<SetlistSummary> {
  await assertSetlistPostsExist(db, input.post_ids);
  try {
    const row = await db
      .prepare('INSERT INTO setlists (name, slug, description, is_public) VALUES (?, ?, ?, ?) RETURNING id')
      .bind(input.name, input.slug, input.description, input.is_public)
      .first<{ id: number }>();
    await insertSetlistItems(db, row!.id, input.post_ids);
    return (await listSetlists(db, true)).find((setlist) => setlist.id === row!.id)!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Slug already in use', { slug: 'Already used by another setlist' });
    throw err;
  }
}

export async function updateSetlist(db: D1Database, id: number, input: CleanSetlist): Promise<SetlistSummary> {
  await assertSetlistPostsExist(db, input.post_ids);
  try {
    const [updated] = await db.batch([
      db
        .prepare('UPDATE setlists SET name = ?, slug = ?, description = ?, is_public = ?, updated_at = ? WHERE id = ?')
        .bind(input.name, input.slug, input.description, input.is_public, now(), id),
      db.prepare('DELETE FROM setlist_items WHERE setlist_id = ?').bind(id),
      ...input.post_ids.map((postId, position) =>
        db.prepare('INSERT INTO setlist_items (setlist_id, position, post_id) VALUES (?, ?, ?)').bind(id, position, postId),
      ),
    ]);
    if (!updated?.meta.changes) throw new HttpError(404, 'Setlist not found');
    return (await listSetlists(db, true)).find((setlist) => setlist.id === id)!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Slug already in use', { slug: 'Already used by another setlist' });
    throw err;
  }
}

export async function deleteSetlist(db: D1Database, id: number): Promise<void> {
  const result = await db.prepare('DELETE FROM setlists WHERE id = ?').bind(id).run();
  if (!result.meta.changes) throw new HttpError(404, 'Setlist not found');
}

export async function stats(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM posts) AS posts,
         (SELECT COUNT(*) FROM posts WHERE status = 'published') AS published,
         (SELECT COUNT(*) FROM posts WHERE status = 'draft') AS drafts,
         (SELECT COUNT(DISTINCT artist) FROM posts WHERE artist != '') AS artists,
         (SELECT COALESCE(SUM(views), 0) FROM posts) AS views`,
    )
    .first<{ posts: number; published: number; drafts: number; artists: number; views: number }>();
  return row!;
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
    setlists: Row[];
    setlist_items: Row[];
    post_revisions: Row[];
  };
  media_keys: string[];
}

export async function exportDatabase(db: D1Database, mediaKeys: string[]): Promise<DatabaseBackup> {
  const [categories, artists, albums, posts, siteSettings, loginAttempts, setlists, setlistItems, revisions] = await Promise.all([
    db.prepare('SELECT * FROM categories ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM artists ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM albums ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM posts ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM site_settings ORDER BY key').all<Row>(),
    db.prepare('SELECT * FROM login_attempts ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM setlists ORDER BY id').all<Row>(),
    db.prepare('SELECT * FROM setlist_items ORDER BY setlist_id, position').all<Row>(),
    db.prepare('SELECT * FROM post_revisions ORDER BY id').all<Row>(),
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
      setlists: setlists.results,
      setlist_items: setlistItems.results,
      post_revisions: revisions.results,
    },
    media_keys: mediaKeys,
  };
}

export async function restoreDatabase(db: D1Database, backup: DatabaseBackup): Promise<void> {
  const tables = backup.tables;
  const statements: D1PreparedStatement[] = [
    db.prepare('DELETE FROM setlist_items'),
    db.prepare('DELETE FROM post_revisions'),
    db.prepare('DELETE FROM posts'),
    db.prepare('DELETE FROM setlists'),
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
  insertJson('artists', ['id', 'name', 'created_at', 'updated_at'], tables.artists);
  insertJson(
    'albums',
    ['id', 'artist_id', 'title', 'slug', 'description', 'release_year', 'cover_art_key', 'created_at', 'updated_at'],
    tables.albums,
  );
  insertJson(
    'posts',
    [
      'id', 'title', 'slug', 'artist', 'category_id', 'content', 'content_format', 'song_key', 'capo', 'tuning', 'instrument', 'tempo',
      'difficulty', 'video_url', 'notes', 'tags', 'status', 'featured', 'views', 'published_at', 'created_at', 'updated_at',
      'album_art_key', 'artist_id', 'album_id',
    ],
    tables.posts,
  );
  insertJson('site_settings', ['key', 'value', 'updated_at'], tables.site_settings);
  insertJson('login_attempts', ['id', 'ip', 'created_at'], tables.login_attempts);
  insertJson('setlists', ['id', 'name', 'slug', 'description', 'is_public', 'created_at', 'updated_at'], tables.setlists);
  insertJson('setlist_items', ['setlist_id', 'position', 'post_id'], tables.setlist_items);
  insertJson('post_revisions', ['id', 'post_id', 'snapshot', 'created_at'], tables.post_revisions);
  await db.batch(statements);
}
