import type { Category, Paginated, Post, PostSummary } from '../shared/types';
import { HttpError } from './http';
import type { CleanCategory, CleanPost } from './validate';

// ── Row mapping ───────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;

const SUMMARY_COLUMNS = `
  p.id, p.title, p.slug, p.artist, p.category_id, p.song_key, p.capo, p.difficulty,
  p.tags, p.status, p.featured, p.views, p.published_at, p.updated_at,
  c.name AS category_name, c.slug AS category_slug, c.color AS category_color`;

const FULL_COLUMNS = `${SUMMARY_COLUMNS},
  p.content, p.content_format, p.tuning, p.tempo, p.video_url, p.notes, p.created_at`;

function toSummary(r: Row): PostSummary {
  return {
    id: r.id as number,
    title: r.title as string,
    slug: r.slug as string,
    artist: r.artist as string,
    category_id: (r.category_id as number | null) ?? null,
    category_name: (r.category_name as string | null) ?? null,
    category_slug: (r.category_slug as string | null) ?? null,
    category_color: (r.category_color as string | null) ?? null,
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
    const term = `%${likeEscape(q.q.trim())}%`;
    where.push("(p.title LIKE ? ESCAPE '\\' OR p.artist LIKE ? ESCAPE '\\' OR p.tags LIKE ? ESCAPE '\\' OR p.content LIKE ? ESCAPE '\\')");
    params.push(term, term, term, term);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = 'FROM posts p LEFT JOIN categories c ON c.id = p.category_id';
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
      `SELECT ${FULL_COLUMNS} FROM posts p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.slug = ? ${publishedOnly ? "AND p.status = 'published'" : ''}`,
    )
    .bind(slug)
    .first<Row>();
  return row ? toPost(row) : null;
}

export async function getPostById(db: D1Database, id: number): Promise<Post | null> {
  const row = await db
    .prepare(`SELECT ${FULL_COLUMNS} FROM posts p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?`)
    .bind(id)
    .first<Row>();
  return row ? toPost(row) : null;
}

async function assertCategoryExists(db: D1Database, id: number | null): Promise<void> {
  if (id === null) return;
  const row = await db.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(422, 'Validation failed', { category_id: 'Category does not exist' });
}

export async function createPost(db: D1Database, p: CleanPost): Promise<Post> {
  await assertCategoryExists(db, p.category_id);
  const publishedAt = p.status === 'published' ? now() : null;
  try {
    const row = await db
      .prepare(
        `INSERT INTO posts (title, slug, artist, category_id, content, content_format, song_key, capo, tuning, tempo,
           difficulty, video_url, notes, tags, status, featured, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        p.title, p.slug, p.artist, p.category_id, p.content, p.content_format, p.song_key, p.capo, p.tuning, p.tempo,
        p.difficulty, p.video_url, p.notes, p.tags, p.status, p.featured, publishedAt,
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
  try {
    const res = await db
      .prepare(
        `UPDATE posts SET title = ?, slug = ?, artist = ?, category_id = ?, content = ?, content_format = ?, song_key = ?,
           capo = ?, tuning = ?, tempo = ?, difficulty = ?, video_url = ?, notes = ?, tags = ?, status = ?, featured = ?,
           published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END,
           updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        p.title, p.slug, p.artist, p.category_id, p.content, p.content_format, p.song_key, p.capo, p.tuning, p.tempo,
        p.difficulty, p.video_url, p.notes, p.tags, p.status, p.featured, p.status, now(), now(), id,
      )
      .run();
    if (!res.meta.changes) throw new HttpError(404, 'Post not found');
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

export async function listArtists(db: D1Database): Promise<{ artist: string; count: number }[]> {
  const { results } = await db
    .prepare(
      `SELECT artist, COUNT(*) AS count FROM posts WHERE status = 'published' AND artist != ''
       GROUP BY artist COLLATE NOCASE ORDER BY artist COLLATE NOCASE`,
    )
    .all<{ artist: string; count: number }>();
  return results;
}

export async function stats(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM posts) AS posts,
         (SELECT COUNT(*) FROM posts WHERE status = 'published') AS published,
         (SELECT COUNT(*) FROM posts WHERE status = 'draft') AS drafts,
         (SELECT COUNT(*) FROM categories) AS categories,
         (SELECT COALESCE(SUM(views), 0) FROM posts) AS views`,
    )
    .first<{ posts: number; published: number; drafts: number; categories: number; views: number }>();
  return row!;
}
