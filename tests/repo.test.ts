import { describe, expect, it } from 'vitest';
import { getPostById, getPostBySlug, listArtists, listPosts, restoreDatabase, type DatabaseBackup } from '../server/repo';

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

describe('listArtists artwork', () => {
  it('returns the latest published song or album artwork for each artist', async () => {
    let sql = '';
    const db = {
      prepare(query: string) {
        sql = query;
        return {
          all: async () => ({
            results: [{
              id: 1,
              artist: 'Example',
              image_key: '',
              latest_song_image_key: 'covers/example.webp',
              count: 1,
              album_count: 1,
            }],
          }),
        };
      },
    } as unknown as Parameters<typeof listArtists>[0];

    const artists = await listArtists(db);

    expect(sql).toContain("song.status = 'published'");
    expect(sql).toContain('song.album_art_key');
    expect(sql).toContain('album.cover_art_key');
    expect(artists[0]?.latest_song_image_key).toBe('covers/example.webp');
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
    rhythm: 'D U x -',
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
    expect(sql).toContain('p.rhythm');
    expect(post?.rhythm).toBe('D U x -');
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

describe('database backup rhythm compatibility', () => {
  it('restores rhythm and defaults it for backups created before the field existed', async () => {
    const statements: string[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        return { bind() { return this; } };
      },
      batch: async () => [],
    } as unknown as Parameters<typeof restoreDatabase>[0];
    const backup: DatabaseBackup = {
      format: 'chords-app-database-backup',
      version: 1,
      created_at: '2026-01-01T00:00:00.000Z',
      media_keys: [],
      tables: {
        categories: [],
        artists: [],
        albums: [],
        posts: [{ id: 1, title: 'Old backup' }],
        site_settings: [],
        login_attempts: [],
        post_revisions: [],
      },
    };

    await restoreDatabase(db, backup);

    const postsInsert = statements.find((sql) => sql.includes('INSERT INTO posts'))!;
    expect(postsInsert).toContain('rhythm');
    expect(postsInsert).toContain("COALESCE(json_extract(value, '$.rhythm'), '')");
  });
});
