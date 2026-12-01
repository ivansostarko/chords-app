import type { Handler } from '../../../server/env';
import { handle, json } from '../../../server/http';
import { listPosts, stats } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) => {
  const [totals, recent, popular] = await Promise.all([
    stats(env.DB),
    listPosts(env.DB, { status: 'all', sort: 'updated', page: 1, pageSize: 6 }),
    listPosts(env.DB, { status: 'published', sort: 'popular', page: 1, pageSize: 6 }),
  ]);
  return json({ totals, recent: recent.items, popular: popular.items });
});
