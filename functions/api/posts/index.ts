import type { Handler } from '../../../server/env';
import { handle, intParam, publicJson } from '../../../server/http';
import { listPosts, type PostQuery } from '../../../server/repo';

/**
 * GET /api/posts?q=&category=&tag=&artist=&instrument=&featured=1&sort=recent|title|popular&page=1&pageSize=20
 * Published posts only.
 */
export const onRequestGet: Handler = handle(async ({ env, request }) => {
  const sp = new URL(request.url).searchParams;
  const sort = sp.get('sort') as PostQuery['sort'];
  const instrument = sp.get('instrument');
  const result = await listPosts(env.DB, {
    status: 'published',
    q: sp.get('q')?.slice(0, 100) || undefined,
    categorySlug: sp.get('category') || undefined,
    tag: sp.get('tag') || undefined,
    artist: sp.get('artist') || undefined,
    instrument: instrument === 'guitar' || instrument === 'ukulele' ? instrument : undefined,
    featured: sp.get('featured') === '1',
    sort: sort && ['recent', 'title', 'popular'].includes(sort) ? sort : 'recent',
    page: intParam(sp.get('page'), 1, 1, 10_000),
    pageSize: intParam(sp.get('pageSize'), 20, 1, 100),
  });
  return publicJson(result, 30);
});
