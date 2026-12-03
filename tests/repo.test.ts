import { describe, expect, it } from 'vitest';
import { getPostById, getPostBySlug, listPosts } from '../server/repo';

describe('listPosts instrument filter', () => {
  it('applies the selected instrument to both count and result queries', async () => {
    const prepared: { sql: string; params: unknown[] }[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...params: unknown[]) {
            prepared.push({ sql, params });
            return this;
          },
        };
      },
      batch: async () => [{ results: [{ total: 0 }] }, { results: [] }],
    } as unknown as Parameters<typeof listPosts>[0];

    await listPosts(db, { instrument: 'ukulele', page: 1, pageSize: 25 });

    expect(prepared).toHaveLength(2);
    for (const query of prepared) {
      expect(query.sql).toContain('p.instrument = ?');
      expect(query.params).toContain('ukulele');
    }
  });

  it('uses the allow-listed artist sort order', async () => {
    const prepared: string[] = [];
    const db = {
      prepare(sql: string) {
        prepared.push(sql);
        return { bind() { return this; } };
      },
      batch: async () => [{ results: [{ total: 0 }] }, { results: [] }],
    } as unknown as Parameters<typeof listPosts>[0];

    await listPosts(db, { sort: 'artist_desc', page: 1, pageSize: 25 });

    expect(prepared[1]).toContain('ORDER BY p.artist COLLATE NOCASE DESC');
  });
});

describe('admin-only internal song notes', () => {
  const row = {
    id: 1,
    title: 'Private notes test',
    slug: 'private-notes-test',
    artist: '',
    tags: '',
    status: 'published',
    featured: 0,
    views: 0,
    updated_at: '2026-01-01T00:00:00.000Z',
    content: '',
    content_format: 'chordpro',
    tuning: 'Standard',
    video_url: '',
    notes: '',
    internal_notes: 'Admin-only',
    created_at: '2026-01-01T00:00:00.000Z',
  };

  it('omits private notes from public song lookups', async () => {
    let sql = '';
    const db = {
      prepare(query: string) {
        sql = query;
        return { bind() { return this; }, first: async () => ({ ...row, internal_notes: undefined }) };
      },
    } as unknown as Parameters<typeof getPostBySlug>[0];

    const post = await getPostBySlug(db, row.slug);

    expect(sql).not.toContain('p.internal_notes');
    expect(post).not.toHaveProperty('internal_notes');
  });

  it('includes private notes in admin song lookups', async () => {
    let sql = '';
    const db = {
      prepare(query: string) {
        sql = query;
        return { bind() { return this; }, first: async () => row };
      },
    } as unknown as Parameters<typeof getPostById>[0];

    const post = await getPostById(db, row.id);

    expect(sql).toContain('p.internal_notes');
    expect(post?.internal_notes).toBe('Admin-only');
  });
});
