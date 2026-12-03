import { describe, expect, it } from 'vitest';
import { listPosts } from '../server/repo';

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
});
